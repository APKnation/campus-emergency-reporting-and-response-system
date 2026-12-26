import { BadRequestException, Injectable, Module } from '@nestjs/common';
import { Args, Field, Float, ID, InputType, Int, ObjectType, Query, Resolver } from '@nestjs/graphql';
import { InjectRepository, TypeOrmModule } from '@nestjs/typeorm';
import { Type } from 'class-transformer';
import { IsDate, IsOptional } from 'class-validator';
import { Repository } from 'typeorm';
import { AuditModule, AuditService } from '../audit/audit.js';
import { CurrentUser, Roles, type AuthUser } from '../common/auth.decorators.js';
import { toCsv } from '../common/csv.js';
import { MANAGER_ROLES } from '../common/enums.js';
import { Emergency, EmergencyAssignment } from '../emergencies/emergency.entities.js';
import { ACTIVE_STATUSES } from '../emergencies/status-machine.js';
import { CacheService } from '../redis/redis.module.js';
import { RateLimit } from '../common/rate-limit.js';
import { LIMITS } from '../common/limits.js';

const DAY = 86_400_000;

@InputType()
export class DateRangeInput {
  @Field(() => Date, { nullable: true })
  @IsOptional()
  @Type(() => Date)
  @IsDate()
  from?: Date;

  @Field(() => Date, { nullable: true })
  @IsOptional()
  @Type(() => Date)
  @IsDate()
  to?: Date;
}

@ObjectType()
export class CountItem {
  @Field()
  label: string;

  @Field(() => Int)
  count: number;
}

@ObjectType()
export class HotspotItem {
  @Field(() => ID, { nullable: true })
  locationId: string | null;

  @Field()
  name: string;

  @Field(() => Int)
  count: number;

  @Field(() => Float, { nullable: true })
  latitude: number | null;

  @Field(() => Float, { nullable: true })
  longitude: number | null;

  /** What is reported here, most frequent first. */
  @Field(() => [CountItem])
  categories: CountItem[];
}

@ObjectType()
export class OfficerPerformance {
  @Field(() => ID)
  officerId: string;

  @Field()
  name: string;

  @Field(() => Int)
  assigned: number;

  @Field(() => Int)
  completed: number;

  @Field(() => Int)
  rejected: number;

  @Field(() => Float, { nullable: true })
  avgResolutionSeconds: number | null;
}

@ObjectType()
export class TrendPoint {
  @Field()
  date: string;

  @Field(() => Int)
  count: number;
}

@ObjectType()
export class AnalyticsSummary {
  @Field(() => Date)
  from: Date;

  @Field(() => Date)
  to: Date;

  @Field(() => Int)
  total: number;

  /** Reported but not yet acknowledged. */
  @Field(() => Int)
  pending: number;

  /** Acknowledged and being handled. */
  @Field(() => Int)
  active: number;

  @Field(() => Int)
  resolved: number;

  @Field(() => [CountItem])
  byCategory: CountItem[];

  @Field(() => [CountItem])
  byPriority: CountItem[];

  @Field(() => [CountItem])
  byStatus: CountItem[];

  @Field(() => Float, { nullable: true })
  avgAcknowledgeSeconds: number | null;

  @Field(() => Float, { nullable: true })
  avgArrivalSeconds: number | null;

  @Field(() => Float, { nullable: true })
  avgResolutionSeconds: number | null;

  @Field(() => [HotspotItem])
  hotspots: HotspotItem[];

  @Field(() => [OfficerPerformance])
  officers: OfficerPerformance[];

  @Field(() => [TrendPoint])
  trend: TrendPoint[];
}

const num = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v));

@Injectable()
export class AnalyticsService {
  constructor(
    @InjectRepository(Emergency) private readonly emergencies: Repository<Emergency>,
    @InjectRepository(EmergencyAssignment) private readonly assignments: Repository<EmergencyAssignment>,
    private readonly cache: CacheService,
  ) {}

  private range(input?: DateRangeInput): { from: Date; to: Date } {
    const to = input?.to ?? new Date();
    const from = input?.from ?? new Date(to.getTime() - 30 * DAY);
    if (from > to) throw new BadRequestException('The start date must be before the end date');
    if (to.getTime() - from.getTime() > 366 * DAY) throw new BadRequestException('Choose a range of at most one year');
    return { from, to };
  }

  async summary(input?: DateRangeInput): Promise<AnalyticsSummary> {
    const { from, to } = this.range(input);
    // Bucket the key to the minute so repeated dashboard loads share a cache entry.
    const key = `analytics:${Math.floor(from.getTime() / 60_000)}:${Math.floor(to.getTime() / 60_000)}`;
    const cached = await this.cache.get<AnalyticsSummary>(key);
    if (cached) return { ...cached, from: new Date(cached.from), to: new Date(cached.to) };

    const base = () =>
      this.emergencies.createQueryBuilder('e').where('e.createdAt BETWEEN :from AND :to', { from, to });
    const groupCount = (raw: { key: string; count: string }[]): CountItem[] =>
      raw.map((r) => ({ label: r.key, count: Number(r.count) }));

    const [byStatusRaw, byCategoryRaw, byPriorityRaw, timings, hotspotRaw, officerRaw, trendRaw, placeRaw] = await Promise.all([
      base().select('e.status', 'key').addSelect('COUNT(*)', 'count').groupBy('e.status').getRawMany(),
      base()
        .innerJoin('e.category', 'c')
        .select('c.name', 'key')
        .addSelect('COUNT(*)', 'count')
        .groupBy('c.name')
        .orderBy('COUNT(*)', 'DESC')
        .getRawMany(),
      base().select('e.priority', 'key').addSelect('COUNT(*)', 'count').groupBy('e.priority').getRawMany(),
      base()
        .select('AVG(EXTRACT(EPOCH FROM (e.acknowledgedAt - e.createdAt)))', 'ack')
        .addSelect('AVG(EXTRACT(EPOCH FROM (e.arrivedAt - e.createdAt)))', 'arrival')
        .addSelect('AVG(EXTRACT(EPOCH FROM (e.resolvedAt - e.createdAt)))', 'resolution')
        .getRawOne(),
      base()
        .innerJoin('e.location', 'l')
        .select('l.id', 'id')
        .addSelect('l.name', 'name')
        .addSelect('l.latitude', 'lat')
        .addSelect('l.longitude', 'lng')
        .addSelect('COUNT(*)', 'count')
        .groupBy('l.id')
        .addGroupBy('l.name')
        .addGroupBy('l.latitude')
        .addGroupBy('l.longitude')
        .orderBy('COUNT(*)', 'DESC')
        .limit(8)
        .getRawMany(),
      this.assignments
        .createQueryBuilder('a')
        .innerJoin('a.officer', 'o')
        .innerJoin('a.emergency', 'e')
        .where('e.createdAt BETWEEN :from AND :to', { from, to })
        .andWhere("a.status <> 'REASSIGNED'")
        .select('o.id', 'id')
        .addSelect('o.fullName', 'name')
        .addSelect('COUNT(*)', 'assigned')
        .addSelect("COUNT(*) FILTER (WHERE a.status = 'COMPLETED')", 'completed')
        .addSelect("COUNT(*) FILTER (WHERE a.status = 'REJECTED')", 'rejected')
        .addSelect(
          "AVG(EXTRACT(EPOCH FROM (e.resolvedAt - a.createdAt))) FILTER (WHERE a.status = 'COMPLETED')",
          'avgres',
        )
        .groupBy('o.id')
        .addGroupBy('o.fullName')
        .orderBy('COUNT(*)', 'DESC')
        .getRawMany(),
      base()
        .select("TO_CHAR(DATE_TRUNC('day', e.createdAt AT TIME ZONE 'UTC'), 'YYYY-MM-DD')", 'day')
        .addSelect('COUNT(*)', 'count')
        .groupBy('day')
        .orderBy('day', 'ASC')
        .getRawMany(),
      base()
        .innerJoin('e.category', 'c')
        .andWhere('e.locationId IS NOT NULL')
        .select('e.locationId', 'id')
        .addSelect('c.name', 'key')
        .addSelect('COUNT(*)', 'count')
        .groupBy('e.locationId')
        .addGroupBy('c.name')
        .orderBy('COUNT(*)', 'DESC')
        .addOrderBy('c.name', 'ASC')
        .getRawMany(),
    ]);

    const byStatus = groupCount(byStatusRaw);
    const countOf = (statuses: readonly string[]) =>
      byStatus.filter((s) => statuses.includes(s.label)).reduce((n, s) => n + s.count, 0);

    const perDay = new Map<string, number>(trendRaw.map((r: { day: string; count: string }) => [r.day, Number(r.count)]));
    const trend: TrendPoint[] = [];
    for (let t = Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate()); t <= to.getTime(); t += DAY) {
      const date = new Date(t).toISOString().slice(0, 10);
      trend.push({ date, count: perDay.get(date) ?? 0 });
    }

    const result: AnalyticsSummary = {
      from,
      to,
      total: byStatus.reduce((n, s) => n + s.count, 0),
      pending: countOf(['REPORTED']),
      active: countOf(ACTIVE_STATUSES.filter((s) => s !== 'REPORTED')),
      resolved: countOf(['RESOLVED', 'CLOSED']),
      byStatus,
      byCategory: groupCount(byCategoryRaw),
      byPriority: groupCount(byPriorityRaw),
      avgAcknowledgeSeconds: num(timings?.ack),
      avgArrivalSeconds: num(timings?.arrival),
      avgResolutionSeconds: num(timings?.resolution),
      hotspots: hotspotRaw.map((r: any) => ({
        locationId: r.id,
        name: r.name,
        count: Number(r.count),
        latitude: num(r.lat),
        longitude: num(r.lng),
        categories: groupCount(placeRaw.filter((p: { id: string }) => p.id === r.id)),
      })),
      officers: officerRaw.map((r: any) => ({
        officerId: r.id,
        name: r.name,
        assigned: Number(r.assigned),
        completed: Number(r.completed),
        rejected: Number(r.rejected),
        avgResolutionSeconds: num(r.avgres),
      })),
      trend,
    };
    await this.cache.set(key, result, 60);
    return result;
  }

  /** Every report ever filed, grouped by status. No date range. */
  async totals(): Promise<CountItem[]> {
    const rows = await this.emergencies
      .createQueryBuilder('e')
      .select('e.status', 'key')
      .addSelect('COUNT(*)', 'count')
      .groupBy('e.status')
      .getRawMany<{ key: string; count: string }>();
    return rows.map((r) => ({ label: r.key, count: Number(r.count) }));
  }

  async exportCsv(input?: DateRangeInput): Promise<string> {
    const { from, to } = this.range(input);
    const rows = await this.emergencies.find({
      where: {},
      relations: { category: true, location: true },
      order: { createdAt: 'DESC' },
    });
    const inRange = rows.filter((e) => e.createdAt >= from && e.createdAt <= to);
    return toCsv(
      ['Reference', 'Reported at', 'Category', 'Title', 'Severity', 'Priority', 'Status', 'Location', 'Acknowledged at', 'Arrived at', 'Resolved at', 'Closed at'],
      inRange.map((e) => [
        e.reference,
        e.createdAt,
        e.category?.name,
        e.title,
        e.severity,
        e.priority,
        e.status,
        e.location?.name ?? e.locationDescription,
        e.acknowledgedAt,
        e.arrivedAt,
        e.resolvedAt,
        e.closedAt,
      ]),
    );
  }
}

@Resolver()
export class AnalyticsResolver {
  constructor(
    private readonly analytics: AnalyticsService,
    private readonly audit: AuditService,
  ) {}

  @Roles(...MANAGER_ROLES)
  @Query(() => AnalyticsSummary)
  analyticsSummary(@Args('range', { nullable: true }) range?: DateRangeInput) {
    return this.analytics.summary(range);
  }

  @Roles(...MANAGER_ROLES)
  @Query(() => [CountItem], { description: 'All-time incident counts by status' })
  incidentTotals() {
    return this.analytics.totals();
  }

  @RateLimit('export', LIMITS.exportsPerHour, 3600)
  @Roles(...MANAGER_ROLES)
  @Query(() => String, { description: 'CSV export of incidents in the range' })
  async exportEmergenciesCsv(@CurrentUser() user: AuthUser, @Args('range', { nullable: true }) range?: DateRangeInput) {
    const csv = await this.analytics.exportCsv(range);
    await this.audit.log({ actor: user, action: 'report.exported', entity: 'Emergency' });
    return csv;
  }
}

@Module({
  imports: [TypeOrmModule.forFeature([Emergency, EmergencyAssignment]), AuditModule],
  providers: [AnalyticsService, AnalyticsResolver],
})
export class AnalyticsModule {}
