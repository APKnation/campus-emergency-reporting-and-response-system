import {
  CallHandler,
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  Logger,
  NestInterceptor,
  SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Redis } from 'ioredis';
import { Observable, finalize } from 'rxjs';
import { AuditService } from '../audit/audit.js';
import { GeoService, requestIp } from '../geo/geo.js';
import { REDIS } from '../redis/redis.module.js';
import { getRequest } from './auth.decorators.js';
import { LIMITS } from './limits.js';

export interface RateRule {
  /** Short rule name, used in the key and the audit trail. */
  name: string;
  limit: number;
  windowSeconds: number;
}

const RATE_RULES = 'rateRules';

/** Per-account (or per-IP when anonymous) limit on one operation. Stackable. */
export const RateLimit = (name: string, limit: number, windowSeconds: number) =>
  SetMetadata(RATE_RULES, [{ name, limit, windowSeconds } satisfies RateRule]);

export class TooManyRequests extends HttpException {
  constructor(message: string, retryAfterSeconds: number) {
    super({ statusCode: 429, message, retryAfter: retryAfterSeconds }, HttpStatus.TOO_MANY_REQUESTS);
  }
}

/**
 * Fixed-window counters. Redis is shared across instances; if Redis is down the
 * counters fall back to this process's memory, so protection never switches off.
 */
@Injectable()
export class RateLimitService {
  private readonly logger = new Logger(RateLimitService.name);
  private readonly memory = new Map<string, { count: number; resetAt: number }>();

  constructor(@Inject(REDIS) private readonly redis: Redis) {
    setInterval(() => this.sweep(), 60_000).unref();
  }

  /** Adds one hit and returns the new count and seconds until the window resets. */
  async increment(key: string, windowSeconds: number): Promise<{ count: number; retryAfter: number }> {
    try {
      const k = `rl:${key}`;
      const count = await this.redis.incr(k);
      if (count === 1) await this.redis.expire(k, windowSeconds);
      const ttl = await this.redis.ttl(k);
      if (ttl < 0) await this.redis.expire(k, windowSeconds);
      return { count, retryAfter: ttl > 0 ? ttl : windowSeconds };
    } catch {
      return this.memoryIncrement(key, windowSeconds);
    }
  }

  async current(key: string): Promise<number> {
    try {
      return Number((await this.redis.get(`rl:${key}`)) ?? 0);
    } catch {
      const e = this.memory.get(key);
      return e && e.resetAt > Date.now() ? e.count : 0;
    }
  }

  async reset(key: string): Promise<void> {
    this.memory.delete(key);
    try {
      await this.redis.del(`rl:${key}`);
    } catch {
      /* memory already cleared */
    }
  }

  /** Counts one hit and throws 429 when the limit is exceeded. */
  async consume(key: string, rule: Omit<RateRule, 'name'>, message = 'Too many requests. Please slow down.'): Promise<void> {
    const { count, retryAfter } = await this.increment(key, rule.windowSeconds);
    if (count > rule.limit) throw new TooManyRequests(`${message} Try again in ${retryAfter}s.`, retryAfter);
  }

  private memoryIncrement(key: string, windowSeconds: number) {
    const now = Date.now();
    let e = this.memory.get(key);
    if (!e || e.resetAt <= now) e = { count: 0, resetAt: now + windowSeconds * 1000 };
    e.count += 1;
    this.memory.set(key, e);
    return { count: e.count, retryAfter: Math.max(1, Math.ceil((e.resetAt - now) / 1000)) };
  }

  private sweep(): void {
    const now = Date.now();
    for (const [k, v] of this.memory) if (v.resetAt <= now) this.memory.delete(k);
  }
}

/**
 * Runs after authentication: a general per-account ceiling plus any @RateLimit rules.
 * The first request over a limit in a window is written to the audit log.
 */
@Injectable()
export class AccountRateGuard implements CanActivate {
  private readonly logger = new Logger('Security');

  constructor(
    private readonly reflector: Reflector,
    private readonly limiter: RateLimitService,
    private readonly audit: AuditService,
    private readonly geo: GeoService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = getRequest(context);
    if (!req) return true;
    const subject = req.user?.id ? `u:${req.user.id}` : `ip:${requestIp(req)}`;
    const rules: RateRule[] = [
      { name: 'account', limit: LIMITS.accountPerMinute, windowSeconds: 60 },
      ...(this.reflector.getAllAndMerge<RateRule[]>(RATE_RULES, [context.getHandler(), context.getClass()]) ?? []),
    ];
    for (const rule of rules) {
      const { count, retryAfter } = await this.limiter.increment(`${rule.name}:${subject}`, rule.windowSeconds);
      if (count <= rule.limit) continue;
      if (count === rule.limit + 1) {
        this.logger.warn(`rate limit "${rule.name}" exceeded by ${subject}`);
        void this.audit.log({
          actor: req.user ?? null,
          action: 'security.rate_limited',
          entity: 'Security',
          details: { rule: rule.name, limit: rule.limit, windowSeconds: rule.windowSeconds },
          client: this.geo.fromRequest(req),
        });
      }
      throw new TooManyRequests(`Too many requests (${rule.name}). Try again in ${retryAfter}s.`, retryAfter);
    }
    return true;
  }
}

/** Caps simultaneous in-flight requests per account (or IP). Counted per server process. */
@Injectable()
export class ConcurrencyInterceptor implements NestInterceptor {
  private readonly inflight = new Map<string, number>();

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const req = getRequest(context);
    if (!req || context.getType<string>() === 'ws') return next.handle();
    const key = req.user?.id ? `u:${req.user.id}` : `ip:${requestIp(req)}`;
    const n = this.inflight.get(key) ?? 0;
    if (n >= LIMITS.concurrentPerUser) throw new TooManyRequests('Too many requests are already running. Wait for them to finish.', 2);
    this.inflight.set(key, n + 1);
    return next.handle().pipe(
      finalize(() => {
        const left = (this.inflight.get(key) ?? 1) - 1;
        if (left <= 0) this.inflight.delete(key);
        else this.inflight.set(key, left);
      }),
    );
  }
}
