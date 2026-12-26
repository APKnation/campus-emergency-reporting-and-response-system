import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { AlertService } from '../../core/alert.service';
import { ApiService } from '../../core/api.service';
import { errorMessage } from '../../core/graphql.service';
import { Category, SEVERITIES, SEVERITY_LABEL, Severity } from '../../core/models';
import { ToastService } from '../../core/toast.service';
import { SeverityBadgeComponent } from '../../shared/badges.component';
import { FieldErrorComponent } from '../../shared/field-error.component';
import { categoryIcon, IconComponent } from '../../shared/icon.component';
import { EmptyStateComponent, ModalComponent, PageHeaderComponent } from '../../shared/ui.components';
import { FormFeedbackDirective } from '../../shared/form-feedback.directive';

const ICONS = ['alert', 'fire', 'medical', 'theft', 'accident', 'shield', 'bolt', 'droplet', 'bed', 'bulb', 'wrench', 'broom'];

@Component({
  selector: 'app-categories-admin',
  imports: [ReactiveFormsModule, FormFeedbackDirective, IconComponent, PageHeaderComponent, EmptyStateComponent, ModalComponent, FieldErrorComponent, SeverityBadgeComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header title="Emergency categories" subtitle="Categories shown on the report form, with their default severity.">
      <button type="button" class="btn-primary" (click)="open()"><app-icon name="plus" class="size-4" /> New category</button>
    </app-page-header>
    <section class="card">
      @if (loading()) { <div class="space-y-2 p-4"><div class="skeleton h-12"></div><div class="skeleton h-12"></div></div> }
      @else if (error()) { <app-empty-state icon="alert" title="Could not load categories" [message]="error()!" /> }
      @else if (!items().length) { <app-empty-state icon="sliders" title="No categories" /> }
      @else {
        <ul class="grid grid-cols-1 gap-3 p-3 lg:grid-cols-2 min-[1800px]:grid-cols-3">
          @for (c of items(); track c.id) {
            <li class="min-w-0 rounded-lg border border-line flex items-center gap-3 px-4 py-3" [class.opacity-60]="!c.isActive">
              <span class="flex size-10 items-center justify-center rounded-lg bg-brand-50 text-brand-700"><app-icon [name]="icon(c.icon)" class="size-5" /></span>
              <div class="min-w-0 flex-1"><p class="font-medium">{{ c.name }}{{ c.isActive ? '' : ' (hidden)' }} <span class="badge border border-line text-muted">{{ c.kind === 'FACILITY' ? 'Facility' : 'Emergency' }}</span></p>@if (c.description) { <p class="truncate text-sm text-slate-500">{{ c.description }}</p> }</div>
              <app-severity-badge [value]="c.defaultSeverity" />
              <button type="button" class="btn-ghost btn-sm" (click)="open(c)" [attr.aria-label]="'Edit ' + c.name"><app-icon name="edit" class="size-4" /></button> <button type="button" class="btn-ghost btn-sm btn-ghost-danger" (click)="askDelete(c)" [attr.aria-label]="'Delete ' + c.name"><app-icon name="trash" class="size-4" /></button>
            </li>
          }
        </ul>
      }
    </section>
    <app-modal [open]="dialog()" [title]="editing() ? 'Edit category' : 'New category'" (closed)="dialog.set(false)">
      <form [formGroup]="form" (ngSubmit)="save()" class="space-y-3.5" novalidate>
        <div><label class="label" for="cn">Name</label><input id="cn" class="input" formControlName="name" /><app-field-error [control]="form.controls.name" /></div>
        <div><label class="label" for="cd">Description</label><input id="cd" class="input" formControlName="description" /><app-field-error [control]="form.controls.description" /></div>
        <div class="grid gap-3 sm:grid-cols-2">
          <div><label class="label" for="ci">Icon</label><select id="ci" class="input" formControlName="icon">@for (i of icons; track i) { <option [value]="i">{{ i }}</option> }</select></div>
          <div><label class="label" for="ck">Type</label><select id="ck" class="input" formControlName="kind"><option value="EMERGENCY">Emergency</option><option value="FACILITY">Hostel and facility problem</option></select></div>
          <div><label class="label" for="cs">Default severity</label><select id="cs" class="input" formControlName="defaultSeverity">@for (s of severities; track s) { <option [value]="s">{{ labels[s] }}</option> }</select></div>
        </div>
        <label class="flex items-center gap-2 text-sm"><input type="checkbox" class="size-4 accent-brand-700" formControlName="isActive" /> Show on report form</label>
        <div class="flex justify-end gap-2 pt-2"><button type="button" class="btn-secondary" (click)="dialog.set(false)">Cancel</button><button type="submit" class="btn-primary" [disabled]="saving()" [class.is-loading]="saving()">{{ saving() ? 'Saving…' : 'Save' }}</button></div>
      </form>
    </app-modal>
  `,
})
export class CategoriesAdminComponent {
  private readonly api = inject(ApiService);
  private readonly toast = inject(ToastService);
  private readonly alerts = inject(AlertService);
  protected readonly icon = categoryIcon;
  protected readonly icons = ICONS;
  protected readonly severities = SEVERITIES;
  protected readonly labels = SEVERITY_LABEL;
  protected readonly items = signal<Category[]>([]);
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly dialog = signal(false);
  protected readonly saving = signal(false);
  protected readonly editing = signal<Category | null>(null);
  protected readonly form = inject(FormBuilder).nonNullable.group({
    name: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(60)]],
    description: ['', [Validators.maxLength(300)]],
    icon: ['alert'],
    defaultSeverity: ['MEDIUM' as Severity],
    kind: ['EMERGENCY' as 'EMERGENCY' | 'FACILITY'],
    isActive: [true],
  });

  constructor() {
    void this.load();
  }

  private async load(): Promise<void> {
    try {
      this.items.set(await this.api.adminCategories());
      this.error.set(null);
    } catch (e) {
      this.error.set(errorMessage(e, 'Categories could not be loaded.'));
    } finally {
      this.loading.set(false);
    }
  }

  protected open(c?: Category): void {
    this.editing.set(c ?? null);
    this.form.reset({ name: c?.name ?? '', description: c?.description ?? '', icon: c?.icon ?? 'alert', defaultSeverity: c?.defaultSeverity ?? 'MEDIUM', kind: c?.kind ?? 'EMERGENCY', isActive: c?.isActive ?? true });
    this.dialog.set(true);
  }

  protected async save(): Promise<void> {
    if (this.form.invalid) return this.form.markAllAsTouched();
    this.saving.set(true);
    try {
      const v = this.form.getRawValue();
      await this.api.saveCategory({ id: this.editing()?.id, ...v, name: v.name.trim(), description: v.description.trim() || null });
      this.toast.success('Category saved');
      this.dialog.set(false);
      await this.load();
    } catch (e) {
      this.toast.error('Could not save category', errorMessage(e));
    } finally {
      this.saving.set(false);
    }
  }

  protected async askDelete(c: Category): Promise<void> {
    const ok = await this.alerts.confirm({
      title: `Delete ${c.name}?`,
      text: 'It disappears from the report form. This cannot be undone.',
      confirmText: 'Delete category',
      tone: 'danger',
    });
    if (!ok) return;
    try {
      await this.api.deleteCategory(c.id);
      this.toast.success('Category deleted');
      await this.load();
    } catch (e) {
      this.toast.error('Could not delete', errorMessage(e));
    }
  }
}
