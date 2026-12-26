import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { AbstractControl, FormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { errorMessage } from '../../core/graphql.service';
import { homeFor } from '../../core/guards';
import { ROLE_LABEL, SELF_REGISTRATION_ROLES } from '../../core/models';
import { AlertService } from '../../core/alert.service';
import { FieldErrorComponent } from '../../shared/field-error.component';
import { IconComponent } from '../../shared/icon.component';
import { GoogleButtonComponent } from '../../shared/google-button.component';
import { LocationPickerComponent, UserLocation } from '../../shared/location-picker.component';

export function matchValidator(other: string) {
  return (control: AbstractControl): ValidationErrors | null => {
    const sibling = control.parent?.get(other);
    return sibling && control.value !== sibling.value ? { mismatch: true } : null;
  };
}
import { FormFeedbackDirective } from '../../shared/form-feedback.directive';
import { PASSWORD_PLACEHOLDER, passwordValidator } from '../../shared/password';
import { PasswordChecklistComponent } from '../../shared/password-checklist.component';
import { normalizePhone, PHONE_PLACEHOLDER, PhoneInputDirective, phoneValidator } from '../../shared/phone';
import { normalizeStudentNumber, STUDENT_NUMBER_PLACEHOLDER, StudentNumberInputDirective, studentNumberValidator } from '../../shared/student-number';
import { ToastService } from '../../core/toast.service';

import { PasswordToggleComponent } from '../../shared/password-toggle.component';

@Component({
  selector: 'app-register',
  imports: [PasswordToggleComponent, GoogleButtonComponent, ReactiveFormsModule, FormFeedbackDirective, RouterLink, FieldErrorComponent, IconComponent, LocationPickerComponent, PhoneInputDirective, StudentNumberInputDirective, PasswordChecklistComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h1 class="text-3xl font-bold text-ink">Create your account</h1>
    <p class="mt-2 text-base text-muted">Fill in your details to create your account.</p>

    <form class="mt-8 space-y-5" [formGroup]="form" (ngSubmit)="submit()" novalidate>
      @if (error()) {
        <div class="flex gap-2 rounded-md border border-alert-200 bg-alert-50 p-3 text-sm text-alert-700" role="alert">
          <app-icon name="alert" class="mt-0.5 size-4" /> {{ error() }}
        </div>
      }

      <div>
        <label class="label" for="fullName">Full name</label>
        <input id="fullName" class="input" formControlName="fullName" autocomplete="name" placeholder="e.g. Asha Juma" />
        <app-field-error [control]="form.controls.fullName" />
      </div>

      <div>
        <label class="label" for="email">University email</label>
        <input id="email" class="input" type="email" formControlName="email" autocomplete="email" inputmode="email" placeholder="e.g. name@university.ac.tz" />
        <app-field-error [control]="form.controls.email" />
      </div>

      <div>
        <div>
          <label class="label" for="identifier">Student number <span class="font-normal text-slate-400">(optional)</span></label>
          <input id="identifier" appStudentNumber class="input" formControlName="identifier" [placeholder]="studentNumberPlaceholder" />
          <p class="hint">Format: TXX-XX-XXXXX</p>
          <app-field-error [control]="form.controls.identifier" />
        </div>
      </div>

      <div>
        <label class="label" for="phone">Phone <span class="font-normal text-slate-400">(optional, helps responders reach you)</span></label>
        <input id="phone" appPhone class="input" type="tel" formControlName="phone" [placeholder]="phonePlaceholder" />
        <p class="hint">Format: 0712345678 or +255712345678</p>
        <app-field-error [control]="form.controls.phone" />
      </div>

      <div>
        <span class="label">Your current location</span>
        <app-location-picker [(value)]="location" />
        @if (locationMissing()) {
          <p class="mt-1 text-sm text-alert-700" role="alert">Please share or choose your current location so responders know where to find you.</p>
        }
      </div>

      <div class="grid gap-5 sm:grid-cols-2">
        <div>
          <label class="label" for="password">Password</label>
          <div class="relative"><input #pw1 id="password" class="input pr-11" type="password" formControlName="password" autocomplete="new-password" [placeholder]="passwordPlaceholder" /><app-password-toggle [field]="pw1" /></div>
          <app-field-error [control]="form.controls.password" />
        </div>
        <div>
          <label class="label" for="confirm">Confirm password</label>
          <div class="relative"><input #pw2 id="confirm" class="input pr-11" type="password" formControlName="confirm" autocomplete="new-password" placeholder="Repeat password" /><app-password-toggle [field]="pw2" /></div>
          <app-field-error [control]="form.controls.confirm" [messages]="{ mismatch: 'Passwords do not match' }" />
        </div>
      </div>
      <app-password-checklist class="block -mt-2" [control]="form.controls.password" />

      <button type="submit" class="btn-primary btn-lg w-full" [disabled]="loading()" [class.is-loading]="loading()">{{ loading() ? 'Creating account…' : 'Create account' }}</button>
    </form>

    <app-google-button />

    <p class="mt-6 text-center text-[15px] text-slate-600">Already registered? <a routerLink="/login" class="font-bold text-brand-900 underline underline-offset-4 hover:text-brand-700">Sign in</a></p>
  `,
})
export class RegisterComponent {
  private readonly fb = inject(FormBuilder).nonNullable;
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly alerts = inject(AlertService);
  private readonly toast = inject(ToastService);

  protected readonly passwordPlaceholder = PASSWORD_PLACEHOLDER;
  protected readonly phonePlaceholder = PHONE_PLACEHOLDER;
  protected readonly studentNumberPlaceholder = STUDENT_NUMBER_PLACEHOLDER;
  protected readonly roles = SELF_REGISTRATION_ROLES;
  protected readonly roleLabel = ROLE_LABEL;
  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly location = signal<UserLocation | null>(null);
  protected readonly locationMissing = signal(false);

  protected readonly form = this.fb.group({
    fullName: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(120)]],
    email: ['', [Validators.required, Validators.email]],
    role: [SELF_REGISTRATION_ROLES[0]],
    identifier: ['', [studentNumberValidator]],
    phone: ['', [phoneValidator]],
    password: ['', [Validators.required, passwordValidator]],
    confirm: ['', [Validators.required, matchValidator('password')]],
  });

  constructor() {
    // Re-check the confirmation whenever the password changes.
    this.form.controls.password.valueChanges.subscribe(() => this.form.controls.confirm.updateValueAndValidity());
  }

  protected async submit(): Promise<void> {
    this.form.markAllAsTouched();
    const loc = this.location();
    this.locationMissing.set(!loc);
    // Invalid fields are announced by the form itself; location sits outside the form group.
    if (this.form.valid && !loc) this.toast.error('Location required', 'Share or choose your current location.');
    if (this.form.invalid || !loc || this.loading()) return;
    this.loading.set(true);
    this.error.set(null);
    try {
      const v = this.form.getRawValue();
      const user = await this.auth.register({
        email: v.email.trim(),
        password: v.password,
        fullName: v.fullName.trim(),
        role: v.role,
        phone: normalizePhone(v.phone) || undefined,
        identifier: normalizeStudentNumber(v.identifier) || undefined,
        latitude: loc.latitude,
        longitude: loc.longitude,
        locationName: loc.name,
      });
      await this.router.navigateByUrl(homeFor(user.role));
      void this.alerts.success('Account created', 'Your account is ready. You can now report and follow incidents.', 'Get started');
    } catch (err) {
      this.error.set(errorMessage(err, 'We could not create your account. Please try again.'));
    } finally {
      this.loading.set(false);
    }
  }
}
