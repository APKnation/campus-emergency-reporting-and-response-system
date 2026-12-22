import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AlertService } from '../../core/alert.service';
import { ApiService } from '../../core/api.service';
import { errorMessage } from '../../core/graphql.service';
import { FieldErrorComponent } from '../../shared/field-error.component';
import { IconComponent } from '../../shared/icon.component';
import { FormFeedbackDirective } from '../../shared/form-feedback.directive';

@Component({
  selector: 'app-forgot-password',
  imports: [ReactiveFormsModule, FormFeedbackDirective, RouterLink, FieldErrorComponent, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h1 class="text-2xl font-semibold text-slate-900">Reset your password</h1>
    @if (sent()) {
      <div class="mt-6 rounded-md border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900" role="status">
        <p class="flex items-center gap-2 font-medium"><app-icon name="check-circle" class="size-5" /> Check your email</p>
        <p class="mt-1.5">If an account exists for that address, we have sent a link to choose a new password. It expires in one hour.</p>
      </div>
    } @else {
      <p class="mt-1.5 text-sm text-slate-500">Enter your account email and we'll send you a reset link.</p>
      <form class="mt-8 space-y-5" [formGroup]="form" (ngSubmit)="submit()" novalidate>
        @if (error()) {
          <div class="rounded-md border border-alert-200 bg-alert-50 p-3 text-sm text-alert-700" role="alert">{{ error() }}</div>
        }
        <div>
          <label class="label" for="email">Email</label>
          <input id="email" class="input" type="email" formControlName="email" autocomplete="email" inputmode="email" />
          <app-field-error [control]="form.controls.email" />
        </div>
        <button type="submit" class="btn-primary btn-lg w-full" [disabled]="loading()" [class.is-loading]="loading()">{{ loading() ? 'Sending…' : 'Send reset link' }}</button>
      </form>
    }
    <p class="mt-6 text-center text-sm"><a routerLink="/login" class="font-medium text-brand-700 hover:underline">Back to sign in</a></p>
  `,
})
export class ForgotPasswordComponent {
  private readonly fb = inject(FormBuilder).nonNullable;
  private readonly api = inject(ApiService);
  private readonly alerts = inject(AlertService);

  protected readonly loading = signal(false);
  protected readonly sent = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly form = this.fb.group({ email: ['', [Validators.required, Validators.email]] });

  protected async submit(): Promise<void> {
    this.form.markAllAsTouched();
    if (this.form.invalid || this.loading()) return;
    this.loading.set(true);
    this.error.set(null);
    try {
      await this.api.requestPasswordReset(this.form.getRawValue().email.trim());
      this.sent.set(true);
      void this.alerts.success('Check your email', 'If the address has an account, a reset link is on its way. It expires soon, so use it right away.');
    } catch (err) {
      this.error.set(errorMessage(err));
    } finally {
      this.loading.set(false);
    }
  }
}
