import { Module } from '@nestjs/common';
import { Args, Field, ID, InputType, Int, Mutation, ObjectType, Query, Resolver } from '@nestjs/graphql';
import { TypeOrmModule } from '@nestjs/typeorm';
import { IsEnum, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { AuditModule, AuditService } from '../audit/audit.js';
import { CurrentUser, Roles, type AuthUser } from '../common/auth.decorators.js';
import { MANAGER_ROLES, Role, Severity } from '../common/enums.js';
import { RealtimeModule } from '../realtime/realtime.module.js';
import { UsersModule } from '../users/users.module.js';
import { Announcement, Notification } from './notification.entities.js';
import { NotificationsService } from './notifications.service.js';
import { RateLimit } from '../common/rate-limit.js';
import { LIMITS } from '../common/limits.js';

@ObjectType()
export class NotificationPage {
  @Field(() => [Notification])
  items: Notification[];

  @Field(() => Int)
  total: number;

  @Field(() => Int)
  unread: number;
}

@InputType()
export class AnnouncementInput {
  @Field()
  @IsString()
  @MinLength(3)
  @MaxLength(160)
  title: string;

  @Field()
  @IsString()
  @MinLength(5)
  @MaxLength(2000)
  body: string;

  @Field(() => String, { nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(160)
  location?: string | null;

  @Field(() => Severity, { defaultValue: Severity.MEDIUM })
  @IsEnum(Severity)
  severity: Severity;
}

@Resolver()
export class NotificationsResolver {
  constructor(
    private readonly notifications: NotificationsService,
    private readonly audit: AuditService,
  ) {}

  @Query(() => NotificationPage)
  myNotifications(
    @CurrentUser() user: AuthUser,
    @Args('unreadOnly', { defaultValue: false }) unreadOnly: boolean,
    @Args('limit', { type: () => Int, defaultValue: 30 }) limit: number,
    @Args('offset', { type: () => Int, defaultValue: 0 }) offset: number,
  ) {
    return this.notifications.list(user.id, unreadOnly, Math.min(Math.max(limit, 1), 100), Math.max(offset, 0));
  }

  @Mutation(() => Boolean)
  async markNotificationRead(@CurrentUser() user: AuthUser, @Args('id', { type: () => ID }) id: string) {
    await this.notifications.markRead(user.id, id);
    return true;
  }

  @Mutation(() => Boolean)
  async markAllNotificationsRead(@CurrentUser() user: AuthUser) {
    await this.notifications.markAllRead(user.id);
    return true;
  }

  @Query(() => [Announcement])
  announcements(@Args('limit', { type: () => Int, defaultValue: 10 }) limit: number) {
    return this.notifications.recentAnnouncements(Math.min(Math.max(limit, 1), 50));
  }

  /** Emergency personnel only. */
  @RateLimit('broadcast', LIMITS.broadcastsPerMinute, 60)
  @Roles(...MANAGER_ROLES, Role.SECURITY_OFFICER)
  @Mutation(() => Announcement)
  async broadcastAnnouncement(@CurrentUser() user: AuthUser, @Args('input') input: AnnouncementInput) {
    const saved = await this.notifications.broadcast(user, input);
    await this.audit.log({
      actor: user,
      action: 'announcement.broadcast',
      entity: 'Announcement',
      entityId: saved.id,
      details: { title: saved.title, severity: saved.severity },
    });
    return saved;
  }
}

@Module({
  imports: [TypeOrmModule.forFeature([Notification, Announcement]), RealtimeModule, UsersModule, AuditModule],
  providers: [NotificationsService, NotificationsResolver],
  exports: [NotificationsService],
})
export class NotificationsModule {}
