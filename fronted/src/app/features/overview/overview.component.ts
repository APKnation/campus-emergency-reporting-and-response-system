import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { debounceTime } from 'rxjs';
import { ApiService } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import { errorMessage } from '../../core/graphql.service';
import { Analytics, Emergency, EmergencyStatus, PlatformStats } from '../../core/models';
import { RealtimeService } from '../../core/realtime.service';
import { SeverityBadgeComponent, StatusBadgeComponent } from '../../shared/badges.component';
import { DurationPipe, TimeAgoPipe } from '../../shared/format';
import { IconComponent } from '../../shared/icon.component';
import { EmptyStateComponent, PageHeaderComponent } from '../../shared/ui.components';

const DAY = 864e5;
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; // local calendar date, not UTC
const PRIORITY_RANK: Record<string, number> = { CRITICAL: 0, HIGH: 1, MEDIUM: 2, LOW: 3 };

interface QuickLink {
  label: string;
  hint: string;
  icon: string;
  to: string;
}

/** Desk overview for administrators and coordinators: what needs action now, and how the response is going. */
@Component({
  selector: 'app-overview',
  imports: [RouterLink, IconComponent, PageHeaderComponent, EmptyStateComponent, SeverityBadgeComponent, StatusBadgeComponent, TimeAgoPipe, DurationPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header [title]="'Welcome back, ' + firstName()" subtitle="All-time totals and the last 30 days, updated live.">
      <a routerLink="/incidents" class="btn-primary">Open incident board</a>
      <a routerLink="/analytics" class="btn-secondary">Full analytics</a>
    </app-page-header>

    @if (error()) {
      <div class="mb-4 flex flex-wrap items-center gap-3 rounded-xl border border-alert-200 bg-alert-50 p-4 text-sm text-alert-700" role="alert">
        <app-icon name="alert" class="size-5 shrink-0" />
        <p class="min-w-0 flex-1">Some figures could not be loaded: {{ error() }}</p>
        <button type="button" class="btn-secondary btn-sm" (click)="load()">Try again</button>
      </div>
    }
    @if (true) {
      <section class="mb-6" aria-labelledby="all-time-heading">
        <h2 id="all-time-heading" class="mb-3 text-lg">All reports since the beginning</h2>
        <div class="grid grid-cols-2 gap-4 lg:grid-cols-4">
          @for (c of allTime(); track c.label) {
            <a routerLink="/incidents" class="card card-pad block">
              <p class="text-sm text-muted">{{ c.label }}</p>
              <p class="mt-2 text-4xl leading-none font-bold text-brand-700">{{ c.value ?? '–' }}</p>
              <p class="mt-3 text-xs text-muted">{{ c.hint }}</p>
            </a>
          }
        </div>
      </section>

      <h2 class="mb-3 text-lg">Last 30 days</h2>
      <!-- Key numbers -->
      <section class="grid grid-cols-2 gap-4 lg:grid-cols-4" aria-label="Key numbers">
        <a routerLink="/incidents" class="block rounded-xl bg-brand-700 p-5 text-white shadow-[0_5px_27px_rgba(0,0,0,0.08)] transition-colors hover:bg-brand-800 sm:p-6">
          <p class="text-sm text-white/80">New reports</p>
          <p class="mt-2 text-4xl leading-none font-bold">{{ newCount() ?? '–' }}</p>
          <p class="mt-3 text-xs text-white/75">Reported, not yet acknowledged</p>
        </a>
        <div class="card card-pad">
          <p class="text-sm text-muted">Active now</p>
          <p class="mt-2 text-4xl leading-none font-bold text-brand-700">{{ data()?.active ?? '–' }}</p>
          <p class="mt-3 text-xs text-muted">Being handled</p>
        </div>
        <div class="card card-pad">
          <p class="text-sm text-muted">Resolved</p>
          <p class="mt-2 text-4xl leading-none font-bold text-brand-700">{{ data()?.resolved ?? '–' }}</p>
          <p class="mt-3 text-xs text-muted">of {{ data()?.total ?? '–' }} reported</p>
        </div>
        <div class="card card-pad">
          <p class="text-sm text-muted">Average response</p>
          <p class="mt-2 text-4xl leading-none font-bold text-brand-700">{{ data()?.avgAcknowledgeSeconds | duration }}</p>
          <p class="mt-3 text-xs text-muted">Time to acknowledge</p>
        </div>
      </section>

      @if (isAdmin()) {
        <section class="mt-4 grid gap-4 sm:grid-cols-2" aria-label="Platform">
          <a routerLink="/admin/users" class="card card-pad block">
            <p class="text-sm text-muted">Accounts</p>
            <p class="mt-2 text-4xl leading-none font-bold text-brand-700">{{ platform()?.totalUsers ?? '–' }}</p>
            <p class="mt-3 text-xs text-muted">{{ platform()?.newUsers7d ?? '–' }} new this week</p>
          </a>
          <a routerLink="/admin/users" class="card card-pad block">
            <p class="text-sm text-muted">Active accounts</p>
            <p class="mt-2 text-4xl leading-none font-bold text-brand-700">{{ platform()?.activeUsers ?? '–' }}</p>
            <p class="mt-3 text-xs text-muted">{{ platform()?.inactiveUsers ?? '–' }} deactivated</p>
          </a>
        </section>
      }

      <div class="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <!-- Needs attention -->
        <section class="card overflow-hidden" aria-label="Active incidents">
          <div class="flex items-center justify-between px-5 pt-5 pb-3 sm:px-6">
            <div>
              <h2 class="text-lg">Needs attention</h2>
              <p class="text-sm text-muted">Most urgent open incidents first</p>
            </div>
            <a routerLink="/incidents" class="text-sm font-medium text-brand-700 hover:underline">View all</a>
          </div>
          @if (!loaded()) {
            <div class="space-y-3 p-5"><div class="skeleton h-14"></div><div class="skeleton h-14"></div><div class="skeleton h-14"></div></div>
          } @else if (!urgent().length) {
            <app-empty-state icon="check-circle" title="All clear" message="There are no open incidents right now." />
          } @else {
            <ul class="divide-y divide-line">
              @for (e of urgent(); track e.id) {
                <li>
                  <a [routerLink]="['/incidents', e.id]" class="flex items-center gap-4 px-5 py-4 transition-colors hover:bg-brand-50/60 sm:px-6">
                    <span class="min-w-0 flex-1">
                      <span class="block truncate font-semibold">{{ e.title }}</span>
                      <span class="mt-0.5 block truncate text-[13px] text-muted">{{ e.reference }} · {{ e.location?.name ?? e.locationDescription ?? 'Pinned on map' }} · {{ e.createdAt | timeAgo }}</span>
                    </span>
                    <span class="hidden items-center gap-1.5 sm:flex"><app-severity-badge [value]="e.priority" /><app-status-badge [value]="e.status" /></span>
                    <app-icon name="chevron-right" class="size-4 shrink-0 text-slate-300" />
                  </a>
                </li>
              }
            </ul>
          }
        </section>

        <!-- Side column -->
        <div class="space-y-6">
          <section class="card card-pad" aria-label="Incidents per day">
            <h2 class="text-lg">Incidents per day</h2>
            @if (data()?.trend?.length) {
              <div class="mt-5 flex h-32 items-end gap-1" role="img" [attr.aria-label]="'Incidents per day, peak ' + peak()">
                @for (t of data()!.trend; track t.date; let last = $last) {
                  <div class="flex h-full min-w-1 flex-1 items-end" [title]="t.date + ': ' + t.count">
                    <div class="w-full rounded-t-full" [class]="last ? 'bg-accent-500' : 'bg-brand-200'" [style.height.%]="Math.max(4, (t.count / peak()) * 100)"></div>
                  </div>
                }
              </div>
              <div class="mt-2 flex justify-between text-xs text-muted"><span>{{ data()!.trend[0].date }}</span><span>Today</span></div>
            } @else {
              <p class="mt-3 text-sm text-muted">{{ loaded() ? 'No incidents in this period.' : 'Loading…' }}</p>
            }
          </section>

          <section class="card card-pad" aria-label="Response times">
            <h2 class="text-lg">Response times</h2>
            <dl class="mt-4 divide-y divide-line text-sm">
              <div class="flex justify-between py-2.5"><dt class="text-muted">To acknowledge</dt><dd class="font-semibold">{{ data()?.avgAcknowledgeSeconds | duration }}</dd></div>
              <div class="flex justify-between py-2.5"><dt class="text-muted">To arrive</dt><dd class="font-semibold">{{ data()?.avgArrivalSeconds | duration }}</dd></div>
              <div class="flex justify-between py-2.5"><dt class="text-muted">To resolve</dt><dd class="font-semibold">{{ data()?.avgResolutionSeconds | duration }}</dd></div>
            </dl>
          </section>
        </div>
      </div>

      <div class="mt-6 grid gap-6 lg:grid-cols-3">
        <section class="card card-pad" aria-label="By category">
          <h2 class="text-lg">By category</h2>
          <div class="mt-4 space-y-3.5">
            @for (i of data()?.byCategory ?? []; track i.label) {
              <div>
                <div class="mb-1.5 flex justify-between text-sm"><span>{{ i.label }}</span><span class="font-semibold">{{ i.count }}</span></div>
                <div class="h-2 rounded-full bg-brand-50"><div class="h-2 rounded-full bg-brand-700" [style.width.%]="(i.count / categoryMax()) * 100"></div></div>
              </div>
            } @empty { <p class="text-sm text-muted">{{ loaded() ? 'No data yet.' : 'Loading…' }}</p> }
          </div>
        </section>

        <section class="card card-pad" aria-label="Hotspots">
          <h2 class="text-lg">Hotspots</h2>
          <ol class="mt-4 space-y-3.5">
            @for (h of hotspots(); track h.name; let n = $index) {
              <li class="flex items-center gap-3 text-sm">
                <span class="flex size-7 shrink-0 items-center justify-center rounded-full bg-brand-50 text-xs font-semibold text-brand-700">{{ n + 1 }}</span>
                <span class="min-w-0 flex-1 truncate">{{ h.name }}</span>
                <span class="font-semibold">{{ h.count }}</span>
              </li>
            } @empty { <li class="text-sm text-muted">{{ loaded() ? 'No data yet.' : 'Loading…' }}</li> }
          </ol>
        </section>

        <section class="card card-pad" aria-label="Shortcuts">
          <h2 class="text-lg">Shortcuts</h2>
          <ul class="mt-3 -mx-2">
            @for (l of links(); track l.to) {
              <li>
                <a [routerLink]="l.to" class="flex items-center gap-3 rounded-xl px-2 py-2.5 transition-colors hover:bg-brand-50">
                  <span class="flex size-9 shrink-0 items-center justify-center rounded-full bg-brand-50 text-brand-700"><app-icon [name]="l.icon" class="size-[18px]" /></span>
                  <span class="min-w-0 flex-1"><span class="block text-sm font-semibold">{{ l.label }}</span><span class="block truncate text-xs text-muted">{{ l.hint }}</span></span>
                </a>
              </li>
            }
          </ul>
        </section>
      </div>
    }
  `,
})
export class OverviewComponent {
  private readonly api = inject(ApiService);
  private readonly auth = inject(AuthService);
  private readonly realtime = inject(RealtimeService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly Math = Math;
  protected readonly data = signal<Analytics | null>(null);
  protected readonly platform = signal<PlatformStats | null>(null);
  private readonly open = signal<Emergency[]>([]);
  protected readonly newCount = signal<number | null>(null);
  private readonly totals = signal<{ label: EmergencyStatus; count: number }[] | null>(null);
  protected readonly allTime = computed(() => {
    const rows = this.totals();
    const sum = (...statuses: EmergencyStatus[]) =>
      rows ? rows.filter((r) => !statuses.length || statuses.includes(r.label)).reduce((n, r) => n + r.count, 0) : null;
    return [
      { label: 'Total reports', value: sum(), hint: 'Every incident ever filed' },
      { label: 'Waiting', value: sum('REPORTED'), hint: 'Not yet acknowledged' },
      { label: 'Being handled', value: sum('ACKNOWLEDGED', 'ASSIGNED', 'IN_PROGRESS', 'REOPENED'), hint: 'Including reopened' },
      { label: 'Solved', value: sum('RESOLVED', 'CLOSED'), hint: 'Resolved or closed' },
    ];
  });
  protected readonly loaded = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly isAdmin = computed(() => this.auth.hasRole('ADMIN'));
  protected readonly firstName = computed(() => this.auth.user()?.fullName.split(' ')[0] ?? '');
  protected readonly peak = computed(() => Math.max(1, ...(this.data()?.trend.map((t) => t.count) ?? [1])));
  protected readonly categoryMax = computed(() => Math.max(1, ...(this.data()?.byCategory.map((c) => c.count) ?? [1])));
  protected readonly hotspots = computed(() => (this.data()?.hotspots ?? []).slice(0, 5));
  protected readonly urgent = computed(() =>
    [...this.open()]
      .sort((a, b) => (PRIORITY_RANK[a.priority] ?? 9) - (PRIORITY_RANK[b.priority] ?? 9) || +new Date(a.createdAt) - +new Date(b.createdAt))
      .slice(0, 6),
  );
  protected readonly links = computed<QuickLink[]>(() => {
    const list: QuickLink[] = [
      { label: 'Broadcast alert', hint: 'Warn everyone on campus', icon: 'megaphone', to: '/broadcast' },
      { label: 'Campus map', hint: 'Incidents and locations', icon: 'map', to: '/map' },
    ];
    if (this.auth.hasRole('ADMIN')) {
      list.push(
        { label: 'Users', hint: 'Accounts and roles', icon: 'users', to: '/admin/users' },
        { label: 'Response teams', hint: 'Officers and teams', icon: 'shield', to: '/admin/teams' },
        { label: 'Campus locations', hint: 'Colleges and blocks', icon: 'building', to: '/admin/locations' },
      );
    }
    return list;
  });

  constructor() {
    void this.load();
    this.realtime.emergency$.pipe(debounceTime(600), takeUntilDestroyed(this.destroyRef)).subscribe(() => void this.load());
  }

  protected async load(): Promise<void> {
    this.error.set(null);
    if (this.isAdmin()) {
      void this.api.platformStats().then((s) => this.platform.set(s)).catch((err) => this.error.set(errorMessage(err)));
    }
    void this.api.incidentTotals().then((t) => this.totals.set(t)).catch((err) => this.error.set(errorMessage(err)));
    try {
      const to = new Date();
      const range = { from: new Date(Date.now() - 30 * DAY).toISOString(), to: new Date(`${iso(to)}T23:59:59`).toISOString() };
      // Each part loads on its own, so one failing query never blanks the rest of the page.
      const [analytics, page, fresh] = await Promise.allSettled([
        this.api.analytics(range),
        this.api.emergencies({ activeOnly: true, limit: 50 }),
        this.api.emergencies({ statuses: ['REPORTED'], limit: 1 }),
      ]);
      if (analytics.status === 'fulfilled') this.data.set(analytics.value);
      if (page.status === 'fulfilled') this.open.set(page.value.items);
      if (fresh.status === 'fulfilled') this.newCount.set(fresh.value.total);
      const failed = [analytics, page, fresh].find((r) => r.status === 'rejected') as PromiseRejectedResult | undefined;
      if (failed) throw failed.reason;
    } catch (err) {
      this.error.set(errorMessage(err, 'The overview could not be loaded.'));
    } finally {
      this.loaded.set(true);
    }
  }
}
