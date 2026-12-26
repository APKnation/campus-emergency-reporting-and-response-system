import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { AlertService } from '../../core/alert.service';
import { ApiService } from '../../core/api.service';
import { errorMessage } from '../../core/graphql.service';
import { Contact } from '../../core/models';
import { ToastService } from '../../core/toast.service';
import { FieldErrorComponent } from '../../shared/field-error.component';
import { IconComponent } from '../../shared/icon.component';
import { EmptyStateComponent, ModalComponent, PageHeaderComponent } from '../../shared/ui.components';
import { FormFeedbackDirective } from '../../shared/form-feedback.directive';
import { contactPhoneValidator } from '../../shared/phone';

@Component({
  selector: 'app-contacts-admin',
  imports: [ReactiveFormsModule, FormFeedbackDirective, IconComponent, PageHeaderComponent, EmptyStateComponent, ModalComponent, FieldErrorComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header title="Emergency contacts" subtitle="Numbers shown on the public contacts page.">
      <button type="button" class="btn-primary" (click)="open()"><app-icon name="plus" class="size-4" /> Add contact</button>
    </app-page-header>
    <section class="card">
      @if (loading()) { <div class="space-y-2 p-4"><div class="skeleton h-12"></div><div class="skeleton h-12"></div></div> }
      @else if (error()) { <app-empty-state icon="alert" title="Could not load contacts" [message]="error()!" /> }
      @else if (!items().length) { <app-empty-state icon="phone" title="No contacts yet" /> }
      @else {
        <ul class="grid grid-cols-1 gap-3 p-3 lg:grid-cols-2 min-[1800px]:grid-cols-3">
          @for (c of items(); track c.id) {
            <li class="min-w-0 rounded-lg border border-line flex items-center gap-3 px-4 py-3" [class.opacity-60]="!c.isActive">
              <span class="flex size-10 items-center justify-center rounded-lg bg-brand-50 text-brand-700"><app-icon name="phone" class="size-5" /></span>
              <div class="min-w-0 flex-1"><p class="font-medium">{{ c.name }}</p><p class="text-sm text-slate-500">{{ c.phone }}{{ c.department ? ' · ' + c.department : '' }}</p></div>
              <button type="button" class="btn-ghost btn-sm" (click)="open(c)" [attr.aria-label]="'Edit ' + c.name"><app-icon name="edit" class="size-4" /></button>
              <button type="button" class="btn-ghost btn-sm btn-ghost-danger" (click)="askDelete(c)" [attr.aria-label]="'Delete ' + c.name"><app-icon name="trash" class="size-4" /></button>
            </li>
          }
        </ul>
      }
    </section>
    <app-modal [open]="dialog()" [title]="editing() ? 'Edit contact' : 'Add contact'" (closed)="dialog.set(false)">
      <form [formGroup]="form" (ngSubmit)="save()" class="space-y-3.5" novalidate>
        <div><label class="label" for="n">Name</label><input id="n" class="input" formControlName="name" /><app-field-error [control]="form.controls.name" /></div>
        <div class="grid gap-3 sm:grid-cols-2">
          <div><label class="label" for="p">Phone</label><input id="p" class="input" type="tel" formControlName="phone" placeholder="+255 700 000 000" /><app-field-error [control]="form.controls.phone" /></div>
          <div><label class="label" for="d">Department</label><input id="d" class="input" formControlName="department" /><app-field-error [control]="form.controls.department" /></div>
        </div>
        <div class="grid gap-3 sm:grid-cols-2">
          <div><label class="label" for="e">Email</label><input id="e" class="input" type="email" formControlName="email" /><app-field-error [control]="form.controls.email" /></div>
          <div><label class="label" for="o">Sort order</label><input id="o" class="input" type="number" formControlName="sortOrder" /><app-field-error [control]="form.controls.sortOrder" /></div>
        </div>
        <label class="flex items-center gap-2 text-sm"><input type="checkbox" class="size-4 accent-brand-700" formControlName="isActive" /> Visible</label>
        <div class="flex justify-end gap-2 pt-2"><button type="button" class="btn-secondary" (click)="dialog.set(false)">Cancel</button><button type="submit" class="btn-primary" [disabled]="saving()" [class.is-loading]="saving()">{{ saving() ? 'Saving…' : 'Save' }}</button></div>
      </form>
    </app-modal>
  `,
})
export class ContactsAdminComponent {
  private readonly api = inject(ApiService);
  private readonly toast = inject(ToastService);
  protected readonly items = signal<Contact[]>([]);
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly dialog = signal(false);
  protected readonly saving = signal(false);
  protected readonly editing = signal<Contact | null>(null);
  private readonly alerts = inject(AlertService);
  protected readonly form = inject(FormBuilder).nonNullable.group({
    name: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(80)]],
    phone: ['', [Validators.required, contactPhoneValidator]],
    department: ['', [Validators.maxLength(120)]],
    email: ['', Validators.email],
    sortOrder: [0, [Validators.min(0)]],
    isActive: [true],
  });

  constructor() {
    void this.load();
  }

  private async load(): Promise<void> {
    try {
      this.items.set(await this.api.adminContacts());
      this.error.set(null);
    } catch (e) {
      this.error.set(errorMessage(e, 'Contacts could not be loaded.'));
    } finally {
      this.loading.set(false);
    }
  }

  protected open(c?: Contact): void {
    this.editing.set(c ?? null);
    this.form.reset({ name: c?.name ?? '', phone: c?.phone ?? '', department: c?.department ?? '', email: c?.email ?? '', sortOrder: c?.sortOrder ?? 0, isActive: c?.isActive ?? true });
    this.dialog.set(true);
  }

  protected async save(): Promise<void> {
    if (this.form.invalid) return this.form.markAllAsTouched();
    this.saving.set(true);
    try {
      const v = this.form.getRawValue();
      await this.api.saveContact({ id: this.editing()?.id, ...v, name: v.name.trim(), department: v.department.trim() || null, email: v.email.trim() || null });
      this.toast.success('Contact saved');
      this.dialog.set(false);
      await this.load();
    } catch (e) {
      this.toast.error('Could not save contact', errorMessage(e));
    } finally {
      this.saving.set(false);
    }
  }

  protected async askDelete(c: Contact): Promise<void> {
    const ok = await this.alerts.confirm({
      title: `Delete ${c.name}?`,
      text: 'People will no longer see this number in the emergency contacts list. This cannot be undone.',
      confirmText: 'Delete contact',
      tone: 'danger',
    });
    if (ok) await this.remove(c);
  }

  protected async remove(c: Contact): Promise<void> {
    this.saving.set(true);
    try {
      await this.api.deleteContact(c.id);
      this.toast.success('Contact deleted');
      await this.load();
    } catch (e) {
      this.toast.error('Could not delete', errorMessage(e));
    } finally {
      this.saving.set(false);
    }
  }
}
