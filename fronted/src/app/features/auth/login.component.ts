import { ChangeDetectionStrategy, Component, inject, input, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AlertService } from '../../core/alert.service';
import { AuthService } from '../../core/auth.service';
import { errorMessage } from '../../core/graphql.service';
import { homeFor } from '../../core/guards';
import { FieldErrorComponent } from '../../shared/field-error.component';
import { IconComponent } from '../../shared/icon.component';
import { GoogleButtonComponent } from '../../shared/google-button.component';
import { FormFeedbackDirective } from '../../shared/form-feedback.directive';

@Component({
  selector: 'app-login',
  imports: [GoogleButtonComponent, ReactiveFormsModule, FormFeedbackDirective, RouterLink, FieldErrorComponent, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h1 class="text-3xl font-bold text-ink">Sign in</h1>
    <p class="mt-2 text-base text-muted">Use your university account to report or respond to emergencies.</p>

    <form class="mt-8 space-y-5" [formGroup]="form" (ngSubmit)="submit()" novalidate>
      @if (error()) {
        <div class="flex gap-2 rounded-md border border-alert-200 bg-alert-50 p-3 text-sm text-alert-700" role="alert">
          <app-icon name="alert" class="mt-0.5 size-4" /> {{ error() }}
        </div>
      }

      <div>
        <label class="label" for="email">Email</label>
        <input id="email" class="input" type="email" formControlName="email" autocomplete="username" inputmode="email" placeholder="Enter your email" />
        <app-field-error [control]="form.controls.email" />
      </div>

      <div>
        <div class="flex items-center justify-between">
          <label class="label" for="password">Password</label>
          <a routerLink="/forgot-password" class="mb-1.5 text-sm font-medium text-brand-700 hover:underline">Forgot password?</a>
        </div>
        <div class="relative">
          <input id="password" class="input pr-11" [type]="show() ? 'text' : 'password'" formControlName="password" autocomplete="current-password" />
          <button type="button" class="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-slate-500 hover:text-slate-800" [attr.aria-label]="show() ? 'Hide password' : 'Show password'" (click)="show.set(!show())">
            <app-icon [name]="show() ? 'eye-off' : 'eye'" class="size-[18px]" />
          </button>
        </div>
        <app-field-error [control]="form.controls.password" />
      </div>

      <button type="submit" class="btn-primary btn-lg group w-full" [disabled]="loading()" [class.is-loading]="loading()">
        {{ loading() ? 'Signing in…' : 'Sign in' }}
        @if (!loading()) { <app-icon name="arrow-right" class="size-5 transition-transform group-hover:translate-x-1" /> }
      </button>
    </form>

    <app-google-button [returnUrl]="returnUrl()" />

    <p class="mt-6 text-center text-[15px] text-slate-600">
      New to the system? <a routerLink="/register" class="font-bold text-brand-900 underline underline-offset-4 hover:text-brand-700">Create an account</a>
    </p>
    <p class="mt-3 text-center text-[15px]">
      <a routerLink="/emergency-contacts" class="inline-flex items-center gap-2 text-left font-medium text-accent-700 hover:underline"><app-icon name="phone" class="size-4 shrink-0" /> Emergency contacts, no sign-in needed</a>
    </p>
  `,
})
export class LoginComponent {
  private readonly fb = inject(FormBuilder).nonNullable;
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly alerts = inject(AlertService);

  /** Bound from the `returnUrl` query parameter. */
  readonly returnUrl = input<string>();

  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly show = signal(false);

  protected readonly form = this.fb.group({
    // No format check here: a bad sign-in only ever says "Incorrect credentials".
    email: ['', [Validators.required]],
    password: ['', [Validators.required]],
  });

  protected async submit(): Promise<void> {
    this.form.markAllAsTouched();
    if (this.form.invalid || this.loading()) return;
    this.loading.set(true);
    this.error.set(null);
    try {
      const { email, password } = this.form.getRawValue();
      const user = await this.auth.login(email.trim(), password);
      const target = this.returnUrl();
      // Only follow same-app paths to avoid open redirects.
      await this.router.navigateByUrl(target?.startsWith('/') && !target.startsWith('//') ? target : homeFor(user.role));
      void this.alerts.success('Signed in', `Welcome back, ${user.fullName?.split(' ')[0] ?? 'friend'}.`, 'Continue', 2500);
    } catch (err) {
      const msg = errorMessage(err, 'We could not sign you in. Please try again.');
      this.error.set(msg);
      void this.alerts.error('Could not sign in', msg, 'Try again');
    } finally {
      this.loading.set(false);
    }
  }
}
