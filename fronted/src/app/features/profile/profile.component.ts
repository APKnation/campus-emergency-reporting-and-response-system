import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ApiService } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import { errorMessage } from '../../core/graphql.service';
import { ROLE_LABEL } from '../../core/models';
import { ToastService } from '../../core/toast.service';
import { FieldErrorComponent } from '../../shared/field-error.component';
import { initials } from '../../shared/format';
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
        <div class="flex items-center gap-4">
          @if (auth.user()?.avatar; as pic) {
            <img [src]="pic" alt="Your profile picture" class="size-20 rounded-full border border-line object-cover" />
          } @else {
            <span class="flex size-20 items-center justify-center rounded-full bg-brand-100 text-2xl font-semibold text-ink">{{ initialsOf() }}</span>
          }
          <div class="space-y-2">
            <div class="flex flex-wrap gap-2">
              <label class="btn-secondary btn-sm cursor-pointer" [class.opacity-50]="savingPhoto()">
                {{ auth.user()?.avatar ? 'Change photo' : 'Upload photo' }}
                <input type="file" class="sr-only" accept="image/jpeg,image/png,image/webp" [disabled]="savingPhoto()" (change)="onPhoto($event)" />
              </label>
              <label class="btn-ghost btn-sm cursor-pointer" [class.opacity-50]="savingPhoto()">
                Take photo
                <input type="file" class="sr-only" accept="image/*" capture="user" [disabled]="savingPhoto()" (change)="onPhoto($event)" />
              </label>
              @if (auth.user()?.avatar) {
                <button type="button" class="btn-ghost btn-sm" [disabled]="savingPhoto()" (click)="removePhoto()">Remove</button>
              }
            </div>
            <p class="hint">JPG, PNG or WebP. It is resized automatically.</p>
          </div>
        </div>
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
  protected readonly savingPhoto = signal(false);
  protected initialsOf(): string {
    return initials(this.auth.user()?.fullName ?? '');
  }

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
      this.toast.success('Password updated');
    } catch (err) {
      this.toast.error('Could not update password', errorMessage(err));
    } finally {
      this.savingPassword.set(false);
    }
  }
}
