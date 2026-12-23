import { CardTableDirective } from '../../shared/card-table.directive';
import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { debounceTime } from 'rxjs';
import { ApiService, EmergencyFilter } from '../../core/api.service';
import { errorMessage } from '../../core/graphql.service';
import { Category, Emergency, EmergencyStatus, SEVERITIES, SEVERITY_LABEL, STATUSES, STATUS_LABEL, Severity } from '../../core/models';
import { RealtimeService } from '../../core/realtime.service';
import { ToastService } from '../../core/toast.service';
import { SeverityBadgeComponent, StatusBadgeComponent } from '../../shared/badges.component';
import { TimeAgoPipe } from '../../shared/format';
import { categoryIcon, IconComponent } from '../../shared/icon.component';
import { IncidentCardComponent } from '../../shared/incident-card.component';
import { EmptyStateComponent, PageHeaderComponent, PagerComponent, SkeletonRowsComponent } from '../../shared/ui.components';

const LIMIT = 20;

@Component({
  selector: 'app-incident-board',
  imports: [CardTableDirective, 
    DatePipe,
    FormsModule,
    IconComponent,
    PageHeaderComponent,
    EmptyStateComponent,
    SkeletonRowsComponent,
    PagerComponent,
    SeverityBadgeComponent,
    StatusBadgeComponent,
    IncidentCardComponent,
    TimeAgoPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header title="Incident board" subtitle="Live view of reported emergencies. New reports appear automatically.">
      <button type="button" class="btn-secondary" (click)="reload()" [disabled]="loading()" [class.is-loading]="loading()"><app-icon name="refresh" class="size-4" /> Refresh</button>
    </app-page-header>

    <!-- Key numbers -->
    <div class="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
      <div class="card card-pad" [class.border-alert-200]="awaiting() > 0">
        <p class="text-sm text-slate-500">Awaiting acknowledgement</p>
        <p class="mt-1 text-3xl font-semibold" [class.text-alert-600]="awaiting() > 0">{{ awaiting() }}</p>
      </div>
      <div class="card card-pad"><p class="text-sm text-slate-500">Active incidents</p><p class="mt-1 text-3xl font-semibold">{{ activeTotal() }}</p></div>
      <div class="card card-pad" [class.border-critical-200]="critical().length > 0"><p class="text-sm text-slate-500">Critical</p><p class="mt-1 text-3xl font-semibold" [class.text-critical-600]="critical().length > 0">{{ critical().length }}</p></div>
      <div class="card card-pad"><p class="text-sm text-slate-500">Needs assignment</p><p class="mt-1 text-3xl font-semibold">{{ unassigned() }}</p></div>
    </div>

    <!-- Critical incidents are always pinned to the top -->
    @if (critical().length) {
      <section class="mb-6" aria-labelledby="crit">
        <h2 id="crit" class="mb-3 flex items-center gap-2 font-semibold text-critical-700"><span class="size-2.5 animate-pulse-ring rounded-full bg-critical-500"></span> Critical incidents</h2>
        <div class="grid gap-3 lg:grid-cols-2">
          @for (e of critical(); track e.id) { <app-incident-card [emergency]="e" /> }
        </div>
      </section>
    }

    <!-- Filters -->
    <section class="card">
      <div class="grid gap-3 border-b border-line p-4 sm:grid-cols-2 lg:grid-cols-[minmax(0,2fr)_repeat(3,minmax(0,1fr))]">
        <div class="relative">
          <app-icon name="search" class="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
          <input class="input pl-9" type="search" placeholder="Search reference, title or place" aria-label="Search incidents" [ngModel]="search()" (ngModelChange)="onSearch($event)" />
        </div>
        <select class="input" aria-label="Category" [ngModel]="categoryId()" (ngModelChange)="set(categoryId, $event)">
          <option value="">All categories</option>
          @for (c of categories(); track c.id) { <option [value]="c.id">{{ c.name }}</option> }
        </select>
        <select class="input" aria-label="Priority" [ngModel]="priority()" (ngModelChange)="set(priority, $event)">
          <option value="">All priorities</option>
          @for (s of severities; track s) { <option [value]="s">{{ severityLabel[s] }}</option> }
        </select>
        <select class="input" aria-label="Status" [ngModel]="status()" (ngModelChange)="set(status, $event)">
          <option value="">All statuses</option>
          @for (s of statuses; track s) { <option [value]="s">{{ statusLabel[s] }}</option> }
        </select>
      </div>
      <div class="flex flex-wrap items-center gap-x-5 gap-y-2 border-b border-line px-4 py-3 text-sm">
        <label class="flex items-center gap-2"><input type="checkbox" class="size-4 accent-brand-700" [ngModel]="activeOnly() && !status()" (ngModelChange)="set(activeOnly, $event)" [disabled]="!!status()" /> Active only</label>
        <label class="flex items-center gap-2 text-slate-600">From <input type="date" class="input !min-h-8 !w-auto !px-2 !py-0" [ngModel]="from()" (ngModelChange)="set(from, $event)" aria-label="From date" /></label>
        <label class="flex items-center gap-2 text-slate-600">To <input type="date" class="input !min-h-8 !w-auto !px-2 !py-0" [ngModel]="to()" (ngModelChange)="set(to, $event)" aria-label="To date" /></label>
        @if (hasFilters()) { <button type="button" class="font-medium text-brand-700 hover:underline" (click)="clear()">Clear filters</button> }
        <span class="ml-auto text-slate-500">{{ total() }} {{ total() === 1 ? 'incident' : 'incidents' }}</span>
      </div>

      @if (loading() && !items().length) {
        <app-skeleton-rows [count]="6" />
      } @else if (error()) {
        <app-empty-state icon="alert" title="Could not load incidents" [message]="error()!"><button type="button" class="btn-secondary" (click)="reload()">Try again</button></app-empty-state>
      } @else if (!items().length) {
        <app-empty-state icon="check-circle" title="No incidents match" message="Try changing or clearing the filters." />
      } @else {
        <div class="table-wrap" [class.opacity-60]="loading()">
          <table class="table">
            <caption class="sr-only">Reported incidents</caption>
            <thead><tr><th scope="col">Priority</th><th scope="col">Incident</th><th scope="col">Status</th><th scope="col" class="hidden md:table-cell">Location</th><th scope="col" class="hidden sm:table-cell">Reported</th></tr></thead>
            <tbody>
              @for (e of items(); track e.id) {
                <tr class="row-link" tabindex="0" (click)="open(e)" (keydown.enter)="open(e)">
                  <td><app-severity-badge [value]="e.priority" /></td>
                  <td>
                    <div class="flex items-center gap-3">
                      <app-icon [name]="icon(e.category?.icon)" class="size-5 text-slate-400" />
                      <div class="min-w-0"><p class="max-w-xs truncate font-medium text-slate-900">{{ e.title }}</p><p class="text-xs text-slate-500">{{ e.reference }} · {{ e.category?.name }}</p></div>
                    </div>
                  </td>
                  <td><app-status-badge [value]="e.status" /></td>
                  <td class="hidden max-w-48 truncate text-slate-600 md:table-cell">{{ e.location?.name ?? e.locationDescription ?? '—' }}</td>
                  <td class="hidden text-slate-600 sm:table-cell" [title]="e.createdAt | date: 'medium'">{{ e.createdAt | timeAgo }}</td>
                </tr>
              }
            </tbody>
          </table>
        </div>
        <app-pager [total]="total()" [limit]="limit" [offset]="offset()" (offsetChange)="offset.set($event); reload()" />
      }
    </section>
  `,
})
export class IncidentBoardComponent {
  private readonly api = inject(ApiService);
  private readonly realtime = inject(RealtimeService);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly limit = LIMIT;
  protected readonly severities = SEVERITIES;
  protected readonly statuses = STATUSES;
  protected readonly severityLabel = SEVERITY_LABEL;
  protected readonly statusLabel = STATUS_LABEL;
  protected readonly icon = categoryIcon;

  protected readonly categories = signal<Category[]>([]);
  protected readonly items = signal<Emergency[]>([]);
  protected readonly total = signal(0);
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly offset = signal(0);

  // Filters
  protected readonly search = signal('');
  protected readonly categoryId = signal('');
  protected readonly priority = signal<Severity | ''>('');
  protected readonly status = signal<EmergencyStatus | ''>('');
  protected readonly activeOnly = signal(true);
  protected readonly from = signal('');
  protected readonly to = signal('');
  protected readonly hasFilters = computed(
    () => !!(this.search() || this.categoryId() || this.priority() || this.status() || this.from() || this.to() || !this.activeOnly()),
  );

  // Summary of everything currently active (independent of the table filters)
  private readonly activeSet = signal<Emergency[]>([]);
  protected readonly activeTotal = signal(0);
  protected readonly critical = computed(() => this.activeSet().filter((e) => e.priority === 'CRITICAL'));
  protected readonly awaiting = computed(() => this.activeSet().filter((e) => e.status === 'REPORTED').length);
  protected readonly unassigned = computed(() => this.activeSet().filter((e) => e.status === 'REPORTED' || e.status === 'ACKNOWLEDGED' || e.status === 'REOPENED').length);

  private searchTimer?: ReturnType<typeof setTimeout>;
  private requestId = 0;

  constructor() {
    void this.api.categories().then((c) => this.categories.set(c)).catch(() => undefined);
    void this.reload();

    // Coalesce bursts of events into one refresh.
    this.realtime.emergency$.pipe(debounceTime(400), takeUntilDestroyed(this.destroyRef)).subscribe(() => void this.reload(false));
    this.realtime.reconnected$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => void this.reload(false));
  }

  protected set<T>(target: { set(v: T): void }, value: T): void {
    target.set(value);
    this.offset.set(0);
    void this.reload();
  }

  protected onSearch(value: string): void {
    this.search.set(value);
    clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => {
      this.offset.set(0);
      void this.reload();
    }, 300);
  }

  protected clear(): void {
    this.search.set('');
    this.categoryId.set('');
    this.priority.set('');
    this.status.set('');
    this.activeOnly.set(true);
    this.from.set('');
    this.to.set('');
    this.offset.set(0);
    void this.reload();
  }

  protected open(e: Emergency): void {
    void this.router.navigate(['/incidents', e.id]);
  }

  protected async reload(showSpinner = true): Promise<void> {
    const request = ++this.requestId;
    if (showSpinner) this.loading.set(true);
    const filter: EmergencyFilter = {
      search: this.search().trim() || undefined,
      categoryId: this.categoryId() || undefined,
      priorities: this.priority() ? [this.priority() as Severity] : undefined,
      statuses: this.status() ? [this.status() as EmergencyStatus] : undefined,
      // A chosen status wins: "Active only" would otherwise hide Resolved and Closed.
      activeOnly: (!this.status() && this.activeOnly()) || undefined,
      from: this.from() ? new Date(`${this.from()}T00:00:00`).toISOString() : undefined,
      to: this.to() ? new Date(`${this.to()}T23:59:59`).toISOString() : undefined,
      limit: LIMIT,
      offset: this.offset(),
    };
    try {
      const [page, active] = await Promise.all([this.api.emergencies(filter), this.api.emergencies({ activeOnly: true, limit: 200 })]);
      if (request !== this.requestId) return; // a newer request superseded this one
      this.items.set(page.items);
      this.total.set(page.total);
      this.activeSet.set(active.items);
      this.activeTotal.set(active.total);
      this.error.set(null);
    } catch (err) {
      if (request !== this.requestId) return;
      this.error.set(errorMessage(err, 'Incidents could not be loaded.'));
      if (this.items().length) this.toast.error('Refresh failed', errorMessage(err));
    } finally {
      if (request === this.requestId) this.loading.set(false);
    }
  }
}
