import { ChangeDetectionStrategy, Component, ElementRef, inject, input, signal, viewChild } from '@angular/core';
import { Router } from '@angular/router';
import { AlertService } from '../core/alert.service';
import { ApiService } from '../core/api.service';
import { AuthService } from '../core/auth.service';
import { errorMessage } from '../core/graphql.service';
import { homeFor } from '../core/guards';

declare const google: {
  accounts: {
    id: {
      initialize(options: { client_id: string; callback: (r: { credential: string }) => void }): void;
      renderButton(parent: HTMLElement, options: Record<string, unknown>): void;
    };
  };
};

const SCRIPT_URL = 'https://accounts.google.com/gsi/client';
let script: Promise<void> | null = null;

/** Loads Google's sign-in library once, only on pages that show the button. */
function loadGoogle(): Promise<void> {
  return (script ??= new Promise<void>((resolve, reject) => {
    const el = document.createElement('script');
    el.src = SCRIPT_URL;
    el.async = true;
    el.onload = () => resolve();
    el.onerror = () => {
      el.remove();
      script = null;
      reject(new Error('Google sign-in could not be loaded'));
    };
    document.head.append(el);
  }));
}

/** "Continue with Google". Shows nothing until the server has a Google client ID. */
@Component({
  selector: 'app-google-button',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <div [hidden]="!ready()">
      <div class="my-6 flex items-center gap-3 text-sm text-muted"><span class="h-px flex-1 bg-line"></span>or<span class="h-px flex-1 bg-line"></span></div>
      <div #slot class="flex min-h-11 justify-center"></div>
    </div>
  `,
})
export class GoogleButtonComponent {
  private readonly api = inject(ApiService);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly alerts = inject(AlertService);
  private readonly slot = viewChild.required<ElementRef<HTMLElement>>('slot');

  readonly returnUrl = input<string>();
  protected readonly ready = signal(false);

  constructor() {
    void this.setup();
  }

  private async setup(): Promise<void> {
    try {
      const clientId = await this.api.googleClientId();
      if (!clientId) return;
      await loadGoogle();
      google.accounts.id.initialize({ client_id: clientId, callback: (r) => void this.signIn(r.credential) });
      const slot = this.slot().nativeElement;
      const width = Math.min(400, slot.closest('app-google-button')?.clientWidth || 320);
      google.accounts.id.renderButton(slot, { theme: 'outline', size: 'large', text: 'continue_with', width, locale: 'en' });
      this.ready.set(true);
    } catch {
      // Email and password sign-in still works, so the button simply stays hidden.
    }
  }

  private async signIn(idToken: string): Promise<void> {
    try {
      const user = await this.auth.loginWithGoogle(idToken);
      const target = this.returnUrl();
      // Only follow same-app paths to avoid open redirects.
      await this.router.navigateByUrl(target?.startsWith('/') && !target.startsWith('//') ? target : homeFor(user.role));
      void this.alerts.success('Signed in', `Welcome, ${user.fullName?.split(' ')[0] ?? 'friend'}.`, 'Continue', 2500);
    } catch (err) {
      void this.alerts.error('Could not sign in', errorMessage(err, 'Google sign-in failed. Please try again.'), 'Try again');
    }
  }
}
