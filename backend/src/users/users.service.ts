import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { ILike, Repository } from 'typeorm';
import type { AuthUser } from '../common/auth.decorators.js';
import { Role } from '../common/enums.js';
import { hashPassword } from '../common/password.js';
import { Emergency, EmergencyAssignment } from '../emergencies/emergency.entities.js';
import { Notification } from '../notifications/notification.entities.js';
import { User } from './user.entity.js';
import {
  AdminCreateUserInput,
  AdminUpdateUserInput,
  UpdateProfileInput,
  UserPage,
  UsersFilterInput,
} from './user.inputs.js';

export const normalizeEmail = (email: string): string => email.trim().toLowerCase();

/** Both coordinates are required together; anything else is ignored. */
function locationFields(d: { latitude?: number | null; longitude?: number | null; locationName?: string | null }) {
  if (typeof d.latitude !== 'number' || typeof d.longitude !== 'number') return {};
  return {
    latitude: d.latitude,
    longitude: d.longitude,
    locationName: d.locationName?.trim() || `${d.latitude.toFixed(4)}, ${d.longitude.toFixed(4)}`,
    locationUpdatedAt: new Date(),
  };
}

@Injectable()
export class UsersService {
  constructor(@InjectRepository(User) private readonly repo: Repository<User>) {}

  findById(id: string): Promise<User | null> {
    return this.repo.findOne({ where: { id }, relations: { team: true } });
  }

  async getById(id: string): Promise<User> {
    const user = await this.findById(id);
    if (!user) throw new NotFoundException('User not found');
    return user;
  }

  /** Includes the password hash; only for credential checks. */
  findByEmailWithSecret(email: string): Promise<User | null> {
    return this.repo
      .createQueryBuilder('u')
      .addSelect('u.passwordHash')
      .where('u.email = :email', { email: normalizeEmail(email) })
      .getOne();
  }

  findByIdWithSecret(id: string): Promise<User | null> {
    return this.repo.createQueryBuilder('u').addSelect('u.passwordHash').where('u.id = :id', { id }).getOne();
  }

  findByGoogleSub(googleSub: string): Promise<User | null> {
    return this.repo.findOne({ where: { googleSub } });
  }

  async setGoogleSub(userId: string, googleSub: string): Promise<void> {
    await this.repo.update(userId, { googleSub });
  }

  findByResetHash(hash: string): Promise<User | null> {
    return this.repo
      .createQueryBuilder('u')
      .addSelect(['u.resetTokenHash', 'u.resetTokenExpiresAt'])
      .where('u.resetTokenHash = :hash', { hash })
      .getOne();
  }

  async create(data: {
    email: string;
    password: string;
    fullName: string;
    role: Role;
    phone?: string | null;
    identifier?: string | null;
    teamId?: string | null;
    latitude?: number | null;
    longitude?: number | null;
    locationName?: string | null;
  }): Promise<User> {
    const email = normalizeEmail(data.email);
    if (await this.repo.exists({ where: { email } })) {
      throw new ConflictException('An account with this email already exists');
    }
    const user = this.repo.create({
      email,
      passwordHash: await hashPassword(data.password),
      fullName: data.fullName.trim(),
      role: data.role,
      phone: data.phone ?? null,
      identifier: data.identifier ?? null,
      teamId: data.teamId ?? null,
      ...locationFields(data),
    });
    return this.repo.save(user);
  }

  adminCreate(input: AdminCreateUserInput): Promise<User> {
    return this.create(input);
  }

  async updateProfile(userId: string, input: UpdateProfileInput): Promise<User> {
    const user = await this.getById(userId);
    if (input.fullName !== undefined) user.fullName = input.fullName.trim();
    if (input.phone !== undefined) user.phone = input.phone || null;
    if (input.identifier !== undefined) user.identifier = input.identifier || null;
    if (input.avatar !== undefined) user.avatar = input.avatar || null;
    Object.assign(user, input.latitude !== undefined || input.longitude !== undefined ? locationFields(input) : {});
    await this.repo.save(user);
    return this.getById(userId);
  }

  async adminUpdate(actor: AuthUser, input: AdminUpdateUserInput): Promise<User> {
    const user = await this.getById(input.id);
    if (user.id === actor.id && (input.isActive === false || (input.role && input.role !== Role.ADMIN))) {
      throw new BadRequestException('You cannot deactivate or demote your own account');
    }
    if (input.fullName !== undefined) user.fullName = input.fullName.trim();
    if (input.role !== undefined) user.role = input.role;
    if (input.isActive !== undefined) user.isActive = input.isActive;
    if (input.teamId !== undefined) {
      user.teamId = input.teamId === '' ? null : input.teamId;
      user.team = undefined;
    }
    await this.repo.save(user);
    return this.getById(user.id);
  }

  /** Permanent. Accounts that are part of an incident record are kept; disable those instead. */
  async remove(actor: AuthUser, id: string): Promise<User> {
    if (id === actor.id) throw new BadRequestException('You cannot delete your own account');
    const user = await this.getById(id);
    const manager = this.repo.manager;
    if (await manager.count(Emergency, { where: { reporterId: id } })) {
      throw new ConflictException('This user has incident reports, which must be kept. Disable the account instead');
    }
    if (await manager.count(EmergencyAssignment, { where: { officerId: id, isActive: true } })) {
      throw new ConflictException('This user has an active assignment. Reassign it first, then delete');
    }
    await manager.transaction(async (tx) => {
      await tx.delete(Notification, { userId: id });
      await tx.query('DELETE FROM user_devices WHERE "userId" = $1', [id]);
      await tx.delete(User, id);
    });
    return user;
  }

  async setPasswordHash(userId: string, passwordHash: string): Promise<void> {
    await this.repo.update(userId, {
      passwordHash,
      resetTokenHash: null,
      resetTokenExpiresAt: null,
    });
  }

  async setResetToken(userId: string, hash: string, expiresAt: Date): Promise<void> {
    await this.repo.update(userId, { resetTokenHash: hash, resetTokenExpiresAt: expiresAt });
  }

  async touchLogin(userId: string): Promise<void> {
    await this.repo.update(userId, { lastLoginAt: new Date() });
  }

  async list(filter: UsersFilterInput): Promise<UserPage> {
    const base = {
      ...(filter.role ? { role: filter.role } : {}),
      ...(filter.isActive !== undefined ? { isActive: filter.isActive } : {}),
    };
    const search = filter.search?.trim();
    const where = search
      ? [
          { ...base, fullName: ILike(`%${search}%`) },
          { ...base, email: ILike(`%${search}%`) },
          { ...base, identifier: ILike(`%${search}%`) },
        ]
      : base;
    const [items, total] = await this.repo.findAndCount({
      where,
      relations: { team: true },
      order: { createdAt: 'DESC' },
      take: filter.limit,
      skip: filter.offset,
    });
    return { items, total };
  }

  /** Active users, optionally limited to some roles. Used for notification fan-out. */
  async findActiveIdsByRoles(roles: Role[]): Promise<string[]> {
    const users = await this.repo.find({
      where: roles.map((role) => ({ role, isActive: true })),
      select: { id: true },
    });
    return users.map((u) => u.id);
  }

  async findActiveIdsByTeam(teamId: string): Promise<string[]> {
    const users = await this.repo.find({
      where: { teamId, isActive: true, role: Role.SECURITY_OFFICER },
      select: { id: true },
    });
    return users.map((u) => u.id);
  }

  listResponders(): Promise<User[]> {
    return this.repo.find({
      where: { role: Role.SECURITY_OFFICER, isActive: true },
      relations: { team: true },
      order: { fullName: 'ASC' },
    });
  }

  async countByRole(role: Role): Promise<number> {
    return this.repo.count({ where: { role } });
  }
}

export const toAuthUser = (user: User): AuthUser => ({
  id: user.id,
  email: user.email,
  fullName: user.fullName,
  role: user.role,
  teamId: user.teamId,
});
