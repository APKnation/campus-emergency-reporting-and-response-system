import { Args, Context, Mutation, Resolver } from '@nestjs/graphql';
import { Throttle } from '@nestjs/throttler';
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

const STRICT = { default: { limit: 10, ttl: 60_000 } };
/** Sign-in: at most 5 requests per minute from one address. */
const LOGIN_LIMIT = { default: { limit: 5, ttl: 60_000 } };

@Resolver()
export class AuthResolver {
  constructor(
    private readonly auth: AuthService,
    private readonly geo: GeoService,
  ) {}

  @Public()
  @Throttle(STRICT)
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
  @Throttle(STRICT)
  @Mutation(() => Boolean)
  async requestPasswordReset(@Args('input') input: ForgotPasswordInput) {
    await this.auth.requestPasswordReset(input.email);
    return true;
  }

  @Public()
  @Throttle(STRICT)
  @Mutation(() => Boolean)
  async resetPassword(@Args('input') input: ResetPasswordInput) {
    await this.auth.resetPassword(input.token, input.newPassword);
    return true;
  }
}
