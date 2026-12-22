import { Injectable, Logger, Module } from '@nestjs/common';
import { Args, Field, Float, ID, InputType, Int, ObjectType, Query, Resolver } from '@nestjs/graphql';
import { InjectRepository, TypeOrmModule } from '@nestjs/typeorm';
import { Max, Min, IsOptional, IsString } from 'class-validator';
import { Column, CreateDateColumn, Entity, ILike, Index, PrimaryGeneratedColumn, Repository } from 'typeorm';
import { Roles } from '../common/auth.decorators.js';
import { Role } from '../common/enums.js';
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

  /** Where the action came from (IP-based, approximate). */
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

@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(@InjectRepository(AuditLog) private readonly repo: Repository<AuditLog>) {}

  /** Audit logging must never break the business operation that triggered it. */
  async log(entry: AuditEntry): Promise<void> {
    try {
      await this.repo.insert({
        actorId: entry.actor?.id ?? null,
        actorEmail: entry.actor?.email ?? null,
        action: entry.action,
        entity: entry.entity,
        entityId: entry.entityId ?? null,
        details: entry.details ? JSON.stringify(entry.details) : null,
        ip: entry.client?.ip ?? null,
        location: entry.client?.location ?? null,
        latitude: entry.client?.latitude ?? null,
        longitude: entry.client?.longitude ?? null,
        userAgent: entry.client?.userAgent ?? null,
      });
    } catch (err) {
      this.logger.error(`failed to write audit log: ${(err as Error).message}`);
    }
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
  imports: [TypeOrmModule.forFeature([AuditLog])],
  providers: [AuditService, AuditResolver],
  exports: [AuditService],
})
export class AuditModule {}
