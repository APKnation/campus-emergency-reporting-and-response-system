import { ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import helmet from 'helmet';
import { LIMITS } from './common/limits.js';
import { AppModule, ObserveInstrument } from './app.module.js';
import { RedisIoAdapter } from './realtime/redis-io.adapter.js';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    instrument: ObserveInstrument,
  });
  const config = app.get(ConfigService);
  // Reject oversized JSON bodies early (files go through the multipart upload route instead).
  app.useBodyParser('json', { limit: LIMITS.bodyLimit });
  app.useBodyParser('urlencoded', { extended: true, limit: LIMITS.bodyLimit });
  const production = config.getOrThrow<boolean>('production');
  const origins = config.getOrThrow<string[]>('corsOrigins');

  // Behind a reverse proxy, set TRUST_PROXY=1 so rate limiting sees real client IPs.
  if (process.env.TRUST_PROXY) app.set('trust proxy', Number(process.env.TRUST_PROXY) || process.env.TRUST_PROXY);

  // The API serves JSON only; the Apollo landing page needs a relaxed CSP in development.
  app.use(helmet({ contentSecurityPolicy: production ? undefined : false, crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  app.enableCors({ origin: origins, credentials: true });
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
  app.enableShutdownHooks();

  const ioAdapter = new RedisIoAdapter(app, config.getOrThrow<string>('redis.url'), origins);
  await ioAdapter.connectToRedis();
  app.useWebSocketAdapter(ioAdapter);

  const server = await app.listen(config.getOrThrow<number>('port'));
  // Drop slow or stalled clients instead of holding sockets open.
  server.requestTimeout = LIMITS.requestTimeoutMs;
  server.headersTimeout = Math.min(LIMITS.requestTimeoutMs, 15_000);
}
await bootstrap();
