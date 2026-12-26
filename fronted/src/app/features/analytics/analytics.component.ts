import { CardTableDirective } from '../../shared/card-table.directive';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ApiService } from '../../core/api.service';
import { errorMessage } from '../../core/graphql.service';
import { Analytics, CountItem } from '../../core/models';
import { ToastService } from '../../core/toast.service';
import { DurationPipe } from '../../shared/format';
import { IconComponent } from '../../shared/icon.component';
import { EmptyStateComponent, PageHeaderComponent } from '../../shared/ui.components';

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; // local calendar date, not UTC

@Component({
  selector: 'app-analytics',
  imports: [CardTableDirective, FormsModule, IconComponent, PageHeaderComponent, EmptyStateComponent, DurationPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header title="Analytics" subtitle="Response performance and incident patterns.">
      <button type="button" class="btn-secondary" [disabled]="exporting()" [class.is-loading]="exporting()" (click)="exportCsv()"><app-icon name="download" class="size-4" /> {{ exporting() ? 'Preparing…' : 'Export CSV' }}</button>
    </app-page-header>

    <div class="card mb-5 flex flex-wrap items-end gap-3 p-4">
      <label class="text-sm text-slate-600">From <input type="date" class="input mt-1" [ngModel]="from()" (ngModelChange)="from.set($event)" /></label>
      <label class="text-sm text-slate-600">To <input type="date" class="input mt-1" [ngModel]="to()" (ngModelChange)="to.set($event)" /></label>
      <button type="button" class="btn-primary" (click)="load()">Apply</button>
      <div class="flex flex-wrap gap-1 sm:ml-auto">
        @for (p of presets; track p.days) { <button type="button" class="btn-ghost btn-sm" (click)="preset(p.days)">{{ p.label }}</button> }
      </div>
    </div>

    @if (error()) {
      <div class="card"><app-empty-state icon="alert" title="Could not load analytics" [message]="error()!"><button type="button" class="btn-secondary" (click)="load()">Try again</button></app-empty-state></div>
    } @else if (!data()) {
      <div class="grid grid-cols-2 gap-3 lg:grid-cols-4"><div class="skeleton h-24"></div><div class="skeleton h-24"></div><div class="skeleton h-24"></div><div class="skeleton h-24"></div></div>
    } @else if (data(); as d) {
      @if (d.total === 0) {
        <p class="mb-4 rounded-xl border border-brand-200 bg-brand-50 p-4 text-sm text-brand-800">No reports were made between {{ from() }} and {{ to() }}. Try a longer period such as 1 year.</p>
      }
      <div class="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div class="card card-pad"><p class="text-sm text-slate-500">Total incidents</p><p class="mt-1 text-3xl font-semibold">{{ d.total }}</p></div>
        <div class="card card-pad"><p class="text-sm text-slate-500">Pending</p><p class="mt-1 text-3xl font-semibold">{{ d.pending }}</p></div>
        <div class="card card-pad"><p class="text-sm text-slate-500">Active</p><p class="mt-1 text-3xl font-semibold">{{ d.active }}</p></div>
        <div class="card card-pad"><p class="text-sm text-slate-500">Resolved</p><p class="mt-1 text-3xl font-semibold">{{ d.resolved }}</p></div>
      </div>

      <div class="mt-3 grid gap-3 sm:grid-cols-3">
        <div class="card card-pad"><p class="text-sm text-slate-500">Avg. time to acknowledge</p><p class="mt-1 text-xl font-semibold">{{ d.avgAcknowledgeSeconds | duration }}</p></div>
        <div class="card card-pad"><p class="text-sm text-slate-500">Avg. time to arrive</p><p class="mt-1 text-xl font-semibold">{{ d.avgArrivalSeconds | duration }}</p></div>
        <div class="card card-pad"><p class="text-sm text-slate-500">Avg. time to resolve</p><p class="mt-1 text-xl font-semibold">{{ d.avgResolutionSeconds | duration }}</p></div>
      </div>

      <section class="card card-pad mt-5">
        <h2 class="font-semibold">Incidents per day</h2>
        @if (d.trend.length) {
          <div class="mt-4 flex h-40 items-end gap-1" role="img" [attr.aria-label]="'Bar chart of incidents per day, peak ' + peak()">
            @for (t of d.trend; track t.date) {
              <div class="group relative flex h-full min-w-1 flex-1 items-end" [title]="t.date + ': ' + t.count">
                <div class="w-full rounded-t-sm bg-brand-600 transition-colors group-hover:bg-brand-800" [style.height.%]="(t.count / peak()) * 100"></div>
              </div>
            }
          </div>
          <div class="mt-2 flex justify-between text-xs text-slate-500"><span>{{ d.trend[0].date }}</span><span>{{ d.trend[d.trend.length - 1].date }}</span></div>
        } @else { <p class="mt-3 text-sm text-slate-500">No incidents in this period.</p> }
      </section>

      <div class="mt-5 grid gap-5 lg:grid-cols-3">
        @for (g of groups(); track g.title) {
          <section class="card card-pad">
            <h2 class="mb-3 font-semibold">{{ g.title }}</h2>
            @for (i of g.items; track i.label) {
              <div class="mb-2.5 last:mb-0">
                <div class="mb-1 flex justify-between text-sm"><span class="text-slate-700">{{ i.label }}</span><span class="font-medium">{{ i.count }}</span></div>
                <div class="h-2 rounded-full bg-slate-100"><div class="h-2 rounded-full bg-brand-600" [style.width.%]="(i.count / g.max) * 100"></div></div>
              </div>
            } @empty { <p class="text-sm text-slate-500">No data</p> }
          </section>
        }
      </div>

      <div class="mt-5 grid gap-5 lg:grid-cols-2">
        <section class="card">
          <h2 class="border-b border-line px-5 py-3.5 font-semibold">Hotspots: what is reported where</h2>
          <div class="table-wrap"><table class="table"><thead><tr><th scope="col">Location</th><th scope="col">Most reported</th><th scope="col" class="text-right">Incidents</th></tr></thead><tbody>
            @for (h of d.hotspots; track h.name) { <tr><td>{{ h.name }}</td><td>@for (c of h.categories.slice(0, 3); track c.label) { <div class="text-sm">{{ c.label }} <span class="text-slate-500">({{ c.count }})</span></div> }</td><td class="text-right font-medium">{{ h.count }}</td></tr> } @empty { <tr><td colspan="3" class="text-slate-500">No data</td></tr> }
          </tbody></table></div>
        </section>
        <section class="card">
          <h2 class="border-b border-line px-5 py-3.5 font-semibold">Officer performance</h2>
          <div class="table-wrap"><table class="table"><thead><tr><th scope="col">Officer</th><th scope="col" class="text-right">Assigned</th><th scope="col" class="text-right">Done</th><th scope="col" class="text-right">Rejected</th><th scope="col" class="text-right">Avg. resolve</th></tr></thead><tbody>
            @for (o of d.officers; track o.officerId) { <tr><td>{{ o.name }}</td><td class="text-right">{{ o.assigned }}</td><td class="text-right">{{ o.completed }}</td><td class="text-right">{{ o.rejected }}</td><td class="text-right">{{ o.avgResolutionSeconds | duration }}</td></tr> } @empty { <tr><td colspan="5" class="text-slate-500">No data</td></tr> }
          </tbody></table></div>
        </section>
      </div>
    }
  `,
})
export class AnalyticsComponent {
  private readonly api = inject(ApiService);
  private readonly toast = inject(ToastService);
  protected readonly presets = [{ label: '7 days', days: 7 }, { label: '30 days', days: 30 }, { label: '90 days', days: 90 }, { label: '1 year', days: 365 }];
  protected readonly from = signal(iso(new Date(Date.now() - 30 * 864e5)));
  protected readonly to = signal(iso(new Date()));
  protected readonly data = signal<Analytics | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly exporting = signal(false);
  protected readonly peak = computed(() => Math.max(1, ...(this.data()?.trend.map((t) => t.count) ?? [1])));
  protected readonly groups = computed(() => {
    const d = this.data();
    if (!d) return [];
    const g = (title: string, items: CountItem[]) => ({ title, items, max: Math.max(1, ...items.map((i) => i.count)) });
    return [g('By category', d.byCategory), g('By priority', d.byPriority), g('By status', d.byStatus)];
  });

  constructor() {
    void this.load();
  }

  private range() {
    return { from: new Date(`${this.from()}T00:00:00`).toISOString(), to: new Date(`${this.to()}T23:59:59`).toISOString() };
  }

  protected preset(days: number): void {
    this.from.set(iso(new Date(Date.now() - days * 864e5)));
    this.to.set(iso(new Date()));
    void this.load();
  }

  protected async load(): Promise<void> {
    this.error.set(null);
    try {
      this.data.set(await this.api.analytics(this.range()));
    } catch (err) {
      this.error.set(errorMessage(err, 'Analytics could not be loaded.'));
    }
  }

  protected async exportCsv(): Promise<void> {
    this.exporting.set(true);
    try {
      const csv = await this.api.exportCsv(this.range());
      const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = `incidents-${this.from()}-to-${this.to()}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      this.toast.error('Export failed', errorMessage(err));
    } finally {
      this.exporting.set(false);
    }
  }
}
