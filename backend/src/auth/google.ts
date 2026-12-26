import { Injectable, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { OAuth2Client } from 'google-auth-library';

export interface GoogleIdentity {
  sub: string;
  email: string;
  fullName: string;
  /** True when Google itself runs the mailbox (Gmail or a Google Workspace domain). */
  authoritative: boolean;
}

/** Checks the ID token that the "Continue with Google" button hands to the browser. */
@Injectable()
export class GoogleVerifier {
  private readonly client = new OAuth2Client();

  constructor(private readonly config: ConfigService) {}

  /** Public value. Null means Google sign-in is switched off. */
  get clientId(): string | null {
    return this.config.get<string>('google.clientId') || null;
  }

  async verify(idToken: string): Promise<GoogleIdentity> {
    const audience = this.clientId;
    if (!audience) throw new ServiceUnavailableException('Google sign-in is not set up');
    // Checks the signature, issuer, expiry and that the token was issued for this app.
    const payload = await this.client
      .verifyIdToken({ idToken, audience })
      .then((ticket) => ticket.getPayload())
      .catch(() => undefined);
    if (!payload?.sub || !payload.email || !payload.email_verified) {
      throw new UnauthorizedException('Google sign-in failed. Please try again.');
    }
    const email = payload.email.toLowerCase();
    return {
      sub: payload.sub,
      email,
      fullName: (payload.name?.trim() || email.split('@')[0]).slice(0, 120),
      authoritative: email.endsWith('@gmail.com') || !!payload.hd,
    };
  }
}
