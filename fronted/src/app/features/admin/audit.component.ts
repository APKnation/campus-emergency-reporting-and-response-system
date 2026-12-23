import { CardTableDirective } from '../../shared/card-table.directive';
import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ApiService } from '../../core/api.service';
import { errorMessage } from '../../core/graphql.service';
import { AuditLogEntry } from '../../core/models';
import { EmptyStateComponent, PageHeaderComponent, PagerComponent, SkeletonRowsComponent } from '../../shared/ui.components';

const LIMIT = 30;

@Component({
  selector: 'app-audit',
  imports: [CardTableDirective, DatePipe, FormsModule, PageHeaderComponent, EmptyStateComponent, PagerComponent, SkeletonRowsComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header title="Audit log" subtitle="Security-relevant actions, newest first." />
    <section class="card">
      <div class="border-b border-line p-4"><input class="input max-w-sm" type="search" placeholder="Filter by action, e.g. auth.login" aria-label="Filter by action" [ngModel]="action()" (ngModelChange)="onFilter($event)" /></div>
      @if (loading()) { <app-skeleton-rows [count]="8" /> }
      @else if (error()) { <app-empty-state icon="alert" title="Could not load audit log" [message]="error()!" /> }
      @else if (!items().length) { <app-empty-state icon="history" title="No entries" /> }
      @else {
        <div class="table-wrap"><table class="table"><caption class="sr-only">Audit log</caption>
          <thead><tr><th scope="col">When</th><th scope="col">Actor</th><th scope="col">Action</th><th scope="col">Location</th><th scope="col" class="hidden xl:table-cell">Details</th></tr></thead>
          <tbody>@for (a of items(); track a.id) {
            <tr><td class="whitespace-nowrap text-slate-600">{{ a.createdAt | date: 'medium' }}</td><td>{{ a.actorEmail ?? 'system' }}</td><td><span class="badge" [class]="a.action.endsWith('failed') ? 'bg-alert-100 text-alert-700' : 'bg-slate-100 text-slate-700'">{{ a.action }}</span> <span class="text-xs text-slate-500">{{ a.entity }}</span></td>
              <td>
                @if (a.location || a.ip) {
                  <p class="text-sm">{{ a.location ?? 'Unknown' }}</p>
                  <p class="text-xs text-slate-500">{{ a.ip }}
                    @if (a.latitude !== null && a.longitude !== null) { · <a class="text-brand-700 hover:underline" target="_blank" rel="noopener" [href]="mapUrl(a)">map</a> }
                  </p>
                } @else { <span class="text-slate-400">—</span> }
              </td><td class="hidden max-w-xs truncate text-slate-600 xl:table-cell" [title]="a.details ?? ''">{{ a.details ?? '—' }}</td></tr>
          }</tbody></table></div>
        <app-pager [total]="total()" [limit]="limit" [offset]="offset()" (offsetChange)="offset.set($event); load()" />
      }
    </section>
  `,
})
export class AuditComponent {
  private readonly api = inject(ApiService);
  protected readonly limit = LIMIT;
  protected readonly items = signal<AuditLogEntry[]>([]);
  protected readonly total = signal(0);
  protected readonly offset = signal(0);
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly action = signal('');
  private timer?: ReturnType<typeof setTimeout>;

  constructor() {
    void this.load();
  }

  protected mapUrl(a: AuditLogEntry): string {
    return `https://www.openstreetmap.org/?mlat=${a.latitude}&mlon=${a.longitude}#map=10/${a.latitude}/${a.longitude}`;
  }

  protected onFilter(v: string): void {
    this.action.set(v);
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.offset.set(0);
      void this.load();
    }, 300);
  }

  protected async load(): Promise<void> {
    this.loading.set(true);
    try {
      const p = await this.api.auditLogs({ action: this.action().trim() || undefined, limit: LIMIT, offset: this.offset() });
      this.items.set(p.items);
      this.total.set(p.total);
      this.error.set(null);
    } catch (e) {
      this.error.set(errorMessage(e, 'Audit log could not be loaded.'));
    } finally {
      this.loading.set(false);
    }
  }
}
