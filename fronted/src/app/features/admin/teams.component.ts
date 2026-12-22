import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { AlertService } from '../../core/alert.service';
import { ApiService } from '../../core/api.service';
import { errorMessage } from '../../core/graphql.service';
import { Team } from '../../core/models';
import { ToastService } from '../../core/toast.service';
import { FieldErrorComponent } from '../../shared/field-error.component';
import { IconComponent } from '../../shared/icon.component';
import { EmptyStateComponent, ModalComponent, PageHeaderComponent } from '../../shared/ui.components';
import { FormFeedbackDirective } from '../../shared/form-feedback.directive';

@Component({
  selector: 'app-teams-admin',
  imports: [ReactiveFormsModule, FormFeedbackDirective, IconComponent, PageHeaderComponent, EmptyStateComponent, ModalComponent, FieldErrorComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header title="Response teams" subtitle="Group officers into teams. Add members from the Users page.">
      <button type="button" class="btn-primary" (click)="open()"><app-icon name="plus" class="size-4" /> New team</button>
    </app-page-header>
    @if (loading()) { <div class="grid gap-3 sm:grid-cols-2"><div class="skeleton h-28"></div><div class="skeleton h-28"></div></div> }
    @else if (error()) { <div class="card"><app-empty-state icon="alert" title="Could not load teams" [message]="error()!" /></div> }
    @else if (!items().length) { <div class="card"><app-empty-state icon="users" title="No teams yet" message="Create a team, then assign officers to it." /></div> }
    @else {
      <ul class="grid gap-3 sm:grid-cols-2">
        @for (t of items(); track t.id) {
          <li class="card card-pad" [class.opacity-70]="!t.isActive">
            <div class="flex items-start justify-between gap-3">
              <div class="min-w-0"><h2 class="font-semibold">{{ t.name }}</h2>@if (t.description) { <p class="text-sm text-slate-500">{{ t.description }}</p> }</div>
              <button type="button" class="btn-ghost btn-sm" (click)="open(t)" [attr.aria-label]="'Edit ' + t.name"><app-icon name="edit" class="size-4" /></button> <button type="button" class="btn-ghost btn-sm btn-ghost-danger" (click)="askDelete(t)" [attr.aria-label]="'Delete ' + t.name"><app-icon name="trash" class="size-4" /></button>
            </div>
            <p class="mt-3 text-sm text-slate-600">{{ t.members?.length ?? 0 }} members{{ t.isActive ? '' : ' · inactive' }}</p>
            @if (t.members?.length) { <p class="mt-1 text-sm text-slate-500">{{ names(t) }}</p> }
          </li>
        }
      </ul>
    }
    <app-modal [open]="dialog()" [title]="editing() ? 'Edit team' : 'New team'" (closed)="dialog.set(false)">
      <form [formGroup]="form" (ngSubmit)="save()" class="space-y-3.5" novalidate>
        <div><label class="label" for="tn">Name</label><input id="tn" class="input" formControlName="name" /><app-field-error [control]="form.controls.name" /></div>
        <div><label class="label" for="td">Description</label><textarea id="td" class="input" formControlName="description"></textarea><app-field-error [control]="form.controls.description" /></div>
        <label class="flex items-center gap-2 text-sm"><input type="checkbox" class="size-4 accent-brand-700" formControlName="isActive" /> Team is active</label>
        <div class="flex justify-end gap-2 pt-2"><button type="button" class="btn-secondary" (click)="dialog.set(false)">Cancel</button><button type="submit" class="btn-primary" [disabled]="saving()" [class.is-loading]="saving()">{{ saving() ? 'Saving…' : 'Save' }}</button></div>
      </form>
    </app-modal>
  `,
})
export class TeamsAdminComponent {
  private readonly api = inject(ApiService);
  private readonly toast = inject(ToastService);
  private readonly alerts = inject(AlertService);
  protected readonly items = signal<Team[]>([]);
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly dialog = signal(false);
  protected readonly editing = signal<Team | null>(null);
  protected readonly saving = signal(false);
  protected readonly form = inject(FormBuilder).nonNullable.group({
    name: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(80)]],
    description: ['', [Validators.maxLength(500)]],
    isActive: [true],
  });

  constructor() {
    void this.load();
  }

  protected names(t: Team): string {
    return (t.members ?? []).map((m) => m.fullName).join(', ');
  }

  private async load(): Promise<void> {
    try {
      this.items.set(await this.api.teams());
      this.error.set(null);
    } catch (e) {
      this.error.set(errorMessage(e, 'Teams could not be loaded.'));
    } finally {
      this.loading.set(false);
    }
  }

  protected open(t?: Team): void {
    this.editing.set(t ?? null);
    this.form.reset({ name: t?.name ?? '', description: t?.description ?? '', isActive: t?.isActive ?? true });
    this.dialog.set(true);
  }

  protected async save(): Promise<void> {
    if (this.form.invalid) return this.form.markAllAsTouched();
    this.saving.set(true);
    try {
      const v = this.form.getRawValue();
      await this.api.saveTeam({ id: this.editing()?.id, name: v.name.trim(), description: v.description.trim() || undefined, isActive: v.isActive });
      this.toast.success('Team saved');
      this.dialog.set(false);
      await this.load();
    } catch (e) {
      this.toast.error('Could not save team', errorMessage(e));
    } finally {
      this.saving.set(false);
    }
  }

  protected async askDelete(t: Team): Promise<void> {
    const ok = await this.alerts.confirm({
      title: `Delete ${t.name}?`,
      text: 'Its members stay, without a team. This cannot be undone.',
      confirmText: 'Delete team',
      tone: 'danger',
    });
    if (!ok) return;
    try {
      await this.api.deleteTeam(t.id);
      this.toast.success('Team deleted');
      await this.load();
    } catch (e) {
      this.toast.error('Could not delete', errorMessage(e));
    }
  }
}
