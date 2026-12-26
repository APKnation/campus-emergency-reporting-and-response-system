import { ChangeDetectionStrategy, Component, inject, input, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { ApiService } from '../../core/api.service';
import { errorMessage } from '../../core/graphql.service';
import { AlertService } from '../../core/alert.service';
import { FieldErrorComponent } from '../../shared/field-error.component';
import { matchValidator } from './register.component';
import { FormFeedbackDirective } from '../../shared/form-feedback.directive';
import { PASSWORD_PLACEHOLDER, passwordValidator } from '../../shared/password';
import { PasswordChecklistComponent } from '../../shared/password-checklist.component';

import { PasswordToggleComponent } from '../../shared/password-toggle.component';

@Component({
  selector: 'app-reset-password',
  imports: [PasswordToggleComponent, ReactiveFormsModule, FormFeedbackDirective, RouterLink, FieldErrorComponent, PasswordChecklistComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h1 class="text-2xl font-semibold text-slate-900">Choose a new password</h1>
    @if (!token()) {
      <div class="mt-6 rounded-md border border-alert-200 bg-alert-50 p-4 text-sm text-alert-700" role="alert">
        This reset link is incomplete. Please <a routerLink="/forgot-password" class="font-medium underline">request a new one</a>.
      </div>
    } @else {
      <form class="mt-8 space-y-5" [formGroup]="form" (ngSubmit)="submit()" novalidate>
        @if (error()) {
          <div class="rounded-md border border-alert-200 bg-alert-50 p-3 text-sm text-alert-700" role="alert">{{ error() }}</div>
        }
        <div>
          <label class="label" for="password">New password</label>
          <div class="relative"><input #pw1 id="password" class="input pr-11" type="password" formControlName="password" autocomplete="new-password" [placeholder]="passwordPlaceholder" /><app-password-toggle [field]="pw1" /></div>
          <app-password-checklist class="mt-1.5 block" [control]="form.controls.password" />
          <app-field-error [control]="form.controls.password" />
        </div>
        <div>
          <label class="label" for="confirm">Confirm new password</label>
          <div class="relative"><input #pw2 id="confirm" class="input pr-11" type="password" formControlName="confirm" autocomplete="new-password" placeholder="Repeat password" /><app-password-toggle [field]="pw2" /></div>
          <app-field-error [control]="form.controls.confirm" [messages]="{ mismatch: 'Passwords do not match' }" />
        </div>
        <button type="submit" class="btn-primary btn-lg w-full" [disabled]="loading()" [class.is-loading]="loading()">{{ loading() ? 'Saving…' : 'Update password' }}</button>
      </form>
    }
  `,
})
export class ResetPasswordComponent {
  private readonly fb = inject(FormBuilder).nonNullable;
  private readonly api = inject(ApiService);
  private readonly router = inject(Router);
  private readonly alerts = inject(AlertService);

  protected readonly passwordPlaceholder = PASSWORD_PLACEHOLDER;

  /** Bound from the `token` query parameter. */
  readonly token = input<string>();

  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly form = this.fb.group({
    password: ['', [Validators.required, passwordValidator]],
    confirm: ['', [Validators.required, matchValidator('password')]],
  });

  constructor() {
    this.form.controls.password.valueChanges.subscribe(() => this.form.controls.confirm.updateValueAndValidity());
  }

  protected async submit(): Promise<void> {
    this.form.markAllAsTouched();
    const token = this.token();
    if (this.form.invalid || this.loading() || !token) return;
    this.loading.set(true);
    this.error.set(null);
    try {
      await this.api.resetPassword(token, this.form.getRawValue().password);
      await this.router.navigate(['/login']);
      void this.alerts.success('Password changed', 'You can now sign in with your new password.', 'Sign in');
    } catch (err) {
      this.error.set(errorMessage(err));
    } finally {
      this.loading.set(false);
    }
  }
}
