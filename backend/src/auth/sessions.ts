import { Inject, Injectable, Logger, Module } from '@nestjs/common';
import { Field, ID, ObjectType } from '@nestjs/graphql';
import { InjectRepository, TypeOrmModule } from '@nestjs/typeorm';
import { timingSafeEqual } from 'node:crypto';
import { Column, CreateDateColumn, Entity, Index, IsNull, MoreThan, PrimaryGeneratedColumn, Repository } from 'typeorm';
import { randomToken, sha256 } from '../common/password.js';
import type { ClientContext } from '../geo/geo.js';
import { CacheService } from '../redis/redis.module.js';

const num = (name: string, fallback: number) => {
  const n = Number.parseInt(process.env[name] ?? '', 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
};
export const SESSION_LIMITS = {
  refreshDays: num('REFRESH_TTL_DAYS', 7),
  absoluteDays: num('SESSION_MAX_DAYS', 30),
  maxPerUser: num('MAX_SESSIONS', 5),
  /** A refresh token reused inside this window is a double-submit (two tabs), not theft. */
  graceSeconds: 10,
};
const DAY = 86_400_000;

/** One signed-in device. The refresh token itself is never stored, only its hash. */
@ObjectType()
@Entity('user_sessions')
export class UserSession {
  @Field(() => ID)
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index()
  @Column({ type: 'uuid' })
  userId: string;

  @Column({ type: 'varchar', length: 64, select: false })
  tokenHash: string;

  @Column({ type: 'varchar', length: 64, nullable: true, select: false })
  previousHash: string | null;

  @Column({ type: 'timestamptz', nullable: true, select: false })
  rotatedAt: Date | null;

  @Field(() => String, { nullable: true })
  @Column({ type: 'varchar', length: 300, nullable: true })
  userAgent: string | null;

  @Field(() => String, { nullable: true })
  @Column({ type: 'varchar', length: 64, nullable: true })
  ip: string | null;

  @Field(() => String, { nullable: true })
  @Column({ type: 'varchar', length: 200, nullable: true })
  location: string | null;

  @Field()
  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @Field()
  @Column({ type: 'timestamptz', default: () => 'now()' })
  lastUsedAt: Date;

  @Column({ type: 'timestamptz' })
  expiresAt: Date;

  @Column({ type: 'timestamptz', nullable: true })
  revokedAt: Date | null;

  /** Set per request by the resolver. */
  @Field()
  current: boolean;
}

@Injectable()
export class SessionsService {
  private readonly logger = new Logger(SessionsService.name);

  constructor(
    @InjectRepository(UserSession) private readonly repo: Repository<UserSession>,
    @Inject(CacheService) private readonly cache: CacheService,
  ) {}

  /** Starts a session, retiring the oldest ones beyond the per-account limit. */
  async start(userId: string, client: ClientContext | null): Promise<{ session: UserSession; refreshToken: string }> {
    const secret = randomToken();
    const session = await this.repo.save(
      this.repo.create({
        userId,
        tokenHash: sha256(secret),
        userAgent: client?.userAgent?.slice(0, 300) ?? null,
        ip: client?.ip ?? null,
        location: client?.location ?? null,
        expiresAt: new Date(Date.now() + SESSION_LIMITS.refreshDays * DAY),
        lastUsedAt: new Date(),
      }),
    );
    const active = await this.repo.find({
      where: { userId, revokedAt: IsNull(), expiresAt: MoreThan(new Date()) },
      order: { lastUsedAt: 'DESC' },
    });
    for (const old of active.slice(SESSION_LIMITS.maxPerUser)) await this.revoke(old.id);
    return { session, refreshToken: `${session.id}.${secret}` };
  }

  /** Swaps a valid refresh token for a new one. Reuse of an old token revokes the whole session. */
  async rotate(refreshToken: string, client: ClientContext | null): Promise<{ session: UserSession; refreshToken: string } | null> {
    const [id, secret] = refreshToken.split('.');
    if (!id || !secret || !/^[0-9a-f-]{36}$/i.test(id)) return null;
    const session = await this.repo
      .createQueryBuilder('s')
      .addSelect(['s.tokenHash', 's.previousHash', 's.rotatedAt'])
      .where('s.id = :id', { id })
      .getOne();
    if (!session || session.revokedAt || session.expiresAt.getTime() < Date.now()) return null;
    if (session.createdAt.getTime() + SESSION_LIMITS.absoluteDays * DAY < Date.now()) {
      await this.revoke(session.id);
      return null;
    }
    const hash = sha256(secret);
    if (!safeEqual(hash, session.tokenHash)) {
      if (session.previousHash && safeEqual(hash, session.previousHash)) {
        const recent = session.rotatedAt && Date.now() - session.rotatedAt.getTime() < SESSION_LIMITS.graceSeconds * 1000;
        if (!recent) {
          this.logger.warn(`refresh token reuse detected for session ${session.id}; session revoked`);
          await this.revoke(session.id);
        }
      }
      return null;
    }
    const next = randomToken();
    await this.repo.update(session.id, {
      tokenHash: sha256(next),
      previousHash: session.tokenHash,
      rotatedAt: new Date(),
      lastUsedAt: new Date(),
      expiresAt: new Date(Date.now() + SESSION_LIMITS.refreshDays * DAY),
      ip: client?.ip ?? session.ip,
      userAgent: client?.userAgent?.slice(0, 300) ?? session.userAgent,
    });
    return { session, refreshToken: `${session.id}.${next}` };
  }

  /** Checked on every request, so a revoked session stops working immediately. */
  async isActive(sessionId: string): Promise<boolean> {
    const key = `sess:${sessionId}`;
    if (await this.cache.get<number>(key)) return true;
    const ok = await this.repo.exists({ where: { id: sessionId, revokedAt: IsNull(), expiresAt: MoreThan(new Date()) } });
    if (ok) await this.cache.set(key, 1, 60);
    return ok;
  }

  async revoke(sessionId: string, userId?: string): Promise<boolean> {
    const res = await this.repo.update(
      { id: sessionId, revokedAt: IsNull(), ...(userId ? { userId } : {}) },
      { revokedAt: new Date() },
    );
    await this.cache.del(`sess:${sessionId}`);
    return (res.affected ?? 0) > 0;
  }

  /** Signs a refresh token's session out, whatever the state of the access token. */
  async revokeByRefreshToken(refreshToken: string): Promise<void> {
    const id = refreshToken.split('.')[0];
    if (id && /^[0-9a-f-]{36}$/i.test(id)) await this.revoke(id);
  }

  async revokeAll(userId: string, exceptSessionId?: string): Promise<number> {
    const rows = await this.repo.find({ where: { userId, revokedAt: IsNull() }, select: { id: true } });
    let n = 0;
    for (const r of rows) {
      if (r.id === exceptSessionId) continue;
      if (await this.revoke(r.id)) n++;
    }
    return n;
  }

  list(userId: string): Promise<UserSession[]> {
    return this.repo.find({
      where: { userId, revokedAt: IsNull(), expiresAt: MoreThan(new Date()) },
      order: { lastUsedAt: 'DESC' },
    });
  }
}

function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

@Module({
  imports: [TypeOrmModule.forFeature([UserSession])],
  providers: [SessionsService],
  exports: [SessionsService],
})
export class SessionsModule {}

