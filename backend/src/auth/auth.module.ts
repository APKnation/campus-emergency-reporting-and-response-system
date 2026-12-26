import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { ThrottlerModule } from '@nestjs/throttler';
import { AuditModule } from '../audit/audit.js';
import { DevicesModule } from '../devices/devices.js';
import { UsersModule } from '../users/users.module.js';
import { AuthResolver } from './auth.resolver.js';
import { GeoModule } from '../geo/geo.js';
import { AuthService } from './auth.service.js';
import { GoogleVerifier } from './google.js';
import { LIMITS } from '../common/limits.js';
import { AccountRateGuard, ConcurrencyInterceptor, RateLimitService } from '../common/rate-limit.js';
import { SessionsModule } from './sessions.js';
import { GqlThrottlerGuard, JwtAuthGuard, RolesGuard } from './guards.js';

@Module({
  imports: [
    UsersModule,
    AuditModule,
    DevicesModule,
    GeoModule,
    SessionsModule,
    ThrottlerModule.forRoot({ throttlers: [{ ttl: 60_000, limit: LIMITS.ipPerMinute }] }),
    JwtModule.registerAsync({
      global: true,
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: config.getOrThrow<string>('jwt.secret'),
        signOptions: { expiresIn: config.getOrThrow<string>('jwt.expiresIn') as any },
      }),
    }),
  ],
  providers: [
    AuthService,
    AuthResolver,
    GoogleVerifier,
    // Order matters: rate limit, then authenticate, then authorise by role.
    { provide: APP_GUARD, useClass: GqlThrottlerGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
    { provide: APP_GUARD, useClass: AccountRateGuard },
    { provide: APP_INTERCEPTOR, useClass: ConcurrencyInterceptor },
    RateLimitService,
  ],
  exports: [AuthService, RateLimitService],
})
export class AuthModule {}
