import { Controller, Get, Inject, Module, ServiceUnavailableException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { Redis } from 'ioredis';
import { DataSource } from 'typeorm';
import { Public } from '../common/auth.decorators.js';
import { REDIS } from '../redis/redis.module.js';

@Controller('health')
export class HealthController {
  constructor(
    @InjectDataSource() private readonly db: DataSource,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  /** Liveness/readiness probe for load balancers and orchestrators. */
  @Public()
  @Get()
  async check() {
    const [database, cache] = await Promise.all([
      this.db.query('SELECT 1').then(() => 'up', () => 'down'),
      this.redis.ping().then(() => 'up', () => 'down'),
    ]);
    // Redis is an accelerator, so only the database makes the service unready.
    if (database !== 'up') throw new ServiceUnavailableException({ status: 'error', database, cache });
    return { status: cache === 'up' ? 'ok' : 'degraded', database, cache };
  }
}

@Module({ controllers: [HealthController] })
export class HealthModule {}
