import { Injectable, Logger, Module } from '@nestjs/common';
import { Field, ID, Int, ObjectType, Query, Resolver } from '@nestjs/graphql';
import { InjectRepository, TypeOrmModule } from '@nestjs/typeorm';
import { createHash } from 'node:crypto';
import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, Repository } from 'typeorm';
import { Role } from '../common/enums.js';
import { Roles } from '../common/auth.decorators.js';
import { Emergency } from '../emergencies/emergency.entities.js';
import { User } from '../users/user.entity.js';

/** One browser or phone that a user signed in from. */
@Entity('user_devices')
@Index(['userId', 'deviceId'], { unique: true })
export class UserDevice {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index()
  @Column({ type: 'uuid' })
  userId: string;

  @Index()
  @Column({ type: 'varchar', length: 64 })
  deviceId: string;

  @Column({ type: 'varchar', length: 10 })
  deviceType: string;

  @Column({ type: 'varchar', length: 30 })
  os: string;

  @Column({ type: 'varchar', length: 30 })
  browser: string;

  @Column({ type: 'varchar', length: 300, nullable: true })
  userAgent: string | null;

  @Column({ type: 'int', default: 1 })
  loginCount: number;

  @CreateDateColumn({ type: 'timestamptz' })
  firstSeenAt: Date;

  @Column({ type: 'timestamptz', default: () => 'now()' })
  lastSeenAt: Date;
}

export interface DeviceInfo {
  deviceId?: string;
  userAgent?: string;
}

export function parseUserAgent(ua: string): { deviceType: string; os: string; browser: string } {
  const deviceType = /ipad|tablet/i.test(ua) ? 'TABLET' : /mobi|android|iphone/i.test(ua) ? 'MOBILE' : 'DESKTOP';
  const os = /windows/i.test(ua) ? 'Windows' : /android/i.test(ua) ? 'Android' : /iphone|ipad|ipod/i.test(ua) ? 'iOS'
    : /mac os x|macintosh/i.test(ua) ? 'macOS' : /cros/i.test(ua) ? 'ChromeOS' : /linux/i.test(ua) ? 'Linux' : 'Other';
  const browser = /edg\//i.test(ua) ? 'Edge' : /opr\/|opera/i.test(ua) ? 'Opera' : /samsungbrowser/i.test(ua) ? 'Samsung Internet'
    : /firefox|fxios/i.test(ua) ? 'Firefox' : /chrome|crios/i.test(ua) ? 'Chrome' : /safari/i.test(ua) ? 'Safari' : 'Other';
  return { deviceType, os, browser };
}

@ObjectType()
export class StatCount {
  @Field() label: string;
  @Field(() => Int) count: number;
}

@ObjectType()
export class DayStat {
  @Field() date: string;
  @Field(() => Int) accounts: number;
  @Field(() => Int) reports: number;
  @Field(() => Int) newDevices: number;
}

@ObjectType()
export class RecentDevice {
  @Field(() => ID) id: string;
  @Field() userName: string;
  @Field() userEmail: string;
  @Field() deviceType: string;
  @Field() os: string;
  @Field() browser: string;
  @Field(() => Int) loginCount: number;
  @Field() isNew: boolean;
  @Field() isShared: boolean;
  @Field(() => Date) firstSeenAt: Date;
  @Field(() => Date) lastSeenAt: Date;
}

@ObjectType()
export class PlatformStats {
  @Field(() => Int) totalUsers: number;
  @Field(() => Int) activeUsers: number;
  @Field(() => Int) inactiveUsers: number;
  @Field(() => Int) newUsers7d: number;
  @Field(() => Int) newUsers30d: number;
  @Field(() => Int) signedInLast7d: number;
  @Field(() => [StatCount]) usersByRole: StatCount[];

  @Field(() => Int) totalReports: number;
  @Field(() => Int) reports7d: number;
  @Field(() => Int) reports30d: number;
  @Field(() => [StatCount]) reportsByStatus: StatCount[];

  @Field(() => Int) totalDevices: number;
  @Field(() => Int) newDevices7d: number;
  @Field(() => Int) newDevices30d: number;
  @Field(() => Int) returningDevices: number;
  @Field(() => Int) sharedDevices: number;
  @Field(() => Int) usersWithManyDevices: number;
  @Field(() => [StatCount]) devicesByType: StatCount[];
  @Field(() => [StatCount]) devicesByOs: StatCount[];
  @Field(() => [StatCount]) devicesByBrowser: StatCount[];
  @Field(() => [RecentDevice]) recentDevices: RecentDevice[];
  @Field(() => [DayStat]) daily: DayStat[];
}

const DAY = 864e5;
const num = (rows: { c: string | number }[]) => Number(rows[0]?.c ?? 0);

@Injectable()
export class DevicesService {
  private readonly logger = new Logger(DevicesService.name);

  constructor(
    @InjectRepository(UserDevice) private readonly devices: Repository<UserDevice>,
    @InjectRepository(User) private readonly users: Repository<User>,
    @InjectRepository(Emergency) private readonly emergencies: Repository<Emergency>,
  ) {}

  /** Never throws: a failure here must not block signing in. */
  async record(userId: string, info: DeviceInfo): Promise<void> {
    try {
      const ua = (info.userAgent ?? '').slice(0, 300);
      const valid = info.deviceId && /^[A-Za-z0-9-]{8,64}$/.test(info.deviceId);
      const deviceId = valid ? info.deviceId! : `ua-${createHash('sha256').update(ua || 'unknown').digest('hex').slice(0, 24)}`;
      const parsed = parseUserAgent(ua);
      await this.devices.query(
        `INSERT INTO user_devices ("userId","deviceId","deviceType","os","browser","userAgent","loginCount","firstSeenAt","lastSeenAt")
         VALUES ($1,$2,$3,$4,$5,$6,1,now(),now())
         ON CONFLICT ("userId","deviceId")
         DO UPDATE SET "loginCount" = user_devices."loginCount" + 1, "lastSeenAt" = now(), "userAgent" = EXCLUDED."userAgent",
                       "deviceType" = EXCLUDED."deviceType", "os" = EXCLUDED."os", "browser" = EXCLUDED."browser"`,
        [userId, deviceId, parsed.deviceType, parsed.os, parsed.browser, ua || null],
      );
    } catch (err) {
      this.logger.warn(`Could not record device: ${(err as Error).message}`);
    }
  }

  async stats(): Promise<PlatformStats> {
    const now = Date.now();
    const d7 = new Date(now - 7 * DAY);
    const d30 = new Date(now - 30 * DAY);
    const q = <T = any>(sql: string, params: unknown[] = []) => this.devices.query(sql, params) as Promise<T[]>;
    const groups = async (sql: string): Promise<StatCount[]> =>
      (await q<{ k: string; c: string }>(sql)).map((r) => ({ label: r.k ?? 'Unknown', count: Number(r.c) }));
    const emTable = this.emergencies.metadata.tableName;

    const [
      totalUsers, activeUsers, newUsers7d, newUsers30d, signedIn7d, byRole,
      totalReports, reports7d, reports30d, byStatus,
      totalDevices, newDev7, newDev30, returning, shared, manyDevices, byType, byOs, byBrowser, recent, dayUsers, dayReports, dayDevices,
    ] = await Promise.all([
      q(`SELECT COUNT(*)::int c FROM users`),
      q(`SELECT COUNT(*)::int c FROM users WHERE "isActive" = true`),
      q(`SELECT COUNT(*)::int c FROM users WHERE "createdAt" >= $1`, [d7]),
      q(`SELECT COUNT(*)::int c FROM users WHERE "createdAt" >= $1`, [d30]),
      q(`SELECT COUNT(*)::int c FROM users WHERE "lastLoginAt" >= $1`, [d7]),
      groups(`SELECT role::text k, COUNT(*)::int c FROM users GROUP BY role ORDER BY c DESC`),
      q(`SELECT COUNT(*)::int c FROM ${emTable}`),
      q(`SELECT COUNT(*)::int c FROM ${emTable} WHERE "createdAt" >= $1`, [d7]),
      q(`SELECT COUNT(*)::int c FROM ${emTable} WHERE "createdAt" >= $1`, [d30]),
      groups(`SELECT status::text k, COUNT(*)::int c FROM ${emTable} GROUP BY status ORDER BY c DESC`),
      q(`SELECT COUNT(DISTINCT "deviceId")::int c FROM user_devices`),
      q(`SELECT COUNT(*)::int c FROM (SELECT "deviceId" FROM user_devices GROUP BY "deviceId" HAVING MIN("firstSeenAt") >= $1) t`, [d7]),
      q(`SELECT COUNT(*)::int c FROM (SELECT "deviceId" FROM user_devices GROUP BY "deviceId" HAVING MIN("firstSeenAt") >= $1) t`, [d30]),
      q(`SELECT COUNT(*)::int c FROM (SELECT "deviceId" FROM user_devices GROUP BY "deviceId" HAVING SUM("loginCount") > 1) t`),
      q(`SELECT COUNT(*)::int c FROM (SELECT "deviceId" FROM user_devices GROUP BY "deviceId" HAVING COUNT(DISTINCT "userId") > 1) t`),
      q(`SELECT COUNT(*)::int c FROM (SELECT "userId" FROM user_devices GROUP BY "userId" HAVING COUNT(*) > 1) t`),
      groups(`SELECT "deviceType" k, COUNT(DISTINCT "deviceId")::int c FROM user_devices GROUP BY 1 ORDER BY c DESC`),
      groups(`SELECT os k, COUNT(DISTINCT "deviceId")::int c FROM user_devices GROUP BY 1 ORDER BY c DESC`),
      groups(`SELECT browser k, COUNT(DISTINCT "deviceId")::int c FROM user_devices GROUP BY 1 ORDER BY c DESC`),
      q(`SELECT d.id, u."fullName" "userName", u.email "userEmail", d."deviceType", d.os, d.browser, d."loginCount", d."firstSeenAt", d."lastSeenAt",
                (SELECT COUNT(DISTINCT x."userId") FROM user_devices x WHERE x."deviceId" = d."deviceId") > 1 "isShared"
         FROM user_devices d JOIN users u ON u.id = d."userId" ORDER BY d."lastSeenAt" DESC LIMIT 12`),
      q(`SELECT to_char("createdAt" AT TIME ZONE 'Africa/Nairobi','YYYY-MM-DD') k, COUNT(*)::int c FROM users WHERE "createdAt" >= $1 GROUP BY 1`, [d30]),
      q(`SELECT to_char("createdAt" AT TIME ZONE 'Africa/Nairobi','YYYY-MM-DD') k, COUNT(*)::int c FROM ${emTable} WHERE "createdAt" >= $1 GROUP BY 1`, [d30]),
      q(`SELECT to_char(f AT TIME ZONE 'Africa/Nairobi','YYYY-MM-DD') k, COUNT(*)::int c FROM (SELECT MIN("firstSeenAt") f FROM user_devices GROUP BY "deviceId") t WHERE f >= $1 GROUP BY 1`, [d30]),
    ]);

    const index = (rows: { k: string; c: number }[]) => new Map(rows.map((r) => [r.k, Number(r.c)]));
    const u = index(dayUsers), r = index(dayReports), v = index(dayDevices);
    const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Nairobi' });
    const daily: DayStat[] = [];
    for (let i = 29; i >= 0; i--) {
      const date = fmt.format(new Date(now - i * DAY));
      daily.push({ date, accounts: u.get(date) ?? 0, reports: r.get(date) ?? 0, newDevices: v.get(date) ?? 0 });
    }

    const total = num(totalUsers);
    return {
      totalUsers: total,
      activeUsers: num(activeUsers),
      inactiveUsers: total - num(activeUsers),
      newUsers7d: num(newUsers7d),
      newUsers30d: num(newUsers30d),
      signedInLast7d: num(signedIn7d),
      usersByRole: byRole,
      totalReports: num(totalReports),
      reports7d: num(reports7d),
      reports30d: num(reports30d),
      reportsByStatus: byStatus,
      totalDevices: num(totalDevices),
      newDevices7d: num(newDev7),
      newDevices30d: num(newDev30),
      returningDevices: num(returning),
      sharedDevices: num(shared),
      usersWithManyDevices: num(manyDevices),
      devicesByType: byType,
      devicesByOs: byOs,
      devicesByBrowser: byBrowser,
      recentDevices: recent.map((d: any) => ({ ...d, loginCount: Number(d.loginCount), isNew: Number(d.loginCount) === 1 })),
      daily,
    };
  }
}

@Resolver()
export class DevicesResolver {
  constructor(private readonly service: DevicesService) {}

  @Roles(Role.ADMIN)
  @Query(() => PlatformStats, { description: 'Accounts, reports and devices across the whole system' })
  platformStats() {
    return this.service.stats();
  }
}

@Module({
  imports: [TypeOrmModule.forFeature([UserDevice, User, Emergency])],
  providers: [DevicesService, DevicesResolver],
  exports: [DevicesService],
})
export class DevicesModule {}
