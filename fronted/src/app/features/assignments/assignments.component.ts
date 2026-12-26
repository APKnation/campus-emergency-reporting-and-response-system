import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { debounceTime } from 'rxjs';
import { ApiService } from '../../core/api.service';
import { errorMessage } from '../../core/graphql.service';
import { Assignment } from '../../core/models';
import { RealtimeService } from '../../core/realtime.service';
import { ToastService } from '../../core/toast.service';
import { AssignmentBadgeComponent, SeverityBadgeComponent } from '../../shared/badges.component';
import { TimeAgoPipe } from '../../shared/format';
import { categoryIcon, IconComponent } from '../../shared/icon.component';
import { EmptyStateComponent, PageHeaderComponent, SkeletonRowsComponent } from '../../shared/ui.components';

type Tab = 'new' | 'active' | 'history';

@Component({
  selector: 'app-assignments',
  imports: [RouterLink, IconComponent, PageHeaderComponent, EmptyStateComponent, SkeletonRowsComponent, SeverityBadgeComponent, AssignmentBadgeComponent, TimeAgoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header title="My assignments" subtitle="Incidents assigned to you or your team. Respond quickly: reporters can see when help is on the way." />

    <div class="mb-4 flex gap-1 rounded-lg bg-slate-200/60 p-1" role="tablist">
      @for (t of tabs; track t.id) {
        <button type="button" role="tab" [attr.aria-selected]="tab() === t.id" class="flex-1 rounded-md px-3 py-2 text-sm font-medium transition-colors" [class]="tab() === t.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'" (click)="tab.set(t.id)">
          {{ t.label }}
          @if (counts()[t.id]) { <span class="ml-1 rounded-full px-1.5 text-xs" [class]="t.id === 'new' ? 'bg-alert-500 text-white' : 'bg-slate-200 text-slate-700'">{{ counts()[t.id] }}</span> }
        </button>
      }
    </div>

    @if (loading() && !items().length) {
      <div class="card"><app-skeleton-rows /></div>
    } @else if (error()) {
      <div class="card"><app-empty-state icon="alert" title="Could not load assignments" [message]="error()!"><button type="button" class="btn-secondary" (click)="load()">Try again</button></app-empty-state></div>
    } @else if (!visible().length) {
      <div class="card">
        <app-empty-state
          icon="check-circle"
          [title]="tab() === 'new' ? 'Nothing waiting for you' : tab() === 'active' ? 'No active responses' : 'No past assignments yet'"
          [message]="tab() === 'new' ? 'New assignments appear here instantly and trigger a notification.' : undefined"
        />
      </div>
    } @else {
      <ul class="grid grid-cols-1 items-start gap-3 xl:grid-cols-2">
        @for (a of visible(); track a.id) {
          <li class="card card-pad" [class.border-brand-300]="a.status === 'PENDING'">
            <div class="flex flex-wrap items-start justify-between gap-3">
              <div class="flex min-w-0 gap-3.5">
                <span class="flex size-11 shrink-0 items-center justify-center rounded-lg" [class]="a.emergency?.priority === 'CRITICAL' ? 'bg-alert-100 text-alert-600' : 'bg-brand-50 text-brand-700'"><app-icon [name]="icon(a.emergency?.category?.icon)" class="size-5" /></span>
                <div class="min-w-0">
                  <div class="flex flex-wrap items-center gap-2">
                    <span class="text-xs font-semibold tracking-wide text-slate-500 uppercase">{{ a.emergency?.reference }}</span>
                    @if (a.emergency) { <app-severity-badge [value]="a.emergency.priority" /> }
                    <app-assignment-badge [value]="a.status" />
                  </div>
                  <p class="mt-1 font-medium text-slate-900">{{ a.emergency?.title }}</p>
                  <p class="mt-0.5 flex flex-wrap gap-x-3 text-[13px] text-slate-500">
                    <span class="inline-flex items-center gap-1"><app-icon name="pin" class="size-3.5" /> {{ a.emergency?.location?.name ?? a.emergency?.locationDescription ?? 'Pinned on map' }}</span>
                    <span class="inline-flex items-center gap-1"><app-icon name="clock" class="size-3.5" /> Assigned {{ a.createdAt | timeAgo }}</span>
                    @if (a.team && !a.officer) { <span>Team {{ a.team.name }}</span> }
                  </p>
                  @if (a.note) { <p class="mt-2 rounded-md bg-slate-50 px-2.5 py-1.5 text-sm text-slate-700">"{{ a.note }}"</p> }
                  @if (a.rejectionReason) { <p class="mt-2 text-sm text-slate-500">Your reason: {{ a.rejectionReason }}</p> }
                </div>
              </div>
              <div class="flex w-full gap-2 sm:w-auto">
                @if (a.status === 'PENDING' && a.isActive) {
                  <button type="button" class="btn-primary flex-1 sm:flex-none" [disabled]="busyId() === a.id" [class.is-loading]="busyId() === a.id" (click)="accept(a)"><app-icon name="check" class="size-4" /> {{ busyId() === a.id ? 'Accepting…' : 'Accept' }}</button>
                }
                @if (a.emergency) { <a class="btn-secondary flex-1 sm:flex-none" [routerLink]="['/incidents', a.emergency.id]">{{ a.status === 'PENDING' ? 'Review' : 'Open' }}</a> }
              </div>
            </div>
          </li>
        }
      </ul>
    }
  `,
})
export class AssignmentsComponent {
  private readonly api = inject(ApiService);
  private readonly realtime = inject(RealtimeService);
  private readonly toast = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly icon = categoryIcon;
  protected readonly tabs: { id: Tab; label: string }[] = [
    { id: 'new', label: 'Needs response' },
    { id: 'active', label: 'In progress' },
    { id: 'history', label: 'History' },
  ];
  protected readonly tab = signal<Tab>('new');
  protected readonly items = signal<Assignment[]>([]);
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly busyId = signal<string | null>(null);

  private bucket(a: Assignment): Tab {
    if (a.isActive && a.status === 'PENDING') return 'new';
    if (a.isActive && ['ACCEPTED', 'EN_ROUTE', 'ON_SCENE'].includes(a.status)) return 'active';
    return 'history';
  }

  protected readonly visible = computed(() => this.items().filter((a) => this.bucket(a) === this.tab()));
  protected readonly counts = computed(() => {
    const c = { new: 0, active: 0, history: 0 };
    for (const a of this.items()) c[this.bucket(a)]++;
    return c;
  });

  constructor() {
    void this.load();
    this.realtime.emergency$.pipe(debounceTime(300), takeUntilDestroyed(this.destroyRef)).subscribe(() => void this.load(false));
    this.realtime.notification$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((n) => n.type === 'ASSIGNMENT' && void this.load(false));
    this.realtime.reconnected$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => void this.load(false));
  }

  protected async load(spinner = true): Promise<void> {
    if (spinner) this.loading.set(true);
    try {
      this.items.set(await this.api.myAssignments());
      this.error.set(null);
    } catch (err) {
      this.error.set(errorMessage(err, 'Assignments could not be loaded.'));
    } finally {
      this.loading.set(false);
    }
  }

  protected async accept(a: Assignment): Promise<void> {
    this.busyId.set(a.id);
    try {
      await this.api.respondToAssignment(a.id, true);
      this.toast.success('Assignment accepted', 'The reporter and emergency desk have been told.');
      this.tab.set('active');
      await this.load(false);
    } catch (err) {
      this.toast.error('Could not accept', errorMessage(err));
      await this.load(false);
    } finally {
      this.busyId.set(null);
    }
  }
}
