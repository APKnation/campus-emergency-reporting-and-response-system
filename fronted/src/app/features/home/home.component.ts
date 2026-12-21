import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { SosService } from '../../core/sos.service';
import { debounceTime } from 'rxjs';
import { ApiService } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import { Emergency } from '../../core/models';
import { NotificationStore } from '../../core/notification.store';
import { RealtimeService } from '../../core/realtime.service';
import { IconComponent } from '../../shared/icon.component';
import { IncidentCardComponent } from '../../shared/incident-card.component';
import { SeverityBadgeComponent } from '../../shared/badges.component';
import { PageHeaderComponent } from '../../shared/ui.components';

@Component({
  selector: 'app-home',
  imports: [RouterLink, IconComponent, PageHeaderComponent, IncidentCardComponent, SeverityBadgeComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header [title]="'Hello, ' + firstName()" subtitle="Campus emergency reporting and response." />

    @if (canReport()) {
      <div class="mb-3 flex items-center gap-4 rounded-xl border border-alert-200 bg-alert-50 p-4 sm:p-5">
        <div class="min-w-0 flex-1">
          <p class="font-semibold text-alert-700">In danger right now?</p>
          <p class="text-sm text-slate-700">One tap sends a critical alert with your GPS position to the emergency desk.</p>
        </div>
        <button type="button" class="btn-danger btn-lg shrink-0 !px-8 font-bold tracking-wide" [disabled]="sos.sending()" (click)="sos.send()">{{ sos.sending() ? 'Sending…' : 'SOS' }}</button>
      </div>
    }

    <!-- The primary action is always one tap away -->
    <a routerLink="/report/new" class="group mb-6 flex items-center gap-4 rounded-xl bg-accent-500 p-4 text-ink transition-colors hover:bg-accent-400 sm:p-6">
      <span class="flex size-12 shrink-0 items-center justify-center rounded-full bg-ink/10"><app-icon name="alert" class="size-6" /></span>
      <span class="min-w-0 flex-1">
        <span class="block text-lg font-semibold">Report an emergency</span>
        <span class="block text-sm text-ink/75">Takes under a minute. Your location can be added automatically.</span>
      </span>
      <app-icon name="chevron-right" class="size-6 transition-transform group-hover:translate-x-1" />
    </a>

    @if (announcements().length) {
      <section class="mb-6" aria-label="Announcements">
        @for (a of announcements(); track a.id) {
          <div class="mb-2 flex gap-3 rounded-lg border border-brand-200 bg-brand-50 p-4">
            <app-icon name="megaphone" class="mt-0.5 size-5 shrink-0 text-brand-700" />
            <div class="min-w-0"><p class="flex items-center gap-2 font-medium">{{ a.title }} <app-severity-badge [value]="a.severity" /></p><p class="mt-0.5 text-sm text-slate-700">{{ a.body }}</p></div>
          </div>
        }
      </section>
    }

    <div class="grid gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <section>
        <div class="mb-3 flex items-center justify-between">
          <h2 class="font-semibold">{{ isDesk() ? 'Active incidents' : 'Your recent reports' }}</h2>
          <a [routerLink]="isDesk() ? '/incidents' : '/reports'" class="text-sm font-medium text-brand-700 hover:underline">View all</a>
        </div>
        @if (loading()) {
          <div class="space-y-3"><div class="skeleton h-20"></div><div class="skeleton h-20"></div></div>
        } @else if (!items().length) {
          <div class="card card-pad text-center text-sm text-slate-500">{{ isDesk() ? 'No active incidents right now.' : 'You have not reported anything yet.' }}</div>
        } @else {
          <ul class="space-y-3">@for (e of items(); track e.id) { <li><app-incident-card [emergency]="e" /></li> }</ul>
        }
      </section>

      <aside class="space-y-3">
        <h2 class="font-semibold">Quick links</h2>
        @for (l of links(); track l.to) {
          <a [routerLink]="l.to" class="card flex items-center gap-3 p-4 transition-colors hover:border-brand-300">
            <span class="flex size-9 items-center justify-center rounded-md bg-brand-50 text-brand-700"><app-icon [name]="l.icon" class="size-5" /></span>
            <span class="flex-1 text-sm font-medium">{{ l.label }}</span>
            @if (l.badge) { <span class="rounded-full bg-accent-500 px-2 py-0.5 text-xs font-semibold text-ink">{{ l.badge }}</span> }
          </a>
        }
      </aside>
    </div>
  `,
})
export class HomeComponent {
  private readonly api = inject(ApiService);
  private readonly auth = inject(AuthService);
  private readonly realtime = inject(RealtimeService);
  private readonly store = inject(NotificationStore);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly sos = inject(SosService);
  protected readonly canReport = computed(() => this.auth.role() !== 'ADMIN');

  protected readonly items = signal<Emergency[]>([]);
  protected readonly loading = signal(true);
  protected readonly announcements = this.store.announcements;
  protected readonly isDesk = computed(() => this.auth.hasRole('ADMIN', 'EMERGENCY_COORDINATOR'));
  protected readonly firstName = computed(() => this.auth.user()?.fullName.split(' ')[0] ?? '');
  protected readonly links = computed(() => {
    const unread = this.store.unread();
    const role = this.auth.role();
    const list = [{ to: '/map', label: 'Campus map', icon: 'map', badge: 0 }];
    if (role === 'SECURITY_OFFICER') list.unshift({ to: '/assignments', label: 'My assignments', icon: 'clipboard', badge: 0 });
    if (!this.isDesk() && role !== 'SECURITY_OFFICER') list.unshift({ to: '/reports', label: 'My reports', icon: 'file', badge: 0 });
    list.push({ to: '/notifications', label: 'Notifications', icon: 'bell', badge: unread });
    list.push({ to: '/contacts', label: 'Emergency contacts', icon: 'phone', badge: 0 });
    return list;
  });

  constructor() {
    void this.load();
    this.realtime.emergency$.pipe(debounceTime(400), takeUntilDestroyed(this.destroyRef)).subscribe(() => void this.load());
  }

  private async load(): Promise<void> {
    try {
      if (this.isDesk()) this.items.set((await this.api.emergencies({ activeOnly: true, limit: 5 })).items);
      else this.items.set((await this.api.myEmergencies()).slice(0, 5));
    } catch {
      /* leave previous content */
    } finally {
      this.loading.set(false);
    }
  }
}
