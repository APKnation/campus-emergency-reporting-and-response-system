import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { debounceTime } from 'rxjs';
import { ApiService } from '../../core/api.service';
import { errorMessage } from '../../core/graphql.service';
import { Emergency } from '../../core/models';
import { RealtimeService } from '../../core/realtime.service';
import { IncidentCardComponent } from '../../shared/incident-card.component';
import { IconComponent } from '../../shared/icon.component';
import { EmptyStateComponent, PageHeaderComponent, SkeletonRowsComponent } from '../../shared/ui.components';

type Filter = 'all' | 'active' | 'done';

@Component({
  selector: 'app-my-reports',
  imports: [RouterLink, IncidentCardComponent, IconComponent, PageHeaderComponent, EmptyStateComponent, SkeletonRowsComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header title="My reports" subtitle="Track the progress of every emergency you have reported.">
      <a routerLink="/report/new" class="btn-primary"><app-icon name="plus" class="size-4" /> New report</a>
    </app-page-header>

    <div class="mb-4 inline-flex gap-1 rounded-lg bg-slate-200/60 p-1" role="tablist">
      @for (f of filters; track f.id) {
        <button type="button" role="tab" [attr.aria-selected]="filter() === f.id" class="rounded-md px-4 py-1.5 text-sm font-medium transition-colors" [class]="filter() === f.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'" (click)="filter.set(f.id)">{{ f.label }}</button>
      }
    </div>

    @if (loading()) {
      <div class="card"><app-skeleton-rows /></div>
    } @else if (error()) {
      <div class="card"><app-empty-state icon="alert" title="Could not load your reports" [message]="error()!"><button type="button" class="btn-secondary" (click)="load()">Try again</button></app-empty-state></div>
    } @else if (!visible().length) {
      <div class="card">
        <app-empty-state icon="file" [title]="items().length ? 'Nothing here' : 'No reports yet'" [message]="items().length ? 'No reports match this view.' : 'When you report an emergency it will appear here with live status updates.'" />
      </div>
    } @else {
      <ul class="grid grid-cols-1 gap-3 xl:grid-cols-2">
        @for (e of visible(); track e.id) { <li class="min-w-0 *:block *:h-full [&>*>*]:h-full"><app-incident-card [emergency]="e" /></li> }
      </ul>
    }
  `,
})
export class MyReportsComponent {
  private readonly api = inject(ApiService);
  private readonly realtime = inject(RealtimeService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly filters: { id: Filter; label: string }[] = [
    { id: 'all', label: 'All' },
    { id: 'active', label: 'Active' },
    { id: 'done', label: 'Resolved' },
  ];
  protected readonly filter = signal<Filter>('all');
  protected readonly items = signal<Emergency[]>([]);
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly visible = computed(() => {
    const done = (e: Emergency) => e.status === 'RESOLVED' || e.status === 'CLOSED';
    return this.items().filter((e) => (this.filter() === 'all' ? true : this.filter() === 'done' ? done(e) : !done(e)));
  });

  constructor() {
    void this.load();
    this.realtime.emergency$.pipe(debounceTime(300), takeUntilDestroyed(this.destroyRef)).subscribe(() => void this.load(false));
    this.realtime.reconnected$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => void this.load(false));
  }

  protected async load(spinner = true): Promise<void> {
    if (spinner) this.loading.set(true);
    try {
      this.items.set(await this.api.myEmergencies());
      this.error.set(null);
    } catch (err) {
      this.error.set(errorMessage(err, 'Reports could not be loaded.'));
    } finally {
      this.loading.set(false);
    }
  }
}
