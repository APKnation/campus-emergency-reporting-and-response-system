import { Global, Injectable, Logger, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import nodemailer from 'nodemailer';

interface MailMessage {
  to: string;
  toName?: string;
  subject: string;
  html: string;
  text: string;
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/**
 * Sends email over an HTTPS API (Brevo or Resend). SMTP is avoided on purpose:
 * most free hosts, Render included, block outgoing SMTP ports.
 */
@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);

  constructor(private readonly config: ConfigService) {}

  private get settings() {
    return this.config.getOrThrow<{
      provider: string;
      brevoKey: string;
      resendKey: string;
      from: string;
      fromName: string;
      appUrl: string;
      webhookUrl: string;
      webhookSecret: string;
      smtp: { host: string; port: number; user: string; pass: string; from: string };
    }>('mail');
  }

  get enabled(): boolean {
    const m = this.settings;
    if (m.provider === 'webhook') return !!m.webhookUrl && !!m.webhookSecret;
    if (m.provider === 'smtp') return !!m.smtp.host && !!m.smtp.user && !!m.smtp.pass;
    return !!m.from && ((m.provider === 'brevo' && !!m.brevoKey) || (m.provider === 'resend' && !!m.resendKey));
  }

  /** Base address of the web app, used inside links. */
  get appUrl(): string {
    return this.settings.appUrl || this.config.getOrThrow<string[]>('corsOrigins')[0];
  }

  async sendPasswordReset(to: string, name: string, link: string): Promise<void> {
    const first = esc(name.split(' ')[0] || 'there');
    await this.send({
      to,
      toName: name,
      subject: 'Reset your Campus Emergency password',
      text: `Hello ${name},\n\nUse this link to choose a new password. It expires in one hour:\n${link}\n\nIf you did not ask for this, ignore this email. Your password stays the same.`,
      html: `<div style="font-family:Arial,sans-serif;max-width:480px;margin:auto;color:#0a0a0a">
        <h2 style="color:#386995;margin:0 0 12px">Reset your password</h2>
        <p>Hello ${first},</p>
        <p>Use the button below to choose a new password. The link expires in one hour.</p>
        <p style="margin:24px 0"><a href="${esc(link)}" style="background:#386995;color:#fff;padding:12px 24px;border-radius:999px;text-decoration:none;font-weight:600">Choose a new password</a></p>
        <p style="font-size:13px;color:#555">Or copy this address into your browser:<br>${esc(link)}</p>
        <p style="font-size:13px;color:#555">If you did not ask for this, ignore this email. Your password stays the same.</p>
      </div>`,
    });
  }

  async send(msg: MailMessage): Promise<void> {
    const m = this.settings;
    if (!this.enabled) {
      this.logger.warn(`Email is not configured (set EMAIL_HOST, EMAIL_HOST_USER and EMAIL_HOST_PASSWORD, or a Brevo/Resend key). Not sent: "${msg.subject}" to ${msg.to}`);
      return;
    }
    if (m.provider === 'webhook') {
      // Google Apps Script answers a POST with a redirect to the result, which fetch follows.
      const res = await fetch(m.webhookUrl, {
        method: 'POST',
        redirect: 'follow',
        signal: AbortSignal.timeout(25_000),
        headers: { 'content-type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ secret: m.webhookSecret, to: msg.to, subject: msg.subject, text: msg.text, html: msg.html, fromName: m.fromName }),
      });
      const answer = (await res.text()).trim();
      if (!res.ok || answer !== 'ok') throw new Error(`mail relay answered ${res.status}: ${answer.slice(0, 200)}`);
      this.logger.log(`Email "${msg.subject}" sent to ${msg.to} via mail relay`);
      return;
    }
    if (m.provider === 'smtp') {
      const s = m.smtp;
      // Port 465 uses TLS straight away; 587 starts plain and upgrades with STARTTLS.
      const transport = nodemailer.createTransport({
        host: s.host,
        port: s.port,
        secure: s.port === 465,
        requireTLS: s.port !== 465,
        auth: { user: s.user, pass: s.pass },
        connectionTimeout: 12_000,
        greetingTimeout: 12_000,
        socketTimeout: 20_000,
      });
      const from = s.from || (m.from ? `${m.fromName} <${m.from}>` : `${m.fromName} <${s.user}>`);
      await transport.sendMail({ from, to: msg.toName ? `"${msg.toName.replace(/"/g, '')}" <${msg.to}>` : msg.to, subject: msg.subject, text: msg.text, html: msg.html });
      this.logger.log(`Email "${msg.subject}" sent to ${msg.to} via SMTP`);
      return;
    }
    const signal = AbortSignal.timeout(15_000);
    const res =
      m.provider === 'brevo'
        ? await fetch('https://api.brevo.com/v3/smtp/email', {
            method: 'POST',
            signal,
            headers: { 'api-key': m.brevoKey, 'content-type': 'application/json', accept: 'application/json' },
            body: JSON.stringify({
              sender: { name: m.fromName, email: m.from },
              to: [{ email: msg.to, name: msg.toName }],
              subject: msg.subject,
              htmlContent: msg.html,
              textContent: msg.text,
            }),
          })
        : await fetch('https://api.resend.com/emails', {
            method: 'POST',
            signal,
            headers: { authorization: `Bearer ${m.resendKey}`, 'content-type': 'application/json' },
            body: JSON.stringify({ from: `${m.fromName} <${m.from}>`, to: [msg.to], subject: msg.subject, html: msg.html, text: msg.text }),
          });
    if (!res.ok) throw new Error(`${m.provider} returned ${res.status}: ${(await res.text()).slice(0, 300)}`);
    this.logger.log(`Email "${msg.subject}" sent to ${msg.to} via ${m.provider}`);
  }
}

@Global()
@Module({ providers: [MailService], exports: [MailService] })
export class MailModule {}
