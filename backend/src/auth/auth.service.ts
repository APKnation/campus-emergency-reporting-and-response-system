import { BadRequestException, ForbiddenException, Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { AuditService } from '../audit/audit.js';
import { LIMITS } from '../common/limits.js';
import { RateLimitService, TooManyRequests } from '../common/rate-limit.js';
import { Role, SELF_REGISTRATION_ROLES } from '../common/enums.js';
import { hashPassword, randomToken, sha256, verifyPassword } from '../common/password.js';
import type { ClientContext } from '../geo/geo.js';
import { DevicesService, type DeviceInfo } from '../devices/devices.js';
import { MailService } from '../mail/mail.js';
import { SessionsService } from './sessions.js';
import { GoogleVerifier, type GoogleIdentity } from './google.js';
import { UsersService } from '../users/users.service.js';
import { INCORRECT_CREDENTIALS, type AuthPayload, type LoginInput, type RegisterInput } from './auth.dto.js';

const RESET_TTL_MS = 60 * 60 * 1000;
// Pre-computed hash used to keep login timing uniform for unknown emails.
const DUMMY_HASH =
  'scrypt$32768$8$1$AAAAAAAAAAAAAAAAAAAAAA==$' + Buffer.alloc(64).toString('base64');

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly users: UsersService,
    private readonly jwt: JwtService,
    private readonly audit: AuditService,
    private readonly config: ConfigService,
    private readonly devices: DevicesService,
    private readonly mail: MailService,
    private readonly limiter: RateLimitService,
    private readonly sessions: SessionsService,
    private readonly google: GoogleVerifier,
  ) {}

  async register(input: RegisterInput, device: DeviceInfo = {}, client: ClientContext | null = null): Promise<AuthPayload> {
    if (!SELF_REGISTRATION_ROLES.includes(input.role)) {
      throw new ForbiddenException('This role can only be granted by an administrator');
    }
    const created = await this.users.create({ ...input, phone: input.phone, identifier: input.identifier });
    // A location the user chose themselves is more exact than the IP-based estimate.
    const gps = typeof input.latitude === 'number' && typeof input.longitude === 'number';
    const origin: ClientContext | null = gps
      ? {
          ip: client?.ip ?? null,
          userAgent: client?.userAgent ?? null,
          latitude: input.latitude!,
          longitude: input.longitude!,
          location: input.locationName?.trim() || client?.location || null,
        }
      : client;
    const user = await this.users.getById(created.id);
    await this.audit.log({ actor: user, action: 'auth.registered', entity: 'User', entityId: user.id, details: { locationSource: gps ? 'user-selected' : 'ip-estimate' }, client: origin });
    await this.devices.record(user.id, device);
    return this.issue(user, origin);
  }

  async login(input: LoginInput, device: DeviceInfo = {}, client: ClientContext | null = null): Promise<AuthPayload> {
    const failKey = `login:fail:${input.email.trim().toLowerCase()}:${client?.ip ?? 'unknown'}`;
    if ((await this.limiter.current(failKey)) >= LIMITS.loginMaxFailures) {
      throw new TooManyRequests(
        `Too many failed sign-in attempts. Try again in ${Math.ceil(LIMITS.loginLockSeconds / 60)} minutes.`,
        LIMITS.loginLockSeconds,
      );
    }
    const record = await this.users.findByEmailWithSecret(input.email);
    const valid = await verifyPassword(input.password, record?.passwordHash ?? DUMMY_HASH);
    if (!record || !valid) {
      await this.limiter.increment(failKey, LIMITS.loginLockSeconds);
      await this.audit.log({
        actor: record ? { id: record.id, email: record.email } : null,
        action: 'auth.login_failed',
        entity: 'User',
        entityId: record?.id ?? null,
        details: { email: input.email.slice(0, 120) },
        client,
      });
      throw new UnauthorizedException(INCORRECT_CREDENTIALS);
    }
    await this.limiter.reset(failKey);
    if (!record.isActive) throw new ForbiddenException('This account has been deactivated');

    await this.users.touchLogin(record.id);
    const user = await this.users.getById(record.id);
    await this.audit.log({ actor: user, action: 'auth.login', entity: 'User', entityId: user.id, client });
    await this.devices.record(user.id, device);
    return this.issue(user, client);
  }

  /** Signs in with a Google account, creating a student account the first time. */
  async googleSignIn(idToken: string, device: DeviceInfo = {}, client: ClientContext | null = null): Promise<AuthPayload> {
    const identity = await this.google.verify(idToken);
    const record = (await this.users.findByGoogleSub(identity.sub)) ?? (await this.linkOrCreate(identity, client));
    if (!record.isActive) throw new ForbiddenException('This account has been deactivated');

    await this.users.touchLogin(record.id);
    const user = await this.users.getById(record.id);
    await this.audit.log({ actor: user, action: 'auth.google_login', entity: 'User', entityId: user.id, client });
    await this.devices.record(user.id, device);
    return this.issue(user, client);
  }

  private async linkOrCreate(identity: GoogleIdentity, client: ClientContext | null) {
    const existing = await this.users.findByEmailWithSecret(identity.email);
    if (!existing) {
      const created = await this.users.create({
        email: identity.email,
        fullName: identity.fullName,
        password: randomToken(), // unknown to everyone; "Forgot password" sets a real one
        role: Role.STUDENT,
      });
      await this.users.setGoogleSub(created.id, identity.sub);
      await this.audit.log({ actor: created, action: 'auth.registered', entity: 'User', entityId: created.id, details: { provider: 'google' }, client });
      return created;
    }
    if (!identity.authoritative) {
      throw new ForbiddenException('An account with this email already exists. Sign in with your password.');
    }
    if (!existing.isActive) return existing;
    // Registration does not verify email, so someone else may have created this account first.
    // Google proves who owns the address: drop the old password and sessions before linking.
    await this.users.setPasswordHash(existing.id, await hashPassword(randomToken()));
    await this.sessions.revokeAll(existing.id);
    await this.users.setGoogleSub(existing.id, identity.sub);
    await this.audit.log({ actor: existing, action: 'auth.google_linked', entity: 'User', entityId: existing.id, client });
    return existing;
  }

  /** Always resolves, so the response never reveals whether an email is registered. */
  async requestPasswordReset(email: string): Promise<void> {
    // Per-address cap so one mailbox cannot be flooded with reset emails.
    const { count } = await this.limiter.increment(`reset:${email.trim().toLowerCase()}`, 300);
    if (count > LIMITS.resetRequestsPer5Min) return;
    const record = await this.users.findByEmailWithSecret(email);
    if (!record?.isActive) return;
    const token = randomToken();
    await this.users.setResetToken(record.id, sha256(token), new Date(Date.now() + RESET_TTL_MS));
    await this.audit.log({ actor: record, action: 'auth.reset_requested', entity: 'User', entityId: record.id });

    const link = `${this.mail.appUrl}/reset-password?token=${token}`;
    if (!this.mail.enabled && !this.config.get<boolean>('production')) {
      this.logger.log(`Password reset link for ${record.email}: ${link}`);
    }
    // Sent in the background so the response time never reveals whether the email exists.
    void this.mail.sendPasswordReset(record.email, record.fullName, link).catch((err: Error) => {
      this.logger.error(`Could not send the password reset email: ${err.message}`);
    });
  }

  async resetPassword(token: string, newPassword: string): Promise<void> {
    const user = await this.users.findByResetHash(sha256(token));
    if (!user?.resetTokenExpiresAt || user.resetTokenExpiresAt.getTime() < Date.now()) {
      throw new BadRequestException('This reset link is invalid or has expired');
    }
    await this.users.setPasswordHash(user.id, await hashPassword(newPassword));
    await this.sessions.revokeAll(user.id);
    await this.audit.log({ actor: user, action: 'auth.password_reset', entity: 'User', entityId: user.id });
  }

  /** Exchanges a refresh token for a fresh access token and a new refresh token. */
  async refresh(refreshToken: string, client: ClientContext | null): Promise<AuthPayload> {
    const rotated = await this.sessions.rotate(refreshToken, client);
    if (!rotated) throw new UnauthorizedException('Session expired. Please sign in again.');
    const user = await this.users.findById(rotated.session.userId);
    if (!user?.isActive) {
      await this.sessions.revoke(rotated.session.id);
      throw new UnauthorizedException('Session expired. Please sign in again.');
    }
    return { accessToken: await this.sign(user, rotated.session.id), refreshToken: rotated.refreshToken, user };
  }

  /** Ends one session: the one named by a refresh token, or the caller's current one. */
  async logout(user: { id: string; email: string; sessionId?: string } | null, refreshToken?: string): Promise<void> {
    if (refreshToken) await this.sessions.revokeByRefreshToken(refreshToken);
    else if (user?.sessionId) await this.sessions.revoke(user.sessionId, user.id);
    if (user) await this.audit.log({ actor: user, action: 'auth.logout', entity: 'User', entityId: user.id });
  }

  async logoutAll(user: { id: string; email: string }): Promise<number> {
    const n = await this.sessions.revokeAll(user.id);
    await this.audit.log({ actor: user, action: 'auth.logout_all', entity: 'User', entityId: user.id, details: { sessions: n } });
    return n;
  }

  private sign(user: { id: string; role: string }, sessionId: string): Promise<string> {
    return this.jwt.signAsync({ sub: user.id, role: user.role, sid: sessionId });
  }

  private async issue(user: Awaited<ReturnType<UsersService['getById']>>, client: ClientContext | null): Promise<AuthPayload> {
    const { session, refreshToken } = await this.sessions.start(user.id, client);
    return { accessToken: await this.sign(user, session.id), refreshToken, user };
  }
}
