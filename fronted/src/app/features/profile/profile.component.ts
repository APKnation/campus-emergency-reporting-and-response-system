import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { AlertService } from '../../core/alert.service';
import { ApiService } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import { errorMessage } from '../../core/graphql.service';
import { ROLE_LABEL } from '../../core/models';
import { ToastService } from '../../core/toast.service';
import { FieldErrorComponent } from '../../shared/field-error.component';
import { IconComponent } from '../../shared/icon.component';
import { initials } from '../../shared/format';
import { PageHeaderComponent } from '../../shared/ui.components';
import { matchValidator } from '../auth/register.component';
import { FormFeedbackDirective } from '../../shared/form-feedback.directive';
import { PASSWORD_HINT, PASSWORD_PLACEHOLDER, passwordValidator } from '../../shared/password';
import { normalizePhone, PHONE_PLACEHOLDER, PhoneInputDirective, phoneValidator } from '../../shared/phone';
import { LocationPickerComponent, UserLocation } from '../../shared/location-picker.component';

@Component({
  selector: 'app-profile',
  imports: [ReactiveFormsModule, FormFeedbackDirective, PageHeaderComponent, FieldErrorComponent, IconComponent, LocationPickerComponent, PhoneInputDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header title="My profile" [subtitle]="roleLabel() + ' · ' + auth.user()?.email" />
    <div class="grid grid-cols-1 items-start gap-5 lg:grid-cols-2 xl:grid-cols-3">
      <form class="card card-pad space-y-4" [formGroup]="profile" (ngSubmit)="saveProfile()" novalidate>
        <h2 class="font-semibold">Personal details</h2>
        <div class="flex items-center gap-4">
          @if (auth.user()?.avatar; as pic) {
            <img [src]="pic" alt="Your profile picture" class="size-20 rounded-full border border-line object-cover" />
          } @else {
            <span class="flex size-20 items-center justify-center rounded-full bg-brand-100 text-2xl font-semibold text-ink">{{ initialsOf() }}</span>
          }
          <div class="space-y-2">
            <div class="flex flex-wrap gap-2">
              <label class="btn-secondary btn-sm cursor-pointer" [class.opacity-50]="savingPhoto()" [class.is-loading]="savingPhoto()">
                {{ savingPhoto() ? 'Saving photo…' : auth.user()?.avatar ? 'Change photo' : 'Upload photo' }}
                <input type="file" class="sr-only" accept="image/jpeg,image/png,image/webp" [disabled]="savingPhoto()" (change)="onPhoto($event)" />
              </label>
              <label class="btn-ghost btn-sm cursor-pointer" [class.opacity-50]="savingPhoto()">
                Take photo
                <input type="file" class="sr-only" accept="image/*" capture="user" [disabled]="savingPhoto()" (change)="onPhoto($event)" />
              </label>
              @if (auth.user()?.avatar) {
                <button type="button" class="btn-ghost btn-sm btn-ghost-danger" [disabled]="savingPhoto()" (click)="removePhoto()">Remove</button>
              }
            </div>
            <p class="hint">JPG, PNG or WebP. It is resized automatically.</p>
          </div>
        </div>
        <div><label class="label" for="fn">Full name</label><input id="fn" class="input" formControlName="fullName" autocomplete="name" /><app-field-error [control]="profile.controls.fullName" /></div>
        <div><label class="label" for="ph">Phone</label><input id="ph" appPhone class="input" formControlName="phone" type="tel" [placeholder]="phonePlaceholder" /><app-field-error [control]="profile.controls.phone" /><p class="hint">Shared with responders handling your reports.</p></div>
        <div><label class="label" for="id">Student / staff ID</label><input id="id" class="input" formControlName="identifier" /><app-field-error [control]="profile.controls.identifier" /></div>
        <div>
          <span class="label">My location</span>
          @if (!auth.user()?.latitude && !location()) {
            <p class="mb-2 flex gap-2 rounded-md border border-alert-200 bg-alert-50 p-3 text-sm text-alert-700" role="status"><app-icon name="alert" class="mt-0.5 size-4 shrink-0" /> You have not set your location yet. Add it so responders know where to find you.</p>
          } @else if (!location() && auth.user()?.locationName) {
            <p class="mb-2 text-sm text-muted">Saved: {{ auth.user()?.locationName }}</p>
          }
          <app-location-picker [(value)]="location" />
        </div>
        <button type="submit" class="btn-primary" [disabled]="savingProfile()" [class.is-loading]="savingProfile()">{{ savingProfile() ? 'Saving…' : 'Save changes' }}</button>
      </form>

      <form class="card card-pad space-y-4" [formGroup]="password" (ngSubmit)="savePassword()" novalidate>
        <h2 class="font-semibold">Change password</h2>
        <div><label class="label" for="cp">Current password</label><div class="relative"><input id="cp" class="input pr-11" [type]="show('cp') ? 'text' : 'password'" formControlName="current" autocomplete="current-password" /><button type="button" class="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-slate-500 hover:text-slate-800" [attr.aria-label]="show('cp') ? 'Hide password' : 'Show password'" (click)="toggle('cp')"><app-icon [name]="show('cp') ? 'eye-off' : 'eye'" class="size-5" /></button></div><app-field-error [control]="password.controls.current" /></div>
        <div><label class="label" for="np">New password</label><div class="relative"><input id="np" class="input pr-11" [type]="show('np') ? 'text' : 'password'" formControlName="next" autocomplete="new-password" [placeholder]="passwordPlaceholder" /><button type="button" class="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-slate-500 hover:text-slate-800" [attr.aria-label]="show('np') ? 'Hide password' : 'Show password'" (click)="toggle('np')"><app-icon [name]="show('np') ? 'eye-off' : 'eye'" class="size-5" /></button></div><p class="hint">{{ passwordHint }}</p><app-field-error [control]="password.controls.next" /></div>
        <div><label class="label" for="cf">Confirm new password</label><div class="relative"><input id="cf" class="input pr-11" [type]="show('cf') ? 'text' : 'password'" formControlName="confirm" autocomplete="new-password" placeholder="Repeat new password" /><button type="button" class="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-slate-500 hover:text-slate-800" [attr.aria-label]="show('cf') ? 'Hide password' : 'Show password'" (click)="toggle('cf')"><app-icon [name]="show('cf') ? 'eye-off' : 'eye'" class="size-5" /></button></div><app-field-error [control]="password.controls.confirm" [messages]="{ mismatch: 'Passwords do not match' }" /></div>
        <button type="submit" class="btn-primary" [disabled]="savingPassword()" [class.is-loading]="savingPassword()">{{ savingPassword() ? 'Updating…' : 'Update password' }}</button>
      </form>

      <section class="card card-pad space-y-3">
        <h2 class="text-lg font-semibold text-ink">Signed-in devices</h2>
        <p class="text-sm text-muted">Lost a phone or used a shared computer? Sign out everywhere. You will need to sign in again on every device, including this one.</p>
        <button type="button" class="btn-secondary" (click)="signOutEverywhere()">Sign out of all devices</button>
      </section>
    </div>
  `,
})
export class ProfileComponent {
  protected readonly auth = inject(AuthService);
  private readonly api = inject(ApiService);
  private readonly toast = inject(ToastService);
  private readonly alerts = inject(AlertService);
  private readonly fb = inject(FormBuilder).nonNullable;
  protected readonly passwordHint = PASSWORD_HINT;
  protected readonly passwordPlaceholder = PASSWORD_PLACEHOLDER;
  protected readonly phonePlaceholder = PHONE_PLACEHOLDER;
  protected readonly savingProfile = signal(false);
  protected readonly location = signal<UserLocation | null>(null);
  protected readonly savingPassword = signal(false);
  protected readonly savingPhoto = signal(false);
  private readonly shown = signal<Record<string, boolean>>({});
  protected show(id: string): boolean {
    return !!this.shown()[id];
  }
  protected toggle(id: string): void {
    this.shown.update((m) => ({ ...m, [id]: !m[id] }));
  }
  protected initialsOf(): string {
    return initials(this.auth.user()?.fullName ?? '');
  }

  protected readonly profile = this.fb.group({
    fullName: [this.auth.user()?.fullName ?? '', [Validators.required, Validators.minLength(2), Validators.maxLength(120)]],
    phone: [normalizePhone(this.auth.user()?.phone), [phoneValidator]],
    identifier: [this.auth.user()?.identifier ?? '', [Validators.maxLength(50)]],
  });
  protected readonly password = this.fb.group({
    current: ['', Validators.required],
    next: ['', [Validators.required, passwordValidator]],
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
      this.auth.user.set(await this.api.updateMyProfile({ fullName: v.fullName.trim(), phone: normalizePhone(v.phone) || undefined, identifier: v.identifier.trim() || undefined, ...(this.location() ? { latitude: this.location()!.latitude, longitude: this.location()!.longitude, locationName: this.location()!.name } : {}) }));
      this.location.set(null);
      this.toast.success('Profile updated');
    } catch (err) {
      this.toast.error('Could not save', errorMessage(err));
    } finally {
      this.savingProfile.set(false);
    }
  }

  protected async signOutEverywhere(): Promise<void> {
    try {
      await this.auth.logoutEverywhere();
    } catch (err) {
      this.toast.error('Could not sign out', errorMessage(err));
    }
  }

  protected async onPhoto(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) return this.toast.error('Not an image', 'Choose a JPG, PNG or WebP picture.');
    this.savingPhoto.set(true);
    try {
      await this.storeAvatar(await this.resize(file));
      this.toast.success('Profile picture updated');
    } catch (err) {
      this.toast.error('Could not update picture', errorMessage(err));
    } finally {
      this.savingPhoto.set(false);
    }
  }

  protected async removePhoto(): Promise<void> {
    const ok = await this.alerts.confirm({ title: 'Remove your picture?', text: 'Your initials will be shown instead. You can add a new picture any time.', confirmText: 'Remove picture', tone: 'danger' });
    if (!ok) return;
    this.savingPhoto.set(true);
    try {
      await this.storeAvatar('');
      this.toast.success('Profile picture removed');
    } catch (err) {
      this.toast.error('Could not remove picture', errorMessage(err));
    } finally {
      this.savingPhoto.set(false);
    }
  }

  private async storeAvatar(avatar: string): Promise<void> {
    this.auth.user.set(await this.api.updateMyProfile({ avatar }));
  }

  /** Centre-crop to a 160px square JPEG so the stored picture stays tiny. */
  private async resize(file: File): Promise<string> {
    const bitmap = await createImageBitmap(file);
    const size = 160;
    const side = Math.min(bitmap.width, bitmap.height);
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Your browser cannot process images');
    ctx.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, size, size);
    bitmap.close();
    return canvas.toDataURL('image/jpeg', 0.82);
  }

  protected async savePassword(): Promise<void> {
    if (this.password.invalid) return this.password.markAllAsTouched();
    this.savingPassword.set(true);
    try {
      const v = this.password.getRawValue();
      await this.api.changeMyPassword(v.current, v.next);
      this.password.reset();
      void this.alerts.success('Password changed', 'Use your new password the next time you sign in.');
    } catch (err) {
      this.toast.error('Could not update password', errorMessage(err));
    } finally {
      this.savingPassword.set(false);
    }
  }
}
