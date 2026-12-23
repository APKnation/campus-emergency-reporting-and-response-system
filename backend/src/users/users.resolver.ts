import { Args, Context, ID, Mutation, Query, Resolver } from '@nestjs/graphql';
import { BadRequestException } from '@nestjs/common';
import { AuditService } from '../audit/audit.js';
import { CurrentUser, Roles, type AuthUser } from '../common/auth.decorators.js';
import { MANAGER_ROLES, Role } from '../common/enums.js';
import { hashPassword, verifyPassword } from '../common/password.js';
import { User } from './user.entity.js';
import {
  AdminCreateUserInput,
  AdminUpdateUserInput,
  ChangePasswordInput,
  UpdateProfileInput,
  UserPage,
  UsersFilterInput,
} from './user.inputs.js';
import { UsersService } from './users.service.js';
import { RateLimit } from '../common/rate-limit.js';
import { LIMITS } from '../common/limits.js';
import { SessionsService } from '../auth/sessions.js';
import { GeoService } from '../geo/geo.js';

@Resolver(() => User)
export class UsersResolver {
  constructor(
    private readonly users: UsersService,
    private readonly audit: AuditService,
    private readonly sessions: SessionsService,
    private readonly geo: GeoService,
  ) {}

  @Query(() => User)
  me(@CurrentUser() user: AuthUser) {
    return this.users.getById(user.id);
  }

  @RateLimit('search', LIMITS.searchesPerMinute, 60)
  @Roles(Role.ADMIN)
  @Query(() => UserPage, { name: 'users' })
  listUsers(@Args('filter', { nullable: true }) filter?: UsersFilterInput) {
    return this.users.list(filter ?? Object.assign(new UsersFilterInput(), { limit: 25, offset: 0 }));
  }

  /** Active response officers, for the assignment picker. */
  @Roles(...MANAGER_ROLES)
  @Query(() => [User])
  responders() {
    return this.users.listResponders();
  }

  @Mutation(() => User)
  async updateMyProfile(
    @CurrentUser() user: AuthUser,
    @Args('input') input: UpdateProfileInput,
    @Context('req') req: unknown,
  ) {
    const updated = await this.users.updateProfile(user.id, input);
    // Logged after saving, so the entry carries the new location.
    await this.audit.log({
      actor: user,
      action: 'user.profile_updated',
      entity: 'User',
      entityId: user.id,
      details: { fields: Object.entries(input).filter(([, value]) => value !== undefined).map(([name]) => name) },
      client: this.geo.fromRequest(req),
    });
    return updated;
  }

  @RateLimit('password-change', 5, 300)
  @Mutation(() => Boolean)
  async changeMyPassword(@CurrentUser() user: AuthUser, @Args('input') input: ChangePasswordInput) {
    const record = await this.users.findByIdWithSecret(user.id);
    if (!record || !(await verifyPassword(input.currentPassword, record.passwordHash))) {
      throw new BadRequestException('Current password is incorrect');
    }
    await this.users.setPasswordHash(user.id, await hashPassword(input.newPassword));
    // Everywhere else must sign in again with the new password.
    await this.sessions.revokeAll(user.id, user.sessionId);
    await this.audit.log({ actor: user, action: 'user.password_changed', entity: 'User', entityId: user.id });
    return true;
  }

  @Roles(Role.ADMIN)
  @Mutation(() => User)
  async adminCreateUser(@CurrentUser() actor: AuthUser, @Args('input') input: AdminCreateUserInput) {
    const created = await this.users.adminCreate(input);
    await this.audit.log({
      actor,
      action: 'user.created',
      entity: 'User',
      entityId: created.id,
      details: { email: created.email, role: created.role },
    });
    return this.users.getById(created.id);
  }

  @Roles(Role.ADMIN)
  @Mutation(() => User)
  async adminUpdateUser(@CurrentUser() actor: AuthUser, @Args('input') input: AdminUpdateUserInput) {
    const updated = await this.users.adminUpdate(actor, input);
    if (input.isActive === false) await this.sessions.revokeAll(updated.id);
    await this.audit.log({
      actor,
      action: 'user.updated',
      entity: 'User',
      entityId: updated.id,
      details: { role: input.role, isActive: input.isActive, teamId: input.teamId },
    });
    return updated;
  }

  @Roles(Role.ADMIN)
  @Mutation(() => Boolean)
  async adminDeleteUser(@CurrentUser() actor: AuthUser, @Args('id', { type: () => ID }) id: string) {
    const removed = await this.users.remove(actor, id);
    await this.audit.log({ actor, action: 'user.deleted', entity: 'User', entityId: id, details: { email: removed.email, role: removed.role } });
    return true;
  }
}
