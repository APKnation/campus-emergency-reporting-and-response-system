import { Injectable, Logger, Module } from '@nestjs/common';
import { Args, Field, Float, ID, InputType, Int, ObjectType, Query, Resolver } from '@nestjs/graphql';
import { InjectRepository, TypeOrmModule } from '@nestjs/typeorm';
import { Max, Min, IsOptional, IsString } from 'class-validator';
import { Column, CreateDateColumn, Entity, ILike, Index, PrimaryGeneratedColumn, Repository } from 'typeorm';
import { Roles } from '../common/auth.decorators.js';
import { Role } from '../common/enums.js';
import { User } from '../users/user.entity.js';
import type { ClientContext } from '../geo/geo.js';

@ObjectType()
@Entity('audit_logs')
export class AuditLog {
  @Field(() => ID)
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid', nullable: true })
  actorId: string | null;

  @Field(() => String, { nullable: true })
  @Column({ type: 'varchar', length: 255, nullable: true })
  actorEmail: string | null;

  @Field()
  @Index()
  @Column({ length: 80 })
  action: string;

  @Field()
  @Column({ length: 60 })
  entity: string;

  @Field(() => String, { nullable: true })
  @Column({ type: 'varchar', length: 64, nullable: true })
  entityId: string | null;

  /** Where the actor was: the location they saved, otherwise an estimate from the IP. */
  @Field(() => String, { nullable: true })
  @Column({ type: 'varchar', length: 64, nullable: true })
  ip: string | null;

  @Field(() => String, { nullable: true })
  @Column({ type: 'varchar', length: 200, nullable: true })
  location: string | null;

  @Field(() => Float, { nullable: true })
  @Column({ type: 'double precision', nullable: true })
  latitude: number | null;

  @Field(() => Float, { nullable: true })
  @Column({ type: 'double precision', nullable: true })
  longitude: number | null;

  @Field(() => String, { nullable: true })
  @Column({ type: 'varchar', length: 300, nullable: true })
  userAgent: string | null;

  /** JSON-encoded details. */
  @Field(() => String, { nullable: true })
  @Column({ type: 'text', nullable: true })
  details: string | null;

  @Field()
  @Index()
  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}

@InputType()
export class AuditLogFilterInput {
  @Field(() => String, { nullable: true })
  @IsOptional()
  @IsString()
  action?: string;

  @Field(() => Int, { defaultValue: 50 })
  @Min(1)
  @Max(200)
  limit: number;

  @Field(() => Int, { defaultValue: 0 })
  @Min(0)
  offset: number;
}

@ObjectType()
export class AuditLogPage {
  @Field(() => [AuditLog])
  items: AuditLog[];

  @Field(() => Int)
  total: number;
}

export interface AuditEntry {
  actor?: { id: string; email: string } | null;
  action: string;
  entity: string;
  entityId?: string | null;
  details?: Record<string, unknown>;
  /** Network origin of the request; stored so admins can see where activity comes from. */
  client?: ClientContext | null;
}

/** Anyone can trigger these for someone else's account, so only the request's own origin is recorded. */
const UNVERIFIED_ACTIONS = new Set(['auth.login_failed', 'auth.reset_requested']);

@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(
    @InjectRepository(AuditLog) private readonly repo: Repository<AuditLog>,
    @InjectRepository(User) private readonly users: Repository<User>,
  ) {}

  /** Audit logging must never break the business operation that triggered it. */
  async log(entry: AuditEntry): Promise<void> {
    try {
      const place = (await this.savedPlace(entry)) ?? entry.client;
      await this.repo.insert({
        actorId: entry.actor?.id ?? null,
        actorEmail: entry.actor?.email ?? null,
        action: entry.action,
        entity: entry.entity,
        entityId: entry.entityId ?? null,
        details: entry.details ? JSON.stringify(entry.details) : null,
        ip: entry.client?.ip ?? null,
        location: place?.location ?? null,
        latitude: place?.latitude ?? null,
        longitude: place?.longitude ?? null,
        userAgent: entry.client?.userAgent ?? null,
      });
    } catch (err) {
      this.logger.error(`failed to write audit log: ${(err as Error).message}`);
    }
  }

  /** The location the actor chose at registration or on their profile, as it is right now. */
  private async savedPlace({ actor, action }: AuditEntry) {
    if (!actor || UNVERIFIED_ACTIONS.has(action)) return null;
    const user = await this.users.findOne({
      where: { id: actor.id },
      select: { id: true, locationName: true, latitude: true, longitude: true },
    });
    if (user?.latitude == null || user.longitude == null) return null;
    const location = user.locationName ?? `${user.latitude.toFixed(5)}, ${user.longitude.toFixed(5)}`;
    return { location, latitude: user.latitude, longitude: user.longitude };
  }

  async list(filter: AuditLogFilterInput): Promise<AuditLogPage> {
    const [items, total] = await this.repo.findAndCount({
      where: filter.action ? { action: ILike(`%${filter.action.replace(/[%_\\]/g, '\\$&')}%`) } : {},
      order: { createdAt: 'DESC' },
      take: filter.limit,
      skip: filter.offset,
    });
    return { items, total };
  }
}

@Resolver()
export class AuditResolver {
  constructor(private readonly audit: AuditService) {}

  @Roles(Role.ADMIN)
  @Query(() => AuditLogPage)
  auditLogs(@Args('filter', { nullable: true }) filter?: AuditLogFilterInput) {
    return this.audit.list(filter ?? Object.assign(new AuditLogFilterInput(), { limit: 50, offset: 0 }));
  }
}

@Module({
  imports: [TypeOrmModule.forFeature([AuditLog, User])],
  providers: [AuditService, AuditResolver],
  exports: [AuditService],
})
export class AuditModule {}
