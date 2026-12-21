import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { ApiService } from '../../core/api.service';
import { errorMessage } from '../../core/graphql.service';
import { PlatformStats, ROLE_LABEL, Role, StatCount } from '../../core/models';
import { TimeAgoPipe } from '../../shared/format';

type Series = 'accounts' | 'reports' | 'newDevices';

/** System-wide counts for the administrator: accounts, reports and the devices people use. */
@Component({
  selector: 'app-platform-stats',
  imports: [TimeAgoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="mb-6" aria-label="System usage">
      <div class="mb-3 flex items-center justify-between">
        <h2 class="text-lg">System usage</h2>
        <button type="button" class="btn-ghost btn-sm" (click)="load()">Refresh</button>
      </div>
      @if (error()) {
        <p class="mb-3 rounded-xl border border-alert-200 bg-alert-50 p-3 text-sm text-alert-700" role="alert">{{ error() }}</p>
      }

      <div class="grid grid-cols-2 gap-4 lg:grid-cols-4">
        @for (k of kpis(); track k.label) {
          <div class="card card-pad">
            <p class="text-sm text-muted">{{ k.label }}</p>
            <p class="mt-2 text-4xl leading-none font-bold text-brand-700">{{ k.value }}</p>
            <p class="mt-3 text-xs text-muted">{{ k.hint }}</p>
          </div>
        }
      </div>

      @if (s(); as d) {
        <div class="mt-6 grid gap-6 lg:grid-cols-3">
          <section class="card card-pad lg:col-span-2" aria-label="Last 30 days">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <h3 class="text-base font-semibold">Last 30 days</h3>
              <div class="flex gap-1" role="tablist">
                @for (t of tabs; track t.key) {
                  <button type="button" role="tab" [attr.aria-selected]="series() === t.key" class="rounded-full px-3 py-1 text-sm transition-colors"
                    [class]="series() === t.key ? 'bg-brand-700 text-white' : 'text-slate-600 hover:bg-brand-50'" (click)="series.set(t.key)">{{ t.label }}</button>
                }
              </div>
            </div>
            <div class="mt-5 flex h-36 items-end gap-1" role="img" [attr.aria-label]="'Daily ' + series() + ', peak ' + peak()">
              @for (p of d.daily; track p.date; let last = $last) {
                <div class="flex h-full min-w-1 flex-1 items-end" [title]="p.date + ': ' + p[series()]">
                  <div class="w-full rounded-t-full" [class]="last ? 'bg-accent-500' : 'bg-brand-200'" [style.height.%]="Math.max(3, (p[series()] / peak()) * 100)"></div>
                </div>
              }
            </div>
            <div class="mt-2 flex justify-between text-xs text-muted"><span>{{ d.daily[0].date }}</span><span>Today</span></div>
          </section>

          <section class="card card-pad" aria-label="Accounts by role">
            <h3 class="text-base font-semibold">Accounts by role</h3>
            <div class="mt-4 space-y-3">
              @for (i of d.usersByRole; track i.label) {
                <div>
                  <div class="mb-1 flex justify-between text-sm"><span>{{ role(i.label) }}</span><span class="font-semibold">{{ i.count }}</span></div>
                  <div class="h-2 rounded-full bg-brand-50"><div class="h-2 rounded-full bg-brand-700" [style.width.%]="(i.count / max(d.usersByRole)) * 100"></div></div>
                </div>
              }
            </div>
          </section>
        </div>

        <div class="mt-6 grid gap-6 lg:grid-cols-3">
          @for (g of groups(); track g.title) {
            <section class="card card-pad" [attr.aria-label]="g.title">
              <h3 class="text-base font-semibold">{{ g.title }}</h3>
              <div class="mt-4 space-y-3">
                @for (i of g.items; track i.label) {
                  <div>
                    <div class="mb-1 flex justify-between text-sm"><span>{{ i.label }}</span><span class="font-semibold">{{ i.count }}</span></div>
                    <div class="h-2 rounded-full bg-brand-50"><div class="h-2 rounded-full bg-accent-600" [style.width.%]="(i.count / max(g.items)) * 100"></div></div>
                  </div>
                } @empty { <p class="text-sm text-muted">No devices recorded yet.</p> }
              </div>
            </section>
          }
        </div>

        <section class="card mt-6 overflow-hidden" aria-label="Recent devices">
          <div class="px-5 pt-5 pb-3 sm:px-6">
            <h3 class="text-base font-semibold">Recent sign-ins by device</h3>
            <p class="text-sm text-muted">New means first login on that device. Shared means more than one account used it.</p>
          </div>
          <div class="overflow-x-auto">
            <table class="w-full min-w-[40rem] text-left text-sm">
              <thead class="border-y border-line bg-brand-50/60 text-xs text-muted">
                <tr><th class="px-5 py-2.5 font-medium sm:px-6">User</th><th class="px-3 py-2.5 font-medium">Device</th><th class="px-3 py-2.5 font-medium">Logins</th><th class="px-3 py-2.5 font-medium">Status</th><th class="px-5 py-2.5 font-medium sm:px-6">Last seen</th></tr>
              </thead>
              <tbody class="divide-y divide-line">
                @for (r of d.recentDevices; track r.id) {
                  <tr>
                    <td class="px-5 py-3 sm:px-6"><span class="block font-medium">{{ r.userName }}</span><span class="block text-xs text-muted">{{ r.userEmail }}</span></td>
                    <td class="px-3 py-3">{{ type(r.deviceType) }} · {{ r.os }} · {{ r.browser }}</td>
                    <td class="px-3 py-3">{{ r.loginCount }}</td>
                    <td class="px-3 py-3">
                      <span class="badge">{{ r.isNew ? 'New' : 'Returning' }}</span>
                      @if (r.isShared) { <span class="badge ml-1">Shared</span> }
                    </td>
                    <td class="px-5 py-3 text-muted sm:px-6">{{ r.lastSeenAt | timeAgo }}</td>
                  </tr>
                } @empty { <tr><td colspan="5" class="px-6 py-8 text-center text-muted">Devices appear here after people sign in.</td></tr> }
              </tbody>
            </table>
          </div>
        </section>
      }
    </section>
  `,
})
export class PlatformStatsComponent {
  private readonly api = inject(ApiService);
  protected readonly Math = Math;
  protected readonly s = signal<PlatformStats | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly series = signal<Series>('accounts');
  protected readonly tabs: { key: Series; label: string }[] = [
    { key: 'accounts', label: 'New accounts' },
    { key: 'reports', label: 'Reports' },
    { key: 'newDevices', label: 'New devices' },
  ];

  protected readonly kpis = computed(() => {
    const d = this.s();
    const v = (n: number | undefined) => (n === undefined ? '–' : String(n));
    return [
      { label: 'Accounts created', value: v(d?.totalUsers), hint: d ? `${d.newUsers7d} this week · ${d.newUsers30d} in 30 days` : 'Loading…' },
      { label: 'Active accounts', value: v(d?.activeUsers), hint: d ? `${d.signedInLast7d} signed in this week · ${d.inactiveUsers} deactivated` : 'Loading…' },
      { label: 'Reported issues', value: v(d?.totalReports), hint: d ? `${d.reports7d} this week · ${d.reports30d} in 30 days` : 'Loading…' },
      { label: 'Devices', value: v(d?.totalDevices), hint: d ? `${d.newDevices7d} new this week · ${d.returningDevices} returning` : 'Loading…' },
      { label: 'New devices (30 days)', value: v(d?.newDevices30d), hint: 'First time seen on the system' },
      { label: 'Returning devices', value: v(d?.returningDevices), hint: 'Signed in more than once' },
      { label: 'Shared devices', value: v(d?.sharedDevices), hint: 'Used by more than one account' },
      { label: 'Users on 2+ devices', value: v(d?.usersWithManyDevices), hint: 'Accounts signed in from several devices' },
    ];
  });
  protected readonly groups = computed(() => {
    const d = this.s();
    return d
      ? [
          { title: 'Device type', items: d.devicesByType.map((i) => ({ ...i, label: this.type(i.label) })) },
          { title: 'Operating system', items: d.devicesByOs },
          { title: 'Browser', items: d.devicesByBrowser },
        ]
      : [];
  });
  protected readonly peak = computed(() => Math.max(1, ...(this.s()?.daily.map((p) => p[this.series()]) ?? [1])));

  constructor() {
    void this.load();
  }

  protected max(items: StatCount[]): number {
    return Math.max(1, ...items.map((i) => i.count));
  }
  protected type(t: string): string {
    return t === 'MOBILE' ? 'Phone' : t === 'TABLET' ? 'Tablet' : t === 'DESKTOP' ? 'Computer' : t;
  }
  protected role(r: string): string {
    return ROLE_LABEL[r as Role] ?? r;
  }

  protected async load(): Promise<void> {
    this.error.set(null);
    try {
      this.s.set(await this.api.platformStats());
    } catch (err) {
      this.error.set(errorMessage(err, 'System usage could not be loaded.'));
    }
  }
}
