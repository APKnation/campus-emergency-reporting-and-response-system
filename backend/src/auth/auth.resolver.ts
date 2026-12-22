import { Args, Context, Mutation, Resolver } from '@nestjs/graphql';
import { Throttle } from '@nestjs/throttler';
import { LIMITS } from '../common/limits.js';
import { IsEmail } from 'class-validator';
import { Field, InputType } from '@nestjs/graphql';
import { Public } from '../common/auth.decorators.js';
import { AuthPayload, LoginInput, RegisterInput, ResetPasswordInput } from './auth.dto.js';
import { GeoService } from '../geo/geo.js';
import { AuthService } from './auth.service.js';

@InputType()
export class ForgotPasswordInput {
  @Field()
  @IsEmail()
  email: string;
}

/** Device hints sent by the browser; used for usage analytics only. */
const deviceOf = (req: any) => ({
  deviceId: String(req?.headers?.['x-device-id'] ?? ''),
  userAgent: String(req?.headers?.['user-agent'] ?? ''),
});

// Per IP address. Failed sign-ins are additionally locked per email + IP (see AuthService.login).
const LOGIN_LIMIT = { default: { limit: LIMITS.loginPerMinuteIp, ttl: 60_000 } };
const REGISTER_LIMIT = { default: { limit: LIMITS.registerPerMinute, ttl: 60_000 } };
const RESET_REQUEST_LIMIT = { default: { limit: LIMITS.resetRequestsPer5Min, ttl: 300_000 } };
const RESET_TOKEN_LIMIT = { default: { limit: LIMITS.resetAttemptsPer5Min, ttl: 300_000 } };

@Resolver()
export class AuthResolver {
  constructor(
    private readonly auth: AuthService,
    private readonly geo: GeoService,
  ) {}

  @Public()
  @Throttle(REGISTER_LIMIT)
  @Mutation(() => AuthPayload)
  register(@Args('input') input: RegisterInput, @Context('req') req: unknown) {
    return this.auth.register(input, deviceOf(req), this.geo.fromRequest(req));
  }

  @Public()
  @Throttle(LOGIN_LIMIT)
  @Mutation(() => AuthPayload)
  login(@Args('input') input: LoginInput, @Context('req') req: unknown) {
    return this.auth.login(input, deviceOf(req), this.geo.fromRequest(req));
  }

  @Public()
  @Throttle(RESET_REQUEST_LIMIT)
  @Mutation(() => Boolean)
  async requestPasswordReset(@Args('input') input: ForgotPasswordInput) {
    await this.auth.requestPasswordReset(input.email);
    return true;
  }

  @Public()
  @Throttle(RESET_TOKEN_LIMIT)
  @Mutation(() => Boolean)
  async resetPassword(@Args('input') input: ResetPasswordInput) {
    await this.auth.resetPassword(input.token, input.newPassword);
    return true;
  }
}
