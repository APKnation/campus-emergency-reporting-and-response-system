import type { INestApplicationContext } from '@nestjs/common';
import { Logger } from '@nestjs/common';
import { IoAdapter } from '@nestjs/platform-socket.io';
import { createAdapter } from '@socket.io/redis-adapter';
import { Redis } from 'ioredis';
import type { ServerOptions } from 'socket.io';

/**
 * Socket.IO adapter that fans events out through Redis pub/sub, so any backend
 * instance can notify a user connected to another instance (NFR4.3 / NFR10.4).
 */
export class RedisIoAdapter extends IoAdapter {
  private readonly log = new Logger(RedisIoAdapter.name);
  private adapterConstructor?: ReturnType<typeof createAdapter>;

  constructor(
    app: INestApplicationContext,
    private readonly redisUrl: string,
    private readonly origins: string[],
  ) {
    super(app);
  }

  /**
   * Enables cross-instance fan-out when Redis is reachable. If it is not, the API still
   * starts and real-time works for clients connected to this instance only.
   */
  async connectToRedis(): Promise<boolean> {
    const options = {
      lazyConnect: true,
      maxRetriesPerRequest: null, // pub/sub commands wait for reconnection instead of throwing
      retryStrategy: (n: number) => Math.min(n * 200, 3000),
    };
    const pub = new Redis(this.redisUrl, options);
    const sub = new Redis(this.redisUrl, options);
    pub.on('error', (e) => this.log.warn(`pub: ${e.message}`));
    sub.on('error', (e) => this.log.warn(`sub: ${e.message}`));
    try {
      await Promise.race([
        Promise.all([pub.connect(), sub.connect()]),
        new Promise((_, reject) => setTimeout(() => reject(new Error('timed out')), 3000)),
      ]);
      this.adapterConstructor = createAdapter(pub, sub);
      this.log.log('Redis adapter enabled');
      return true;
    } catch (err) {
      this.log.warn(`Redis unavailable (${(err as Error).message}); real-time runs on this instance only.`);
      pub.disconnect();
      sub.disconnect();
      return false;
    }
  }

  override createIOServer(port: number, options?: ServerOptions) {
    const server = super.createIOServer(port, {
      ...options,
      cors: { origin: this.origins, credentials: true },
      // Allow clients to resume after short network drops (NFR10.3).
      connectionStateRecovery: { maxDisconnectionDuration: 2 * 60 * 1000 },
    } as ServerOptions);
    if (this.adapterConstructor) server.adapter(this.adapterConstructor);
    return server;
  }
}
