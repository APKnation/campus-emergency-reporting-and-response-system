import { Args, Context, ID, Mutation, Resolver } from '@nestjs/graphql';
import { Throttle } from '@nestjs/throttler';
import { LIMITS } from '../common/limits.js';
import { IsEmail } from 'class-validator';
import { Field, InputType } from '@nestjs/graphql';
import { CurrentUser, Public, type AuthUser } from '../common/auth.decorators.js';
import { AuthPayload, GoogleSignInInput, LoginInput, RefreshInput, RegisterInput, ResetPasswordInput } from './auth.dto.js';
import { SessionsService, UserSession } from './sessions.js';
import { Query } from '@nestjs/graphql';
import { GeoService } from '../geo/geo.js';
import { AuthService } from './auth.service.js';
import { GoogleVerifier } from './google.js';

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
    private readonly sessions: SessionsService,
    private readonly google: GoogleVerifier,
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

  /** The web app asks for this to draw the Google button; null hides it. */
  @Public()
  @Query(() => String, { nullable: true })
  googleClientId() {
    return this.google.clientId;
  }

  @Public()
  @Throttle(LOGIN_LIMIT)
  @Mutation(() => AuthPayload)
  googleSignIn(@Args('input') input: GoogleSignInInput, @Context('req') req: unknown) {
    return this.auth.googleSignIn(input.idToken, deviceOf(req), this.geo.fromRequest(req));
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

  /** Public: the refresh token itself is the credential. Single use, rotated on every call. */
  @Public()
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Mutation(() => AuthPayload)
  refreshSession(@Args('input') input: RefreshInput, @Context('req') req: unknown) {
    return this.auth.refresh(input.refreshToken, this.geo.fromRequest(req));
  }

  /** Signs out. Pass the refresh token to end a session even after the access token has expired. */
  @Public()
  @Mutation(() => Boolean)
  async logout(
    @Context('req') req: { user?: AuthUser },
    @Args('refreshToken', { type: () => String, nullable: true }) refreshToken?: string,
  ) {
    await this.auth.logout(req?.user ?? null, refreshToken || undefined);
    return true;
  }

  /** Sent by the browser while the user is active, to keep the session from going idle. */
  @Mutation(() => Boolean)
  touchSession(@CurrentUser() user: AuthUser) {
    return this.sessions.touch(user.sessionId!, user.role);
  }

  @Mutation(() => Boolean)
  async logoutAllDevices(@CurrentUser() user: AuthUser) {
    await this.auth.logoutAll(user);
    return true;
  }

  @Query(() => [UserSession])
  async mySessions(@CurrentUser() user: AuthUser) {
    const rows = await this.sessions.list(user.id);
    return rows.map((s) => Object.assign(s, { current: s.id === user.sessionId }));
  }

  @Mutation(() => Boolean)
  revokeSession(@CurrentUser() user: AuthUser, @Args('id', { type: () => ID }) id: string) {
    return this.sessions.revoke(id, user.id);
  }
}
