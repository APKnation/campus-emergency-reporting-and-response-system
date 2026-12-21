import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { DataSource, EntityManager, In, IsNull, Repository } from 'typeorm';
import { AuditService } from '../audit/audit.js';
import { CatalogService } from '../catalog/catalog.service.js';
import type { AuthUser } from '../common/auth.decorators.js';
import {
  AssignmentStatus as A,
  EmergencyStatus as S,
  isManager,
  MessageType,
  NotificationType,
  Role,
} from '../common/enums.js';
import { Notification } from '../notifications/notification.entities.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { TeamsService } from '../teams/teams.js';
import { UsersService } from '../users/users.service.js';
import {
  AssignEmergencyInput,
  ChangeStatusInput,
  CreateEmergencyInput,
  EmergencyFilterInput,
  PostMessageInput,
  ReopenInput,
  RespondToAssignmentInput,
  SubmitResolutionInput,
  UpdateClassificationInput,
  UpdateMyEmergencyInput,
  UpdateResponseStatusInput,
} from './emergency.inputs.js';
import {
  Emergency,
  EmergencyAssignment,
  Evidence,
  IncidentMessage,
  StatusChange,
} from './emergency.entities.js';
import { generateReference } from './reference.js';
import { ACTIVE_STATUSES, canTransition, OFFICER_TARGETS } from './status-machine.js';

const OPEN_ASSIGNMENT: A[] = [A.PENDING, A.ACCEPTED, A.EN_ROUTE, A.ON_SCENE];
const MAX_EVIDENCE_PER_INCIDENT = 20;

const escapeLike = (s: string): string => s.replace(/[\\%_]/g, (c) => `\\${c}`);

@Injectable()
export class EmergenciesService {
  private readonly logger = new Logger(EmergenciesService.name);

  constructor(
    @InjectRepository(Emergency) private readonly repo: Repository<Emergency>,
    @InjectRepository(EmergencyAssignment) private readonly assignments: Repository<EmergencyAssignment>,
    @InjectRepository(IncidentMessage) private readonly messages: Repository<IncidentMessage>,
    @InjectRepository(Evidence) private readonly evidence: Repository<Evidence>,
    private readonly dataSource: DataSource,
    private readonly catalog: CatalogService,
    private readonly users: UsersService,
    private readonly teams: TeamsService,
    private readonly notifications: NotificationsService,
    private readonly audit: AuditService,
    private readonly config: ConfigService,
  ) {}

  // =====================================================================
  // Reporting
  // =====================================================================

  async create(user: AuthUser, input: CreateEmergencyInput): Promise<Emergency> {
    const category = await this.catalog.getActiveCategory(input.categoryId);

    let latitude = input.latitude ?? null;
    let longitude = input.longitude ?? null;
    let locationId: string | null = null;
    if ((latitude === null) !== (longitude === null)) {
      throw new BadRequestException('Latitude and longitude must be provided together');
    }
    if (input.locationId) {
      const location = await this.catalog.getLocation(input.locationId);
      locationId = location.id;
      latitude ??= location.latitude;
      longitude ??= location.longitude;
    }
    const locationDescription = input.locationDescription?.trim() || null;
    if (latitude === null && !locationDescription) {
      throw new BadRequestException('Tell us where this is happening: use your location, pick a spot on the map, or describe it');
    }

    let saved: Emergency | null = null;
    for (let attempt = 0; attempt < 12 && !saved; attempt++) {
      try {
        saved = await this.dataSource.transaction(async (em) => {
          const emergency = await em.save(
            em.create(Emergency, {
              reference: generateReference(attempt),
              reporterId: user.id,
              isAnonymous: input.isAnonymous,
              categoryId: category.id,
              title: input.title.trim(),
              description: input.description.trim(),
              severity: input.severity,
              priority: input.severity,
              status: S.REPORTED,
              latitude,
              longitude,
              locationId,
              locationDescription,
            }),
          );
          await em.insert(StatusChange, {
            emergencyId: emergency.id,
            fromStatus: null,
            toStatus: S.REPORTED,
            changedById: user.id,
            note: 'Report submitted',
          });
          return emergency;
        });
      } catch (err) {
        // 23505 = unique_violation on the reference; retry with a new number.
        if ((err as { code?: string }).code !== '23505' || attempt === 11) throw err;
      }
    }
    const emergency = saved!;

    // Everything below happens after the commit: failures here never lose the report.
    const recipients = emergency.priority === 'CRITICAL' ? [Role.EMERGENCY_COORDINATOR, Role.ADMIN] : [Role.EMERGENCY_COORDINATOR];
    await this.notifications.notifyRoles(recipients, {
      type: NotificationType.NEW_EMERGENCY,
      title: `New ${emergency.severity.toLowerCase()} emergency: ${category.name}`,
      body: `${emergency.reference} · ${emergency.title}`,
      emergencyId: emergency.id,
    });
    this.notifications.signalEmergency('created', this.signalOf(emergency), user.id);
    return this.getForUser(user, emergency.id);
  }

  /** Reporter edits their own report. Allowed only until the desk acknowledges it. */
  async updateMine(user: AuthUser, input: UpdateMyEmergencyInput): Promise<Emergency> {
    const existing = await this.repo.findOne({ where: { id: input.id } });
    if (!existing) throw new NotFoundException('Emergency report not found');
    if (existing.reporterId !== user.id) throw new ForbiddenException('You can only edit your own reports');

    const category = input.categoryId ? await this.catalog.getActiveCategory(input.categoryId) : null;
    const touchesPlace =
      input.latitude !== undefined || input.longitude !== undefined || input.locationId !== undefined || input.locationDescription !== undefined;
    let place: { latitude: number | null; longitude: number | null; locationId: string | null; locationDescription: string | null } | null = null;
    if (touchesPlace) {
      let latitude = input.latitude ?? null;
      let longitude = input.longitude ?? null;
      let locationId: string | null = null;
      if ((latitude === null) !== (longitude === null)) {
        throw new BadRequestException('Latitude and longitude must be provided together');
      }
      if (input.locationId) {
        const location = await this.catalog.getLocation(input.locationId);
        locationId = location.id;
        latitude ??= location.latitude;
        longitude ??= location.longitude;
      }
      const locationDescription = input.locationDescription?.trim() || null;
      if (latitude === null && !locationDescription) {
        throw new BadRequestException('Tell us where this is happening: pick a spot on the map or describe it');
      }
      place = { latitude, longitude, locationId, locationDescription };
    }

    await this.dataSource.transaction(async (em) => {
      const row = await this.lock(em, input.id);
      if (row.status !== S.REPORTED) {
        throw new ConflictException('This report is already being handled and can no longer be edited');
      }
      if (category) row.categoryId = category.id;
      if (input.title !== undefined) row.title = input.title.trim();
      if (input.description !== undefined) row.description = input.description.trim();
      if (input.severity !== undefined) {
        if (row.priority === row.severity) row.priority = input.severity;
        row.severity = input.severity;
      }
      if (input.isAnonymous !== undefined) row.isAnonymous = input.isAnonymous;
      if (place) Object.assign(row, place);
      await em.save(row);
      await em.insert(StatusChange, {
        emergencyId: row.id,
        fromStatus: S.REPORTED,
        toStatus: S.REPORTED,
        changedById: user.id,
        note: 'Report edited by reporter',
      });
    });
    await this.audit.log({ actor: user, action: 'emergency.updated', entity: 'Emergency', entityId: input.id });
    const updated = await this.getForUser(user, input.id);
    this.notifications.signalEmergency('updated', this.signalOf(updated), user.id);
    return updated;
  }

  /** Reporter withdraws (deletes) their own report. Allowed only until the desk acknowledges it. */
  async deleteMine(user: AuthUser, id: string): Promise<boolean> {
    const existing = await this.repo.findOne({ where: { id }, relations: { evidence: true } });
    if (!existing) throw new NotFoundException('Emergency report not found');
    if (existing.reporterId !== user.id) throw new ForbiddenException('You can only delete your own reports');

    await this.dataSource.transaction(async (em) => {
      const row = await this.lock(em, id);
      if (row.status !== S.REPORTED) {
        throw new ConflictException('This report is already being handled and can no longer be deleted');
      }
      await em.delete(Notification, { emergencyId: id });
      await em.delete(Emergency, { id });
    });

    const dir = this.config.get<string>('upload.dir') ?? 'uploads';
    for (const file of existing.evidence ?? []) {
      await unlink(join(dir, file.storedName)).catch(() => undefined);
    }
    await this.audit.log({
      actor: user,
      action: 'emergency.deleted',
      entity: 'Emergency',
      entityId: id,
      details: { reference: existing.reference },
    });
    this.notifications.signalEmergency('updated', this.signalOf({ ...existing, status: S.CLOSED } as Emergency), user.id);
    return true;
  }

  // =====================================================================
  // Queries
  // =====================================================================

  async getForUser(user: AuthUser, id: string): Promise<Emergency> {
    const emergency = await this.repo.findOne({
      where: { id },
      relations: {
        category: true,
        location: true,
        reporter: true,
        evidence: true,
        history: { changedBy: true },
        messages: { author: true },
        assignments: { officer: true, team: true, assignedBy: true },
      },
      order: {
        history: { createdAt: 'ASC' },
        messages: { createdAt: 'ASC' },
        assignments: { createdAt: 'ASC' },
        evidence: { createdAt: 'ASC' },
      },
    });
    if (!emergency) throw new NotFoundException('Emergency report not found');
    await this.assertCanView(user, emergency);
    return this.present(user, emergency);
  }

  listMine(user: AuthUser): Promise<Emergency[]> {
    return this.repo.find({
      where: { reporterId: user.id },
      relations: { category: true, location: true },
      order: { createdAt: 'DESC' },
      take: 100,
    });
  }

  async list(filter: EmergencyFilterInput): Promise<{ items: Emergency[]; total: number }> {
    const qb = this.repo
      .createQueryBuilder('e')
      .leftJoinAndSelect('e.category', 'c')
      .leftJoinAndSelect('e.location', 'l')
      .leftJoinAndSelect('e.reporter', 'r');

    const search = filter.search?.trim();
    if (search) {
      qb.andWhere("(e.reference ILIKE :s ESCAPE '\\' OR e.title ILIKE :s ESCAPE '\\' OR e.description ILIKE :s ESCAPE '\\' OR e.locationDescription ILIKE :s ESCAPE '\\')", {
        s: `%${escapeLike(search)}%`,
      });
    }
    if (filter.categoryId) qb.andWhere('e.categoryId = :cat', { cat: filter.categoryId });
    if (filter.priorities?.length) qb.andWhere('e.priority IN (:...pri)', { pri: filter.priorities });
    if (filter.statuses?.length) qb.andWhere('e.status IN (:...sts)', { sts: filter.statuses });
    if (filter.activeOnly) qb.andWhere('e.status IN (:...act)', { act: ACTIVE_STATUSES });
    if (filter.locationId) qb.andWhere('e.locationId = :loc', { loc: filter.locationId });
    if (filter.from) qb.andWhere('e.createdAt >= :from', { from: filter.from });
    if (filter.to) qb.andWhere('e.createdAt <= :to', { to: filter.to });

    if (filter.activeOnly) qb.orderBy('e.priority', 'DESC').addOrderBy('e.createdAt', 'DESC');
    else qb.orderBy('e.createdAt', 'DESC');

    const [items, total] = await qb.take(filter.limit).skip(filter.offset).getManyAndCount();
    return { items, total };
  }

  /** The officer's own queue, plus team assignments still awaiting a taker. */
  listAssignments(user: AuthUser): Promise<EmergencyAssignment[]> {
    return this.assignments.find({
      where: [
        { officerId: user.id },
        ...(user.teamId ? [{ teamId: user.teamId, officerId: IsNull(), isActive: true, status: A.PENDING }] : []),
      ],
      relations: { emergency: { category: true, location: true }, assignedBy: true, team: true, officer: true },
      order: { createdAt: 'DESC' },
      take: 100,
    });
  }

  async listMessages(user: AuthUser, emergencyId: string): Promise<IncidentMessage[]> {
    return (await this.getForUser(user, emergencyId)).messages ?? [];
  }

  // =====================================================================
  // Classification and status
  // =====================================================================

  async updateClassification(user: AuthUser, input: UpdateClassificationInput): Promise<Emergency> {
    if (input.categoryId === undefined && input.priority === undefined) {
      throw new BadRequestException('Nothing to update');
    }
    const changes: string[] = [];
    await this.dataSource.transaction(async (em) => {
      const emergency = await this.lock(em, input.emergencyId);
      const patch: Partial<Emergency> = {};
      if (input.categoryId && input.categoryId !== emergency.categoryId) {
        const category = await this.catalog.getActiveCategory(input.categoryId);
        patch.categoryId = category.id;
        changes.push(`category → ${category.name}`);
      }
      if (input.priority && input.priority !== emergency.priority) {
        patch.priority = input.priority;
        changes.push(`priority ${emergency.priority} → ${input.priority}`);
      }
      if (!changes.length) return;
      await em.update(Emergency, emergency.id, patch);
      await em.insert(StatusChange, {
        emergencyId: emergency.id,
        fromStatus: emergency.status,
        toStatus: emergency.status,
        changedById: user.id,
        note: `Classification updated: ${changes.join(', ')}${input.note ? `. ${input.note}` : ''}`,
      });
    });
    const updated = await this.getForUser(user, input.emergencyId);
    if (changes.length) {
      this.notifications.signalEmergency('updated', this.signalOf(updated), updated.reporter?.id ?? null);
      await this.audit.log({
        actor: user,
        action: 'emergency.classified',
        entity: 'Emergency',
        entityId: updated.id,
        details: { changes },
      });
    }
    return updated;
  }

  async changeStatus(user: AuthUser, input: ChangeStatusInput): Promise<Emergency> {
    const manager = isManager(user.role);
    const isOfficer = user.role === Role.SECURITY_OFFICER;
    if (!manager && !isOfficer) throw new ForbiddenException('You cannot change the status of this incident');
    if (input.status === S.REPORTED) throw new BadRequestException('An incident cannot return to Reported');

    let from: S = S.REPORTED;
    const reporterId = await this.dataSource.transaction(async (em) => {
      const emergency = await this.lock(em, input.emergencyId);
      from = emergency.status;
      if (!manager) {
        if (!OFFICER_TARGETS.includes(input.status) || !(await this.hasOpenAssignment(em, emergency.id, user))) {
          throw new ForbiddenException('Only the assigned officer can mark an incident in progress or resolved');
        }
      }
      if (!canTransition(emergency.status, input.status)) {
        throw new BadRequestException(`An incident that is ${emergency.status} cannot move to ${input.status}`);
      }
      if (input.status === S.REOPENED) throw new BadRequestException('Use the reopen action and give a reason');
      await this.applyStatus(em, emergency, input.status, user.id, input.note ?? null);
      if (input.status === S.RESOLVED) await this.completeAssignments(em, emergency.id);
      return emergency.reporterId;
    });

    const updated = await this.getForUser(user, input.emergencyId);
    await this.afterStatusChange(user, updated, from, reporterId, input.note);
    return updated;
  }

  async reopen(user: AuthUser, input: ReopenInput): Promise<Emergency> {
    let from: S = S.REPORTED;
    const reporterId = await this.dataSource.transaction(async (em) => {
      const emergency = await this.lock(em, input.emergencyId);
      from = emergency.status;
      if (!canTransition(emergency.status, S.REOPENED)) {
        throw new BadRequestException('Only resolved or closed incidents can be reopened');
      }
      await em.update(EmergencyAssignment, { emergencyId: emergency.id, isActive: true }, { isActive: false });
      await this.applyStatus(em, emergency, S.REOPENED, user.id, `Reopened: ${input.reason}`);
      return emergency.reporterId;
    });
    const updated = await this.getForUser(user, input.emergencyId);
    await this.afterStatusChange(user, updated, from, reporterId, `Reopened: ${input.reason}`);
    return updated;
  }

  // =====================================================================
  // Assignment workflow
  // =====================================================================

  async assign(user: AuthUser, input: AssignEmergencyInput): Promise<Emergency> {
    if (!input.officerId === !input.teamId) {
      throw new BadRequestException('Choose either an officer or a team');
    }

    let targets: string[] = [];
    let displaced: string[] = [];
    let reporterId = '';
    let statusFrom = S.REPORTED as S;

    if (input.officerId) {
      const officer = await this.users.findById(input.officerId);
      if (!officer?.isActive || officer.role !== Role.SECURITY_OFFICER) {
        throw new BadRequestException('Selected user is not an active response officer');
      }
      targets = [officer.id];
    } else {
      const team = await this.teams.get(input.teamId!);
      if (!team.isActive) throw new BadRequestException('This team is not active');
      targets = await this.users.findActiveIdsByTeam(team.id);
      if (!targets.length) throw new BadRequestException('This team has no active officers');
    }

    const assignment = await this.dataSource.transaction(async (em) => {
      const emergency = await this.lock(em, input.emergencyId);
      statusFrom = emergency.status;
      reporterId = emergency.reporterId;
      if (emergency.status === S.RESOLVED || emergency.status === S.CLOSED) {
        throw new BadRequestException('Reopen this incident before assigning it');
      }

      const previous = await em.find(EmergencyAssignment, {
        where: { emergencyId: emergency.id, isActive: true, status: In(OPEN_ASSIGNMENT) },
      });
      displaced = previous.map((p) => p.officerId).filter((id): id is string => !!id);
      if (previous.length) {
        await em.update(EmergencyAssignment, { id: In(previous.map((p) => p.id)) }, { isActive: false, status: A.REASSIGNED });
      }

      const created = await em.save(
        em.create(EmergencyAssignment, {
          emergencyId: emergency.id,
          officerId: input.officerId ?? null,
          teamId: input.teamId ?? null,
          assignedById: user.id,
          status: A.PENDING,
          isActive: true,
          note: input.note?.trim() || null,
        }),
      );

      if (emergency.status === S.REPORTED) {
        await this.applyStatus(em, emergency, S.ACKNOWLEDGED, user.id, 'Acknowledged by emergency desk');
      }
      if ((emergency.status as S) !== S.ASSIGNED) {
        await this.applyStatus(em, emergency, S.ASSIGNED, user.id, previous.length ? 'Reassigned' : 'Assigned to response');
      }
      return created;
    });

    const updated = await this.getForUser(user, input.emergencyId);
    await this.notifications.notifyUsers(targets, {
      type: NotificationType.ASSIGNMENT,
      title: `New assignment: ${updated.category?.name ?? 'Emergency'}`,
      body: `${updated.reference} · ${updated.title}`,
      emergencyId: updated.id,
    });
    await this.notifications.notifyUsers(displaced.filter((id) => !targets.includes(id)), {
      type: NotificationType.ASSIGNMENT,
      title: 'Assignment reassigned',
      body: `${updated.reference} has been reassigned to someone else.`,
      emergencyId: updated.id,
    });
    if (statusFrom !== S.ASSIGNED) {
      await this.notifications.notifyUsers([reporterId], {
        type: NotificationType.STATUS_CHANGE,
        title: 'Responders assigned',
        body: `${updated.reference} has been assigned to a response ${input.teamId ? 'team' : 'officer'}.`,
        emergencyId: updated.id,
      });
    }
    this.notifications.signalEmergency('updated', this.signalOf(updated), reporterId);
    await this.audit.log({
      actor: user,
      action: 'emergency.assigned',
      entity: 'Emergency',
      entityId: updated.id,
      details: { assignmentId: assignment.id, officerId: input.officerId, teamId: input.teamId },
    });
    return updated;
  }

  async respondToAssignment(user: AuthUser, input: RespondToAssignmentInput): Promise<EmergencyAssignment> {
    const reason = input.reason?.trim();
    if (!input.accept && (!reason || reason.length < 5)) {
      throw new BadRequestException('Please give a reason for rejecting this assignment');
    }

    let emergencyId = '';
    await this.dataSource.transaction(async (em) => {
      const assignment = await em.findOne(EmergencyAssignment, { where: { id: input.assignmentId } });
      if (!assignment) throw new NotFoundException('Assignment not found');
      emergencyId = assignment.emergencyId;
      const emergency = await this.lock(em, assignment.emergencyId);

      const fresh = await em.findOneOrFail(EmergencyAssignment, { where: { id: assignment.id }, lock: { mode: 'pessimistic_write' } });
      const targeted = fresh.officerId === user.id || (!fresh.officerId && !!fresh.teamId && fresh.teamId === user.teamId);
      if (!targeted || user.role !== Role.SECURITY_OFFICER) throw new ForbiddenException('This assignment is not yours');
      if (!fresh.isActive || fresh.status !== A.PENDING) {
        throw new ConflictException('This assignment has already been answered or replaced');
      }

      if (input.accept) {
        await em.update(EmergencyAssignment, fresh.id, { officerId: user.id, status: A.ACCEPTED, respondedAt: new Date() });
      } else {
        await em.update(EmergencyAssignment, fresh.id, {
          officerId: fresh.officerId ?? user.id,
          status: A.REJECTED,
          isActive: false,
          rejectionReason: reason,
          respondedAt: new Date(),
        });
        if (emergency.status === S.ASSIGNED) {
          await this.applyStatus(em, emergency, S.ACKNOWLEDGED, user.id, `Assignment rejected by ${user.fullName}: ${reason}`);
        }
      }
    });

    const emergency = await this.repo.findOneOrFail({ where: { id: emergencyId } });
    if (input.accept) {
      await this.notifications.notifyRoles([Role.EMERGENCY_COORDINATOR], {
        type: NotificationType.ASSIGNMENT,
        title: 'Assignment accepted',
        body: `${user.fullName} accepted ${emergency.reference}.`,
        emergencyId,
      });
      await this.notifications.notifyUsers([emergency.reporterId], {
        type: NotificationType.STATUS_CHANGE,
        title: 'A responder is on the way',
        body: `An officer has accepted ${emergency.reference}.`,
        emergencyId,
      });
    } else {
      await this.notifications.notifyRoles([Role.EMERGENCY_COORDINATOR], {
        type: NotificationType.ASSIGNMENT,
        title: 'Assignment rejected: needs reassignment',
        body: `${user.fullName} rejected ${emergency.reference}: ${reason}`,
        emergencyId,
      });
    }
    this.notifications.signalEmergency('updated', this.signalOf(emergency), emergency.reporterId);
    return this.assignments.findOneOrFail({
      where: { id: input.assignmentId },
      relations: { emergency: { category: true, location: true }, officer: true, team: true, assignedBy: true },
    });
  }

  async updateResponseStatus(user: AuthUser, input: UpdateResponseStatusInput): Promise<EmergencyAssignment> {
    const allowed: Partial<Record<A, A[]>> = {
      [A.ACCEPTED]: [A.EN_ROUTE, A.ON_SCENE],
      [A.EN_ROUTE]: [A.ON_SCENE],
    };
    let emergencyId = '';
    let moved = false;
    await this.dataSource.transaction(async (em) => {
      const assignment = await em.findOne(EmergencyAssignment, { where: { id: input.assignmentId } });
      if (!assignment) throw new NotFoundException('Assignment not found');
      emergencyId = assignment.emergencyId;
      const emergency = await this.lock(em, assignment.emergencyId);
      if (assignment.officerId !== user.id || !assignment.isActive) throw new ForbiddenException('This assignment is not yours');
      if (!allowed[assignment.status]?.includes(input.status)) {
        throw new BadRequestException(`Cannot move from ${assignment.status} to ${input.status}`);
      }
      await em.update(EmergencyAssignment, assignment.id, { status: input.status });
      if (input.status === A.ON_SCENE && !emergency.arrivedAt) {
        await em.update(Emergency, emergency.id, { arrivedAt: new Date() });
      }
      if (emergency.status === S.ASSIGNED || emergency.status === S.REOPENED) {
        await this.applyStatus(em, emergency, S.IN_PROGRESS, user.id, input.status === A.EN_ROUTE ? 'Officer en route' : 'Officer on scene');
        moved = true;
      }
    });

    const emergency = await this.repo.findOneOrFail({ where: { id: emergencyId } });
    const label = input.status === A.EN_ROUTE ? 'is on the way' : 'has arrived on scene';
    await this.notifications.notifyUsers([emergency.reporterId], {
      type: NotificationType.STATUS_CHANGE,
      title: input.status === A.EN_ROUTE ? 'Responder en route' : 'Responder on scene',
      body: `An officer ${label} for ${emergency.reference}.`,
      emergencyId,
    });
    if (moved) {
      await this.notifications.notifyRoles([Role.EMERGENCY_COORDINATOR], {
        type: NotificationType.STATUS_CHANGE,
        title: 'Response in progress',
        body: `${user.fullName} ${label} for ${emergency.reference}.`,
        emergencyId,
      });
    }
    this.notifications.signalEmergency('updated', this.signalOf(emergency), emergency.reporterId);
    return this.assignments.findOneOrFail({
      where: { id: input.assignmentId },
      relations: { emergency: { category: true, location: true }, officer: true, team: true, assignedBy: true },
    });
  }

  // =====================================================================
  // Communication and resolution
  // =====================================================================

  async postMessage(user: AuthUser, input: PostMessageInput): Promise<IncidentMessage> {
    const emergency = await this.repo.findOne({ where: { id: input.emergencyId } });
    if (!emergency) throw new NotFoundException('Emergency report not found');
    await this.assertCanView(user, emergency);
    if (emergency.status === S.CLOSED) throw new BadRequestException('This incident is closed');

    const responder = isManager(user.role) || user.role === Role.SECURITY_OFFICER;
    if (input.type === MessageType.RESOLUTION) throw new BadRequestException('Use the resolution report form');
    // Reporters can only chat; the type is forced so they cannot post internal actions.
    const type = responder ? input.type : MessageType.MESSAGE;

    const saved = await this.messages.save(
      this.messages.create({ emergencyId: emergency.id, authorId: user.id, type, body: input.body.trim() }),
    );
    this.notifications.signalMessage(emergency.id, saved.id);

    if (!responder) {
      const officerIds = await this.activeOfficerIds(emergency.id);
      await this.notifications.notifyUsers(officerIds, {
        type: NotificationType.MESSAGE,
        title: `Message from reporter · ${emergency.reference}`,
        body: saved.body.slice(0, 140),
        emergencyId: emergency.id,
      });
    } else if (type !== MessageType.ACTION && emergency.reporterId !== user.id) {
      await this.notifications.notifyUsers([emergency.reporterId], {
        type: NotificationType.MESSAGE,
        title: `Update on ${emergency.reference}`,
        body: saved.body.slice(0, 140),
        emergencyId: emergency.id,
      });
    }
    return this.messages.findOneOrFail({ where: { id: saved.id }, relations: { author: true } });
  }

  async submitResolution(user: AuthUser, input: SubmitResolutionInput): Promise<Emergency> {
    const manager = isManager(user.role);
    let from: S = S.REPORTED;
    let messageId = '';
    const reporterId = await this.dataSource.transaction(async (em) => {
      const emergency = await this.lock(em, input.emergencyId);
      from = emergency.status;
      if (!manager && !(await this.hasOpenAssignment(em, emergency.id, user, true))) {
        throw new ForbiddenException('Only the assigned officer can submit a resolution report');
      }
      if (!canTransition(emergency.status, S.RESOLVED)) {
        throw new BadRequestException(`An incident that is ${emergency.status} cannot be resolved`);
      }
      const message = await em.save(
        em.create(IncidentMessage, {
          emergencyId: emergency.id,
          authorId: user.id,
          type: MessageType.RESOLUTION,
          body: input.summary.trim(),
        }),
      );
      messageId = message.id;
      await this.completeAssignments(em, emergency.id);
      await this.applyStatus(em, emergency, S.RESOLVED, user.id, 'Resolution report submitted');
      return emergency.reporterId;
    });
    this.notifications.signalMessage(input.emergencyId, messageId);
    const updated = await this.getForUser(user, input.emergencyId);
    await this.afterStatusChange(user, updated, from, reporterId, 'Resolution report submitted');
    return updated;
  }

  // =====================================================================
  // Evidence
  // =====================================================================

  async addEvidence(
    user: AuthUser,
    emergencyId: string,
    file: { originalname: string; filename: string; mimetype: string; size: number },
  ): Promise<Evidence> {
    const emergency = await this.repo.findOne({ where: { id: emergencyId } });
    if (!emergency) throw new NotFoundException('Emergency report not found');
    await this.assertCanView(user, emergency);
    if (emergency.status === S.CLOSED) throw new BadRequestException('This incident is closed');
    if ((await this.evidence.count({ where: { emergencyId } })) >= MAX_EVIDENCE_PER_INCIDENT) {
      throw new BadRequestException(`A maximum of ${MAX_EVIDENCE_PER_INCIDENT} files can be attached`);
    }
    return this.evidence.save(
      this.evidence.create({
        emergencyId,
        uploadedById: user.id,
        // Strip path parts and control characters; never used for storage paths.
        originalName: file.originalname.replace(/[\\/\u0000-\u001f]/g, '_').slice(0, 255),
        storedName: file.filename,
        mimeType: file.mimetype,
        size: file.size,
      }),
    );
  }

  async getEvidenceForDownload(user: AuthUser, evidenceId: string): Promise<Evidence> {
    const evidence = await this.evidence.findOne({ where: { id: evidenceId } });
    if (!evidence) throw new NotFoundException('File not found');
    const emergency = await this.repo.findOne({ where: { id: evidence.emergencyId } });
    if (!emergency) throw new NotFoundException('File not found');
    await this.assertCanView(user, emergency);
    return evidence;
  }

  // =====================================================================
  // Internals
  // =====================================================================

  private signalOf(e: Emergency) {
    return { id: e.id, reference: e.reference, status: e.status, severity: e.severity, priority: e.priority };
  }

  private lock(em: EntityManager, id: string): Promise<Emergency> {
    return em
      .findOne(Emergency, { where: { id }, lock: { mode: 'pessimistic_write' } })
      .then((e) => {
        if (!e) throw new NotFoundException('Emergency report not found');
        return e;
      });
  }

  private async applyStatus(em: EntityManager, emergency: Emergency, to: S, actorId: string, note: string | null): Promise<void> {
    const from = emergency.status;
    const now = new Date();
    const patch: Partial<Emergency> = { status: to };
    if (to !== S.REPORTED && !emergency.acknowledgedAt) patch.acknowledgedAt = now;
    if (to === S.RESOLVED) patch.resolvedAt = now;
    if (to === S.CLOSED) patch.closedAt = now;
    if (to === S.REOPENED) {
      patch.resolvedAt = null;
      patch.closedAt = null;
    }
    await em.update(Emergency, emergency.id, patch);
    await em.insert(StatusChange, { emergencyId: emergency.id, fromStatus: from, toStatus: to, changedById: actorId, note });
    Object.assign(emergency, patch);
  }

  private async completeAssignments(em: EntityManager, emergencyId: string): Promise<void> {
    await em.update(
      EmergencyAssignment,
      { emergencyId, isActive: true, status: In([A.ACCEPTED, A.EN_ROUTE, A.ON_SCENE]) },
      { status: A.COMPLETED },
    );
  }

  private async hasOpenAssignment(em: EntityManager, emergencyId: string, user: AuthUser, acceptedOnly = false): Promise<boolean> {
    const statuses = acceptedOnly ? [A.ACCEPTED, A.EN_ROUTE, A.ON_SCENE] : OPEN_ASSIGNMENT;
    return em.exists(EmergencyAssignment, {
      where: { emergencyId, officerId: user.id, isActive: true, status: In(statuses) },
    });
  }

  private async activeOfficerIds(emergencyId: string): Promise<string[]> {
    const rows = await this.assignments.find({
      where: { emergencyId, isActive: true, status: In([A.ACCEPTED, A.EN_ROUTE, A.ON_SCENE]) },
      select: { officerId: true },
    });
    return rows.map((r) => r.officerId).filter((id): id is string => !!id);
  }

  private async afterStatusChange(user: AuthUser, emergency: Emergency, from: S, reporterId: string, note?: string | null) {
    await this.notifications.notifyUsers([reporterId], {
      type: NotificationType.STATUS_CHANGE,
      title: `${emergency.reference} is now ${emergency.status.replace('_', ' ').toLowerCase()}`,
      body: note?.slice(0, 160) || `Status changed from ${from.replace('_', ' ').toLowerCase()}.`,
      emergencyId: emergency.id,
    });
    if (!isManager(user.role)) {
      await this.notifications.notifyRoles([Role.EMERGENCY_COORDINATOR], {
        type: NotificationType.STATUS_CHANGE,
        title: `${emergency.reference} is now ${emergency.status.replace('_', ' ').toLowerCase()}`,
        body: `Updated by ${user.fullName}.`,
        emergencyId: emergency.id,
      });
    }
    this.notifications.signalEmergency('updated', this.signalOf(emergency), reporterId);
    await this.audit.log({
      actor: user,
      action: 'emergency.status_changed',
      entity: 'Emergency',
      entityId: emergency.id,
      details: { from, to: emergency.status },
    });
  }

  /** Managers see everything; reporters their own; officers what they are assigned to. */
  private async assertCanView(user: AuthUser, emergency: Pick<Emergency, 'id' | 'reporterId'>): Promise<void> {
    if (isManager(user.role) || emergency.reporterId === user.id) return;
    if (user.role === Role.SECURITY_OFFICER) {
      const assigned = await this.assignments.exists({
        where: [
          { emergencyId: emergency.id, officerId: user.id },
          ...(user.teamId ? [{ emergencyId: emergency.id, teamId: user.teamId }] : []),
        ],
      });
      if (assigned) return;
    }
    throw new ForbiddenException('You do not have access to this incident');
  }

  /**
   * Apply privacy rules before returning an incident:
   * anonymous reporters are hidden from officers, and reporters never see
   * internal action notes or rejection reasons.
   */
  private present(user: AuthUser, emergency: Emergency): Emergency {
    const manager = isManager(user.role);
    const isReporter = emergency.reporterId === user.id;
    const hideReporter = emergency.isAnonymous && !manager && !isReporter;
    const reporterView = isReporter && !manager;

    if (hideReporter) emergency.reporter = null;
    if (emergency.messages) {
      emergency.messages = emergency.messages
        .filter((m) => !(reporterView && m.type === MessageType.ACTION))
        .map((m) => (hideReporter && m.authorId === emergency.reporterId ? Object.assign(m, { author: null }) : m));
    }
    if (reporterView && emergency.assignments) {
      emergency.assignments = emergency.assignments.map((a) => Object.assign(a, { note: null, rejectionReason: null }));
    }
    return emergency;
  }
}
