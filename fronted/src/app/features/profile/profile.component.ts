import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ApiService } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import { errorMessage } from '../../core/graphql.service';
import { ROLE_LABEL } from '../../core/models';
import { ToastService } from '../../core/toast.service';
import { FieldErrorComponent } from '../../shared/field-error.component';
import { PageHeaderComponent } from '../../shared/ui.components';
import { matchValidator, PASSWORD_PATTERN } from '../auth/register.component';

@Component({
  selector: 'app-profile',
  imports: [ReactiveFormsModule, PageHeaderComponent, FieldErrorComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header title="My profile" [subtitle]="roleLabel() + ' · ' + auth.user()?.email" />
    <div class="grid max-w-4xl gap-5 lg:grid-cols-2">
      <form class="card card-pad space-y-4" [formGroup]="profile" (ngSubmit)="saveProfile()" novalidate>
        <h2 class="font-semibold">Personal details</h2>
        <div><label class="label" for="fn">Full name</label><input id="fn" class="input" formControlName="fullName" autocomplete="name" /><app-field-error [control]="profile.controls.fullName" /></div>
        <div><label class="label" for="ph">Phone</label><input id="ph" class="input" formControlName="phone" type="tel" autocomplete="tel" /><p class="hint">Shared with responders handling your reports.</p></div>
        <div><label class="label" for="id">Student / staff ID</label><input id="id" class="input" formControlName="identifier" /></div>
        <button type="submit" class="btn-primary" [disabled]="savingProfile()">{{ savingProfile() ? 'Saving…' : 'Save changes' }}</button>
      </form>

      <form class="card card-pad space-y-4" [formGroup]="password" (ngSubmit)="savePassword()" novalidate>
        <h2 class="font-semibold">Change password</h2>
        <div><label class="label" for="cp">Current password</label><input id="cp" class="input" type="password" formControlName="current" autocomplete="current-password" /><app-field-error [control]="password.controls.current" /></div>
        <div><label class="label" for="np">New password</label><input id="np" class="input" type="password" formControlName="next" autocomplete="new-password" /><p class="hint">At least 8 characters with letters and a number.</p><app-field-error [control]="password.controls.next" [messages]="{ pattern: 'Use at least 8 characters with a letter and a number' }" /></div>
        <div><label class="label" for="cf">Confirm new password</label><input id="cf" class="input" type="password" formControlName="confirm" autocomplete="new-password" /><app-field-error [control]="password.controls.confirm" /></div>
        <button type="submit" class="btn-primary" [disabled]="savingPassword()">{{ savingPassword() ? 'Updating…' : 'Update password' }}</button>
      </form>
    </div>
  `,
})
export class ProfileComponent {
  protected readonly auth = inject(AuthService);
  private readonly api = inject(ApiService);
  private readonly toast = inject(ToastService);
  private readonly fb = inject(FormBuilder).nonNullable;
  protected readonly savingProfile = signal(false);
  protected readonly savingPassword = signal(false);

  protected readonly profile = this.fb.group({
    fullName: [this.auth.user()?.fullName ?? '', [Validators.required, Validators.minLength(2), Validators.maxLength(120)]],
    phone: [this.auth.user()?.phone ?? ''],
    identifier: [this.auth.user()?.identifier ?? ''],
  });
  protected readonly password = this.fb.group({
    current: ['', Validators.required],
    next: ['', [Validators.required, Validators.pattern(PASSWORD_PATTERN)]],
    confirm: ['', [Validators.required, matchValidator('next')]],
  });

  protected roleLabel(): string {
    const r = this.auth.role();
    return r ? ROLE_LABEL[r] : '';
  }

  protected async saveProfile(): Promise<void> {
    if (this.profile.invalid) return this.profile.markAllAsTouched();
    this.savingProfile.set(true);
    try {
      const v = this.profile.getRawValue();
      this.auth.user.set(await this.api.updateMyProfile({ fullName: v.fullName.trim(), phone: v.phone.trim() || undefined, identifier: v.identifier.trim() || undefined }));
      this.toast.success('Profile updated');
    } catch (err) {
      this.toast.error('Could not save', errorMessage(err));
    } finally {
      this.savingProfile.set(false);
    }
  }

  protected async savePassword(): Promise<void> {
    if (this.password.invalid) return this.password.markAllAsTouched();
    this.savingPassword.set(true);
    try {
      const v = this.password.getRawValue();
      await this.api.changeMyPassword(v.current, v.next);
      this.password.reset();
      this.toast.success('Password updated');
    } catch (err) {
      this.toast.error('Could not update password', errorMessage(err));
    } finally {
      this.savingPassword.set(false);
    }
  }
}
