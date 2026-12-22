import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { SosService } from '../../core/sos.service';
import { debounceTime } from 'rxjs';
import { ApiService } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import { Emergency, ROLE_LABEL } from '../../core/models';
import { NotificationStore } from '../../core/notification.store';
import { RealtimeService } from '../../core/realtime.service';
import { initials } from '../../shared/format';
import { IconComponent } from '../../shared/icon.component';
import { IncidentCardComponent } from '../../shared/incident-card.component';
import { SeverityBadgeComponent } from '../../shared/badges.component';

@Component({
  selector: 'app-home',
  imports: [RouterLink, IconComponent, IncidentCardComponent, SeverityBadgeComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <!-- Welcome -->
    <section class="animate-fade-in mb-6 grid gap-5 lg:grid-cols-3" aria-label="Welcome">
      <div class="card card-pad flex flex-wrap items-center gap-x-5 gap-y-4 lg:col-span-2">
        <span class="flex size-14 shrink-0 items-center justify-center rounded-full bg-brand-700 text-xl font-semibold text-white">{{ initialsText() }}</span>
        <div class="min-w-0 flex-1">
          <p class="text-sm text-muted">{{ today }}</p>
          <h1 class="mt-0.5 text-2xl font-bold text-brand-700 sm:text-3xl">Hello, {{ firstName() }}</h1>
          <p class="mt-1 text-[15px] text-slate-600">{{ roleLabel() }} · Report problems, follow their progress and stay informed.</p>
        </div>
        <div class="flex flex-wrap gap-2 text-sm">
          <a routerLink="/notifications" class="chip"><app-icon name="bell" class="size-4" /> {{ unread() ? unread() + ' unread' : 'No new alerts' }}</a>
          <a routerLink="/safety" class="chip"><app-icon name="shield" class="size-4" /> Safety tips</a>
        </div>
      </div>
      @if (canReport()) {
        <div class="card card-pad flex items-center gap-4 !border-critical-200 !bg-critical-50">
          <div class="min-w-0 flex-1">
            <p class="font-semibold text-critical-700">In danger right now?</p>
            <p class="text-sm text-slate-700">One tap alerts the emergency desk with your location.</p>
          </div>
          <button type="button" class="sos-btn" [disabled]="sos.sending()" [class.is-loading]="sos.sending()" (click)="sos.send()" aria-label="Send SOS with my location">{{ sos.sending() ? '…' : 'SOS' }}</button>
        </div>
      }
    </section>

    <!-- What would you like to do? -->
    <section class="mb-6" aria-label="Actions">
      <h2 class="mb-3 text-lg">What would you like to do?</h2>
      <div class="grid grid-cols-2 gap-5 lg:grid-cols-4">
        @for (t of tiles(); track t.label) {
          <a [routerLink]="t.to" [queryParams]="t.query" class="card card-pad tile group" [class.tile-accent]="t.primary">
            <span class="tile-icon"><app-icon [name]="t.icon" class="size-6" /></span>
            <span class="mt-4 block font-semibold">{{ t.label }}</span>
            <span class="mt-0.5 block text-[13px] leading-snug opacity-75">{{ t.hint }}</span>
          </a>
        }
      </div>
    </section>

    @if (announcements().length) {
      <section class="mb-6" aria-label="Announcements">
        @for (a of announcements(); track a.id) {
          <div class="card mb-3 flex gap-3 !border-brand-200 !bg-brand-50 p-4">
            <app-icon name="megaphone" class="mt-0.5 size-5 shrink-0 text-brand-700" />
            <div class="min-w-0"><p class="flex items-center gap-2 font-medium">{{ a.title }} <app-severity-badge [value]="a.severity" /></p><p class="mt-0.5 text-sm text-slate-700">{{ a.body }}</p></div>
          </div>
        }
        <a routerLink="/announcements" class="text-sm font-medium text-brand-700 hover:underline">All announcements</a>
      </section>
    }

    <div class="grid gap-5 lg:grid-cols-3">
      <section aria-label="Reports" class="lg:col-span-2">
        <div class="mb-3 flex items-center justify-between">
          <h2 class="text-lg">{{ isDesk() ? 'Active incidents' : 'Your recent reports' }}</h2>
          <a [routerLink]="isDesk() ? '/incidents' : '/reports'" class="text-sm font-medium text-brand-700 hover:underline">View all</a>
        </div>
        @if (loading()) {
          <div class="space-y-3"><div class="skeleton h-20"></div><div class="skeleton h-20"></div></div>
        } @else if (!items().length) {
          <div class="card card-pad flex flex-col items-center gap-2 text-center">
            <span class="flex size-12 items-center justify-center rounded-full bg-brand-50 text-brand-700"><app-icon name="check-circle" class="size-6" /></span>
            <p class="font-semibold">{{ isDesk() ? 'No active incidents right now' : 'Nothing reported yet' }}</p>
            <p class="max-w-xs text-sm text-muted">{{ isDesk() ? 'New reports appear here the moment they come in.' : 'When you report a problem, you can follow every update here.' }}</p>
          </div>
        } @else {
          <ul class="space-y-3.5">@for (e of items(); track e.id) { <li><app-incident-card [emergency]="e" /></li> }</ul>
        }
      </section>

      <aside class="space-y-5">
        <section class="card card-pad" aria-label="Stay safe">
          <h2 class="flex items-center gap-2 text-base font-semibold"><app-icon name="shield" class="size-5 text-brand-700" /> Stay safe</h2>
          <ul class="mt-3 space-y-2.5 text-sm text-slate-700">
            <li class="flex gap-2.5"><span class="mt-1.5 size-1.5 shrink-0 rounded-full bg-accent-600"></span>Share your exact place: use SOS, the map or the QR code on your block.</li>
            <li class="flex gap-2.5"><span class="mt-1.5 size-1.5 shrink-0 rounded-full bg-accent-600"></span>No internet? Your report is saved and sent when you reconnect.</li>
            <li class="flex gap-2.5"><span class="mt-1.5 size-1.5 shrink-0 rounded-full bg-accent-600"></span>Add a photo so responders know what to bring.</li>
          </ul>
          <a routerLink="/safety" class="btn-secondary btn-sm mt-4">Read safety tips</a>
        </section>

        <section class="card card-pad" aria-label="Shortcuts">
          <h2 class="text-base font-semibold">Shortcuts</h2>
          <ul class="-mx-2 mt-2">
            @for (l of links(); track l.to) {
              <li>
                <a [routerLink]="l.to" class="flex items-center gap-3 rounded-lg px-2 py-2.5 transition-colors hover:bg-brand-50">
                  <span class="flex size-9 shrink-0 items-center justify-center rounded-full bg-brand-50 text-brand-700"><app-icon [name]="l.icon" class="size-[18px]" /></span>
                  <span class="flex-1 text-sm font-medium">{{ l.label }}</span>
                  @if (l.badge) { <span class="rounded-full bg-accent-500 px-2 py-0.5 text-xs font-semibold text-ink">{{ l.badge }}</span> }
                </a>
              </li>
            }
          </ul>
        </section>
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
  protected readonly announcements = computed(() => this.store.announcements().slice(0, 3));
  protected readonly isDesk = computed(() => this.auth.hasRole('ADMIN', 'EMERGENCY_COORDINATOR'));
  protected readonly firstName = computed(() => this.auth.user()?.fullName.split(' ')[0] ?? '');
  protected readonly unread = this.store.unread;
  protected readonly initialsText = computed(() => initials(this.auth.user()?.fullName ?? ''));
  protected readonly today = new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date());
  protected readonly roleLabel = computed(() => (this.auth.role() ? ROLE_LABEL[this.auth.role()!] : ''));
  protected readonly tiles = computed(() => {
    const role = this.auth.role();
    type Tile = { to: string; query?: Record<string, string>; label: string; hint: string; icon: string; primary?: boolean };
    const report: Tile = { to: '/report/new', label: 'Report an emergency', hint: 'Takes under a minute', icon: 'alert', primary: true };
    const facility: Tile = { to: '/report/new', query: { kind: 'FACILITY' }, label: 'Hostel problem', hint: 'Water, toilets, power, beds', icon: 'wrench' };
    const map: Tile = { to: '/map', label: 'Campus map', hint: 'Find places and your location', icon: 'map' };
    const safety: Tile = { to: '/safety', label: 'Safety tips', hint: 'What to do while help comes', icon: 'shield' };
    if (role === 'ADMIN') {
      return [
        { to: '/overview', label: 'Overview', hint: 'Accounts, reports, devices', icon: 'home', primary: true },
        { to: '/incidents', label: 'Incident board', hint: 'Every report in one place', icon: 'activity' },
        { to: '/admin/users', label: 'Users', hint: 'Accounts and roles', icon: 'users' },
        { to: '/broadcast', label: 'Broadcast alert', hint: 'Warn everyone on campus', icon: 'megaphone' },
      ] as Tile[];
    }
    if (role === 'EMERGENCY_COORDINATOR') return [{ to: '/incidents', label: 'Incident board', hint: 'Acknowledge and assign', icon: 'activity', primary: true }, report, map, { to: '/broadcast', label: 'Broadcast alert', hint: 'Warn everyone on campus', icon: 'megaphone' }] as Tile[];
    if (role === 'SECURITY_OFFICER') return [{ to: '/assignments', label: 'My assignments', hint: 'Jobs sent to you', icon: 'clipboard', primary: true }, report, map, safety] as Tile[];
    return [report, facility, map, safety] as Tile[];
  });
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
      if (this.isDesk()) this.items.set((await this.api.emergencies({ activeOnly: true, limit: 4 })).items);
      else this.items.set((await this.api.myEmergencies()).slice(0, 4));
    } catch {
      /* leave previous content */
    } finally {
      this.loading.set(false);
    }
  }
}
