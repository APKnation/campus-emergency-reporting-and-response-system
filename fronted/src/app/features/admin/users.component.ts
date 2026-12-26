import { CardTableDirective } from '../../shared/card-table.directive';
import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormBuilder, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { AlertService } from '../../core/alert.service';
import { ApiService } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import { errorMessage } from '../../core/graphql.service';
import { ROLES, ROLE_LABEL, Role, Team, User } from '../../core/models';
import { ToastService } from '../../core/toast.service';
import { FieldErrorComponent } from '../../shared/field-error.component';
import { initials } from '../../shared/format';
import { IconComponent } from '../../shared/icon.component';
import { EmptyStateComponent, ModalComponent, PageHeaderComponent, PagerComponent, SkeletonRowsComponent } from '../../shared/ui.components';
import { FormFeedbackDirective } from '../../shared/form-feedback.directive';
import { PASSWORD_HINT, PASSWORD_PLACEHOLDER, passwordValidator } from '../../shared/password';

const LIMIT = 20;

import { PasswordToggleComponent } from '../../shared/password-toggle.component';

@Component({
  selector: 'app-users-admin',
  imports: [PasswordToggleComponent, CardTableDirective, DatePipe, FormsModule, ReactiveFormsModule, FormFeedbackDirective, IconComponent, PageHeaderComponent, EmptyStateComponent, SkeletonRowsComponent, PagerComponent, ModalComponent, FieldErrorComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header title="Users" subtitle="Manage accounts, roles and team membership.">
      <button type="button" class="btn-primary" (click)="openCreate()"><app-icon name="plus" class="size-4" /> Add user</button>
    </app-page-header>
    <section class="card">
      <div class="grid gap-3 border-b border-line p-4 sm:grid-cols-[minmax(0,2fr)_1fr_1fr]">
        <input class="input" type="search" placeholder="Search name or email" aria-label="Search users" [ngModel]="search()" (ngModelChange)="onSearch($event)" />
        <select class="input" aria-label="Role" [ngModel]="role()" (ngModelChange)="role.set($event); reset()"><option value="">All roles</option>@for (r of roles; track r) { <option [value]="r">{{ labels[r] }}</option> }</select>
        <select class="input" aria-label="Status" [ngModel]="active()" (ngModelChange)="active.set($event); reset()"><option value="">Any status</option><option value="true">Active</option><option value="false">Disabled</option></select>
      </div>
      @if (loading()) { <app-skeleton-rows [count]="6" /> }
      @else if (error()) { <app-empty-state icon="alert" title="Could not load users" [message]="error()!"><button class="btn-secondary" type="button" (click)="load()">Try again</button></app-empty-state> }
      @else if (!items().length) { <app-empty-state icon="users" title="No users found" /> }
      @else {
        <div class="table-wrap"><table class="table"><caption class="sr-only">Users</caption>
          <thead><tr><th scope="col">User</th><th scope="col">Role</th><th scope="col" class="hidden 2xl:table-cell">Team</th><th scope="col">Location</th><th scope="col" class="hidden 2xl:table-cell">Last sign-in</th><th scope="col">Status</th><th scope="col"><span class="sr-only">Actions</span></th></tr></thead>
          <tbody>
            @for (u of items(); track u.id) {
              <tr>
                <td><div class="flex items-center gap-3"><span class="flex size-9 shrink-0 items-center justify-center rounded-full bg-brand-100 text-xs font-semibold text-brand-800">{{ ini(u.fullName) }}</span><div class="min-w-0"><p class="truncate font-medium">{{ u.fullName }}</p><p class="truncate text-xs text-slate-500">{{ u.email }}</p></div></div></td>
                <td>{{ labels[u.role] }}</td>
                <td class="hidden 2xl:table-cell">{{ u.team?.name ?? '—' }}</td>
                <td class="max-w-44">
                  @if (u.latitude != null && u.longitude != null) {
                    <p class="truncate text-sm" [title]="u.locationName ?? ''">{{ u.locationName ?? 'Pinned on map' }}</p>
                    <a class="text-xs text-brand-700 hover:underline" target="_blank" rel="noopener" [href]="'https://www.openstreetmap.org/?mlat=' + u.latitude + '&mlon=' + u.longitude + '#map=16/' + u.latitude + '/' + u.longitude">map</a>
                  } @else { <span class="text-slate-400">Not set</span> }
                </td>
                <td class="hidden text-slate-600 2xl:table-cell">{{ u.lastLoginAt ? (u.lastLoginAt | date: 'medium') : 'Never' }}</td>
                <td><span class="badge" [class]="u.isActive ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'">{{ u.isActive ? 'Active' : 'Disabled' }}</span></td>
                <td class="text-right"><button type="button" class="btn-ghost btn-sm" (click)="openEdit(u)" [attr.aria-label]="'Edit ' + u.fullName"><app-icon name="edit" class="size-4" /> Edit</button> @if (u.id !== myId()) { <button type="button" class="btn-ghost btn-sm btn-ghost-danger" (click)="askDelete(u)" [attr.aria-label]="'Delete ' + u.fullName"><app-icon name="trash" class="size-4" /></button> }</td>
              </tr>
            }
          </tbody></table></div>
        <app-pager [total]="total()" [limit]="limit" [offset]="offset()" (offsetChange)="offset.set($event); load()" />
      }
    </section>

    <app-modal [open]="mode() === 'create'" title="Add user" (closed)="mode.set(null)">
      <form [formGroup]="createForm" (ngSubmit)="create()" class="space-y-3.5" novalidate>
        <div><label class="label" for="cn">Full name</label><input id="cn" class="input" formControlName="fullName" /><app-field-error [control]="createForm.controls.fullName" /></div>
        <div><label class="label" for="ce">Email</label><input id="ce" class="input" type="email" formControlName="email" /><app-field-error [control]="createForm.controls.email" /></div>
        <div><label class="label" for="cpw">Temporary password</label><div class="relative"><input #pw1 id="cpw" class="input pr-11" type="password" formControlName="password" autocomplete="new-password" [placeholder]="passwordPlaceholder" /><app-password-toggle [field]="pw1" /></div><p class="hint">{{ passwordHint }}</p><app-field-error [control]="createForm.controls.password" /></div>
        <div class="grid gap-3 sm:grid-cols-2">
          <div><label class="label" for="cr">Role</label><select id="cr" class="input" formControlName="role">@for (r of roles; track r) { <option [value]="r">{{ labels[r] }}</option> }</select></div>
          <div><label class="label" for="ct">Team</label><select id="ct" class="input" formControlName="teamId"><option value="">No team</option>@for (t of teams(); track t.id) { <option [value]="t.id">{{ t.name }}</option> }</select></div>
        </div>
        <div class="flex justify-end gap-2 pt-2"><button type="button" class="btn-secondary" (click)="mode.set(null)">Cancel</button><button type="submit" class="btn-primary" [disabled]="saving()" [class.is-loading]="saving()">{{ saving() ? 'Creating account…' : 'Create user' }}</button></div>
      </form>
    </app-modal>

    <app-modal [open]="mode() === 'edit'" [title]="'Edit ' + (editing()?.fullName ?? '')" (closed)="mode.set(null)">
      <form [formGroup]="editForm" (ngSubmit)="saveEdit()" class="space-y-3.5" novalidate>
        <div><label class="label" for="en">Full name</label><input id="en" class="input" formControlName="fullName" /><app-field-error [control]="editForm.controls.fullName" /></div>
        <div class="grid gap-3 sm:grid-cols-2">
          <div><label class="label" for="er">Role</label><select id="er" class="input" formControlName="role">@for (r of roles; track r) { <option [value]="r">{{ labels[r] }}</option> }</select></div>
          <div><label class="label" for="et">Team</label><select id="et" class="input" formControlName="teamId"><option value="">No team</option>@for (t of teams(); track t.id) { <option [value]="t.id">{{ t.name }}</option> }</select></div>
        </div>
        <label class="flex items-center gap-2 text-sm"><input type="checkbox" class="size-4 accent-brand-700" formControlName="isActive" /> Account is active</label>
        <div class="flex justify-end gap-2 pt-2"><button type="button" class="btn-secondary" (click)="mode.set(null)">Cancel</button><button type="submit" class="btn-primary" [disabled]="saving()" [class.is-loading]="saving()">{{ saving() ? 'Saving…' : 'Save' }}</button></div>
      </form>
    </app-modal>
  `,
})
export class UsersAdminComponent {
  private readonly api = inject(ApiService);
  private readonly toast = inject(ToastService);
  private readonly alerts = inject(AlertService);
  private readonly auth = inject(AuthService);
  protected readonly myId = () => this.auth.user()?.id;
  private readonly fb = inject(FormBuilder).nonNullable;
  protected readonly passwordHint = PASSWORD_HINT;
  protected readonly passwordPlaceholder = PASSWORD_PLACEHOLDER;
  protected readonly limit = LIMIT;
  protected readonly roles = ROLES;
  protected readonly labels = ROLE_LABEL;
  protected readonly ini = initials;
  protected readonly items = signal<User[]>([]);
  protected readonly teams = signal<Team[]>([]);
  protected readonly total = signal(0);
  protected readonly offset = signal(0);
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly saving = signal(false);
  protected readonly search = signal('');
  protected readonly role = signal<Role | ''>('');
  protected readonly active = signal('');
  protected readonly mode = signal<'create' | 'edit' | null>(null);
  protected readonly editing = signal<User | null>(null);
  private timer?: ReturnType<typeof setTimeout>;
  private seq = 0;

  protected readonly createForm = this.fb.group({
    fullName: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(120)]],
    email: ['', [Validators.required, Validators.email]],
    password: ['', [Validators.required, passwordValidator]],
    role: ['STUDENT' as Role],
    teamId: [''],
  });
  protected readonly editForm = this.fb.group({
    fullName: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(120)]],
    role: ['STUDENT' as Role],
    teamId: [''],
    isActive: [true],
  });
  protected readonly teamsActive = computed(() => this.teams());

  constructor() {
    void this.api.teams().then((t) => this.teams.set(t.filter((x) => x.isActive))).catch(() => undefined);
    void this.load();
  }

  protected onSearch(v: string): void {
    this.search.set(v);
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.reset(), 300);
  }

  protected reset(): void {
    this.offset.set(0);
    void this.load();
  }

  protected async load(): Promise<void> {
    const n = ++this.seq;
    this.loading.set(true);
    try {
      const page = await this.api.users({
        search: this.search().trim() || undefined,
        role: this.role() || undefined,
        isActive: this.active() ? this.active() === 'true' : undefined,
        limit: LIMIT,
        offset: this.offset(),
      });
      if (n !== this.seq) return;
      this.items.set(page.items);
      this.total.set(page.total);
      this.error.set(null);
    } catch (e) {
      if (n === this.seq) this.error.set(errorMessage(e, 'Users could not be loaded.'));
    } finally {
      if (n === this.seq) this.loading.set(false);
    }
  }

  protected openCreate(): void {
    this.createForm.reset({ fullName: '', email: '', password: '', role: 'STUDENT', teamId: '' });
    this.mode.set('create');
  }

  protected openEdit(u: User): void {
    this.editing.set(u);
    this.editForm.reset({ fullName: u.fullName, role: u.role, teamId: u.teamId ?? '', isActive: u.isActive });
    this.mode.set('edit');
  }

  protected async create(): Promise<void> {
    if (this.createForm.invalid) return this.createForm.markAllAsTouched();
    this.saving.set(true);
    try {
      const v = this.createForm.getRawValue();
      await this.api.adminCreateUser({ ...v, teamId: v.teamId || undefined });
      this.toast.success('User created');
      this.mode.set(null);
      await this.load();
    } catch (e) {
      this.toast.error('Could not create user', errorMessage(e));
    } finally {
      this.saving.set(false);
    }
  }

  protected async saveEdit(): Promise<void> {
    const u = this.editing();
    if (!u || this.editForm.invalid) return this.editForm.markAllAsTouched();
    this.saving.set(true);
    try {
      const v = this.editForm.getRawValue();
      await this.api.adminUpdateUser({ id: u.id, fullName: v.fullName.trim(), role: v.role, isActive: v.isActive, teamId: v.teamId || undefined });
      this.toast.success('User updated');
      this.mode.set(null);
      await this.load();
    } catch (e) {
      this.toast.error('Could not update user', errorMessage(e));
    } finally {
      this.saving.set(false);
    }
  }

  protected async askDelete(u: User): Promise<void> {
    const ok = await this.alerts.confirm({
      title: `Delete ${u.fullName}?`,
      text: 'The account and its sign-in history are removed. This cannot be undone.',
      confirmText: 'Delete user',
      tone: 'danger',
    });
    if (!ok) return;
    try {
      await this.api.adminDeleteUser(u.id);
      this.toast.success('User deleted');
      await this.load();
    } catch (e) {
      this.toast.error('Could not delete', errorMessage(e));
    }
  }
}
