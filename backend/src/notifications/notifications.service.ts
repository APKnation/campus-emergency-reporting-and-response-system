import { Injectable, Logger, NotFoundException, OnApplicationBootstrap } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, IsNull, Repository } from 'typeorm';
import type { AuthUser } from '../common/auth.decorators.js';
import { NotificationType, Role, Severity } from '../common/enums.js';
import { rooms, RealtimeGateway } from '../realtime/realtime.gateway.js';
import { UsersService } from '../users/users.service.js';
import { Announcement, Notification } from './notification.entities.js';

export interface NotifyPayload {
  type: NotificationType;
  title: string;
  body: string;
  emergencyId?: string;
}

export interface EmergencySignal {
  id: string;
  reference: string;
  status: string;
  severity: string;
  priority: string;
}

@Injectable()
export class NotificationsService implements OnApplicationBootstrap {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    @InjectRepository(Notification) private readonly repo: Repository<Notification>,
    @InjectRepository(Announcement) private readonly announcements: Repository<Announcement>,
    private readonly gateway: RealtimeGateway,
    private readonly users: UsersService,
  ) {}

  /** Adds the column on databases that run with DB_SYNC=false. Safe to repeat. */
  async onApplicationBootstrap(): Promise<void> {
    await this.announcements.query('ALTER TABLE "announcements" ADD COLUMN IF NOT EXISTS "location" character varying(160)');
  }

  /**
   * Persist first, then push over WebSocket. A failed push is only logged: the
   * stored notification is still delivered when the user reconnects or refetches.
   */
  async notifyUsers(userIds: string[], payload: NotifyPayload): Promise<void> {
    const unique = [...new Set(userIds)];
    if (!unique.length) return;
    try {
      const saved = await this.repo.save(
        unique.map((userId) =>
          this.repo.create({ userId, type: payload.type, title: payload.title, body: payload.body, emergencyId: payload.emergencyId ?? null }),
        ),
      );
      for (const n of saved) {
        this.gateway.emitToUsers([n.userId], 'notification:new', {
          id: n.id,
          type: n.type,
          title: n.title,
          body: n.body,
          emergencyId: n.emergencyId,
          createdAt: n.createdAt,
        });
      }
    } catch (err) {
      this.logger.error(`notification delivery failed: ${(err as Error).message}`);
    }
  }

  async notifyRoles(roles: Role[], payload: NotifyPayload): Promise<void> {
    await this.notifyUsers(await this.users.findActiveIdsByRoles(roles), payload);
  }

  /** Tell dashboards, the reporter and anyone watching the incident that it changed. */
  signalEmergency(event: 'created' | 'updated', emergency: EmergencySignal, reporterId?: string | null): void {
    try {
      const payload = { ...emergency, at: new Date().toISOString() };
      this.gateway.emitToRoom(rooms.responders, `emergency:${event}`, payload);
      this.gateway.emitToRoom(rooms.emergency(emergency.id), `emergency:${event}`, payload);
      if (reporterId) this.gateway.emitToUsers([reporterId], `emergency:${event}`, payload);
    } catch (err) {
      this.logger.error(`realtime signal failed: ${(err as Error).message}`);
    }
  }

  signalMessage(emergencyId: string, messageId: string): void {
    this.gateway.emitToRoom(rooms.emergency(emergencyId), 'incident:message', { emergencyId, messageId });
  }

  // ---- Queries ----------------------------------------------------------

  async list(userId: string, unreadOnly: boolean, limit: number, offset: number) {
    const where = { userId, ...(unreadOnly ? { readAt: IsNull() } : {}) };
    const [items, total] = await this.repo.findAndCount({
      where,
      order: { createdAt: 'DESC' },
      take: limit,
      skip: offset,
    });
    return { items, total, unread: await this.unreadCount(userId) };
  }

  unreadCount(userId: string): Promise<number> {
    return this.repo.count({ where: { userId, readAt: IsNull() } });
  }

  async markRead(userId: string, id: string): Promise<void> {
    const result = await this.repo.update({ id, userId, readAt: IsNull() }, { readAt: new Date() });
    if (!result.affected && !(await this.repo.exists({ where: { id, userId } }))) {
      throw new NotFoundException('Notification not found');
    }
  }

  async markAllRead(userId: string): Promise<void> {
    await this.repo.update({ userId, readAt: IsNull() }, { readAt: new Date() });
  }

  async markEmergencyRead(userId: string, emergencyIds: string[]): Promise<void> {
    if (!emergencyIds.length) return;
    await this.repo.update({ userId, readAt: IsNull(), emergencyId: In(emergencyIds) }, { readAt: new Date() });
  }

  // ---- Announcements ----------------------------------------------------

  recentAnnouncements(limit: number): Promise<Announcement[]> {
    return this.announcements.find({ order: { createdAt: 'DESC' }, take: limit });
  }

  async broadcast(author: AuthUser, input: { title: string; body: string; severity: Severity; location?: string | null }): Promise<Announcement> {
    const saved = await this.announcements.save(
      this.announcements.create({
        title: input.title.trim(),
        body: input.body.trim(),
        severity: input.severity,
        location: input.location?.trim() || null,
        authorId: author.id,
        authorName: author.fullName,
      }),
    );
    try {
      this.gateway.emitToRoom(rooms.campus, 'announcement:new', saved);
    } catch (err) {
      this.logger.error(`announcement push failed: ${(err as Error).message}`);
    }
    return saved;
  }
}
