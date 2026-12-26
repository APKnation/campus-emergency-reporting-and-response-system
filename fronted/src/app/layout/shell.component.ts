import { ChangeDetectionStrategy, Component, ElementRef, computed, inject, signal } from '@angular/core';
import { NavigationCancel, NavigationEnd, NavigationError, NavigationStart, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { OfflineQueueService } from '../core/offline-queue.service';
import { toSignal } from '@angular/core/rxjs-interop';
import { filter, map } from 'rxjs';
import { AuthService } from '../core/auth.service';
import { homeFor } from '../core/guards';
import { BackButtonComponent } from '../shared/back-button.component';
import { Role, ROLE_LABEL, AppNotification } from '../core/models';
import { NotificationStore } from '../core/notification.store';
import { RealtimeService } from '../core/realtime.service';
import { IconComponent } from '../shared/icon.component';
import { AlertService } from '../core/alert.service';
import { initials, TimeAgoPipe } from '../shared/format';

interface NavItem {
  label: string;
  icon: string;
  link: string;
  query?: Record<string, string>;
  roles?: Role[];
}

const REPORTERS: Role[] = ['STUDENT', 'LECTURER', 'STAFF'];
const DESK: Role[] = ['EMERGENCY_COORDINATOR', 'ADMIN'];

const NOT_ADMIN: Role[] = ['STUDENT', 'LECTURER', 'STAFF', 'EMERGENCY_COORDINATOR', 'SECURITY_OFFICER'];
const REPORTING: Role[] = [...REPORTERS, 'EMERGENCY_COORDINATOR', 'SECURITY_OFFICER'];

const NAV: { heading: string | null; items: NavItem[] }[] = [
  {
    heading: null,
    items: [
      { label: 'Home', icon: 'home', link: '/home', roles: [...REPORTERS] },
      { label: 'Overview', icon: 'home', link: '/overview', roles: DESK },
      { label: 'Incident board', icon: 'activity', link: '/incidents', roles: DESK },
      { label: 'My assignments', icon: 'clipboard', link: '/assignments', roles: ['SECURITY_OFFICER'] },
      { label: 'Campus map', icon: 'map', link: '/map' },
      { label: 'Notifications', icon: 'bell', link: '/notifications' },
      { label: 'Announcements', icon: 'megaphone', link: '/announcements' },
    ],
  },
  {
    heading: 'Reports',
    items: [
      { label: 'Report an emergency', icon: 'alert', link: '/report/new', roles: REPORTING },
      { label: 'Hostel and facility problem', icon: 'wrench', link: '/report/new', query: { kind: 'FACILITY' }, roles: REPORTING },
      { label: 'My reports', icon: 'file', link: '/reports', roles: REPORTING },
    ],
  },
  {
    heading: 'Coordination',
    items: [
      { label: 'Broadcast alert', icon: 'megaphone', link: '/broadcast', roles: [...DESK, 'SECURITY_OFFICER'] },
      { label: 'Analytics', icon: 'chart', link: '/analytics', roles: DESK },
    ],
  },
  {
    heading: 'Administration',
    items: [
      { label: 'Visitors', icon: 'activity', link: '/admin/visitors', roles: ['ADMIN'] },
      { label: 'Users', icon: 'users', link: '/admin/users', roles: ['ADMIN'] },
      { label: 'Response teams', icon: 'shield', link: '/admin/teams', roles: ['ADMIN'] },
      { label: 'Categories', icon: 'sliders', link: '/admin/categories', roles: ['ADMIN'] },
      { label: 'Campus locations', icon: 'building', link: '/admin/locations', roles: ['ADMIN'] },
      { label: 'Emergency contacts', icon: 'phone', link: '/admin/contacts', roles: ['ADMIN'] },
      { label: 'Audit log', icon: 'history', link: '/admin/audit', roles: ['ADMIN'] },
    ],
  },
  {
    heading: 'Help and safety',
    items: [
      { label: 'Emergency contacts', icon: 'phone', link: '/contacts', roles: NOT_ADMIN },
      { label: 'Safety tips', icon: 'shield', link: '/safety' },
      { label: 'My profile', icon: 'user', link: '/profile' },
    ],
  },
];

@Component({
  selector: 'app-shell',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, IconComponent, TimeAgoPipe, BackButtonComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(document:click)': 'onDocumentClick($event)', '(document:keydown.escape)': 'closeMenus()' },
  template: `
    <a href="#main" class="sr-only z-[70] rounded bg-white px-3 py-2 text-sm focus:not-sr-only focus:fixed focus:top-2 focus:left-2">Skip to content</a>

    @if (navigating()) {
      <div class="fixed inset-x-0 top-0 z-[55] h-1 animate-pulse bg-accent-500" role="progressbar" aria-label="Loading page"></div>
      <p class="fixed top-3 left-1/2 z-[55] -translate-x-1/2 rounded-full bg-brand-700 px-4 py-1.5 text-sm font-medium text-white" role="status">Opening…</p>
    }

    <!-- Sidebar -->
    @if (menuOpen()) {
      <div class="fixed inset-0 z-30 animate-fade-in bg-slate-900/50 lg:hidden" (click)="menuOpen.set(false)" aria-hidden="true"></div>
    }
    <aside
      class="fixed inset-y-0 left-0 z-40 flex w-64 flex-col border-r border-line bg-white text-ink transition-transform duration-200 lg:translate-x-0"
      [class.-translate-x-full]="!menuOpen()"
      aria-label="Primary"
    >
      <div class="flex h-16 shrink-0 items-center gap-2.5 px-5">
        <span class="flex size-8 items-center justify-center rounded-full bg-brand-700 text-white"><app-icon name="alert" class="size-[18px]" /></span>
        <span class="text-[15px] leading-tight font-semibold">Campus Emergency<br /><span class="text-xs font-normal text-muted">Reporting &amp; Response</span></span>
      </div>

      @if (canReport()) {
        <div class="px-3 pb-2">
          <a routerLink="/report/new" class="btn-accent btn-lg w-full !min-h-11 text-sm" (click)="menuOpen.set(false)">
            <app-icon name="alert" class="size-[18px]" /> Report an emergency
          </a>
        </div>
      }

      <nav class="flex-1 space-y-5 overflow-y-auto px-3 py-3">
        @for (group of nav(); track $index) {
          <div>
            @if (group.heading) {
              <p class="mb-1.5 px-3 text-[11px] font-semibold tracking-wider text-slate-400 uppercase">{{ group.heading }}</p>
            }
            <ul class="space-y-0.5">
              @for (item of group.items; track item.link) {
                <li>
                  <a [routerLink]="item.link" [queryParams]="item.query" routerLinkActive="active" [routerLinkActiveOptions]="{ paths: 'subset', queryParams: 'exact', fragment: 'ignored', matrixParams: 'ignored' }" class="nav-link" (click)="menuOpen.set(false)">
                    <app-icon [name]="item.icon" class="size-[18px]" />
                    <span class="flex-1">{{ item.label }}</span>
                    @if (item.link === '/notifications' && store.unread() > 0) {
                      <span class="rounded-full bg-accent-500 px-1.5 py-px text-[11px] leading-4 font-semibold text-ink">{{ store.unread() }}</span>
                    }
                    @if (item.link === '/announcements' && store.unreadAnnouncements() > 0) {
                      <span class="rounded-full bg-accent-500 px-1.5 py-px text-[11px] leading-4 font-semibold text-ink">{{ store.unreadAnnouncements() }}</span>
                    }
                  </a>
                </li>
              }
            </ul>
          </div>
        }
      </nav>

      <div class="border-t border-line p-3">
        <a routerLink="/profile" class="flex items-center gap-3 rounded-xl p-2 hover:bg-brand-50" (click)="menuOpen.set(false)">
          @if (auth.user()?.avatar; as pic) {
            <img [src]="pic" alt="" class="size-9 rounded-full object-cover" />
          } @else {
            <span class="flex size-9 items-center justify-center rounded-full bg-brand-100 text-sm font-semibold text-ink">{{ userInitials() }}</span>
          }
          <span class="min-w-0 flex-1">
            <span class="block truncate text-sm font-medium">{{ auth.user()?.fullName }}</span>
            <span class="block truncate text-xs text-muted">{{ roleLabel() }}</span>
          </span>
        </a>
        <button type="button" class="nav-link mt-1 w-full text-red-600 hover:bg-red-50 hover:text-red-700" (click)="signOut()">
          <app-icon name="logout" class="size-[18px]" /> Sign out
        </button>
      </div>
    </aside>

    <div class="lg:pl-64">
      <!-- Top bar -->
      <header class="sticky top-0 z-20 flex h-16 items-center gap-3 border-b border-line bg-white/95 px-4 backdrop-blur sm:px-6">
        <button type="button" class="btn-ghost -ml-2 !px-2 lg:hidden" aria-label="Open menu" (click)="menuOpen.set(true)">
          <app-icon name="menu" class="size-6" />
        </button>
        @if (url().split('?')[0] !== home()) {
          <app-back-button [fallback]="home()" />
        }
        <span class="flex-1"></span>

        <a routerLink="/safety" class="btn-ghost !px-3 text-sm" aria-label="Safety tips">
          <app-icon name="shield" class="size-5" /> <span class="hidden sm:inline">Safety tips</span>
        </a>

        <div class="relative">
          <button
            type="button"
            class="btn-ghost relative !px-2.5"
            aria-label="Notifications"
            [attr.aria-expanded]="bellOpen()"
            aria-haspopup="true"
            (click)="toggleBell($event)"
          >
            <app-icon name="bell" class="size-[22px]" />
            @if (store.unread() > 0) {
              <span class="absolute top-1 right-1 flex min-w-[18px] items-center justify-center rounded-full bg-accent-500 px-1 text-[11px] leading-[18px] font-semibold text-ink">{{ store.unread() > 99 ? '99+' : store.unread() }}</span>
            }
          </button>

          @if (bellOpen()) {
            <div class="absolute right-0 mt-2 w-[min(22rem,calc(100vw-2rem))] animate-fade-up rounded-lg border border-line bg-white shadow-xl" role="menu">
              <div class="flex items-center justify-between border-b border-line px-4 py-3">
                <p class="text-sm font-semibold">Notifications</p>
                <button type="button" class="text-xs font-medium text-brand-700 hover:underline disabled:opacity-40" [disabled]="!store.unread()" (click)="store.markAllRead()">Mark all read</button>
              </div>
              <ul class="max-h-96 divide-y divide-line overflow-y-auto">
                @for (n of store.items().slice(0, 8); track n.id) {
                  <li>
                    <button type="button" class="flex w-full gap-3 px-4 py-3 text-left hover:bg-slate-50" (click)="open(n)">
                      <span class="mt-1.5 size-2 shrink-0 rounded-full" [class]="n.readAt ? 'bg-transparent' : 'bg-brand-600'"></span>
                      <span class="min-w-0 flex-1">
                        <span class="block text-sm" [class]="n.readAt ? 'text-slate-700' : 'font-semibold text-slate-900'">{{ n.title }}</span>
                        <span class="block truncate text-[13px] text-slate-500">{{ n.body }}</span>
                        <span class="mt-0.5 block text-xs text-slate-400">{{ n.createdAt | timeAgo }}</span>
                      </span>
                    </button>
                  </li>
                } @empty {
                  <li class="px-4 py-8 text-center text-sm text-slate-500">You're all caught up.</li>
                }
              </ul>
              <a routerLink="/notifications" class="block border-t border-line px-4 py-2.5 text-center text-sm font-medium text-brand-700 hover:bg-slate-50" (click)="closeMenus()">View all</a>
            </div>
          }
        </div>
      </header>

      @if (store.alert(); as alert) {
        <div class="flex animate-fade-in items-center gap-3 bg-alert-600 px-4 py-2.5 text-sm text-white sm:px-6" role="alert">
          <app-icon name="alert" class="size-5" />
          <p class="min-w-0 flex-1 truncate"><strong>{{ alert.title }}</strong> <span class="opacity-90">· {{ alert.body }}</span></p>
          @if (alert.emergencyId) {
            <a [routerLink]="['/incidents', alert.emergencyId]" class="rounded bg-white/15 px-2.5 py-1 font-medium hover:bg-white/25" (click)="store.dismissAlert()">Open</a>
          }
          <button type="button" class="rounded p-1 hover:bg-white/15" aria-label="Dismiss alert" (click)="store.dismissAlert()"><app-icon name="x" class="size-4" /></button>
        </div>
      }

      @if (!queue.online() || queue.count()) {
        <div class="border-b border-brand-200 bg-brand-50 px-4 py-2 text-center text-sm text-brand-800" role="status">
          @if (!queue.online()) { You are offline. Reports you write are saved on this device and sent when you reconnect. }
          @if (queue.count()) { {{ queue.count() }} report(s) waiting to be sent. }
        </div>
      }

      <main id="main" class="mx-auto w-full max-w-7xl p-4 pb-24 sm:p-6 lg:pb-8" tabindex="-1">
        <router-outlet />
      </main>
    </div>

    <!-- Always-reachable report button on small screens -->
    @if (canReport() && !onReportPage()) {
      <a routerLink="/report/new" class="btn-accent fixed right-4 bottom-4 z-20 !min-h-12 rounded-full px-5 shadow-lg lg:hidden" aria-label="Report an emergency">
        <app-icon name="alert" class="size-5" /> Report
      </a>
    }
  `,
})
export class ShellComponent {
  protected readonly auth = inject(AuthService);
  protected readonly store = inject(NotificationStore);
  protected readonly realtime = inject(RealtimeService);
  private readonly router = inject(Router);
  private readonly el = inject(ElementRef<HTMLElement>);

  protected readonly queue = inject(OfflineQueueService);
  protected readonly menuOpen = signal(false);
  protected readonly bellOpen = signal(false);

  protected readonly url = toSignal(
    this.router.events.pipe(
      filter((e): e is NavigationEnd => e instanceof NavigationEnd),
      map((e) => e.urlAfterRedirects),
    ),
    { initialValue: this.router.url },
  );
  protected readonly home = computed(() => homeFor(this.auth.role()));
  /** True from the click until the next page is ready, so a click is never silent. */
  protected readonly navigating = toSignal(
    this.router.events.pipe(
      filter((e) => e instanceof NavigationStart || e instanceof NavigationEnd || e instanceof NavigationCancel || e instanceof NavigationError),
      map((e) => e instanceof NavigationStart),
    ),
    { initialValue: false },
  );
  protected readonly onReportPage = computed(() => this.url().startsWith('/report/new'));

  /** The system administrator only manages the system; everyone else can report. */
  protected readonly canReport = computed(() => this.auth.role() !== 'ADMIN');
  protected readonly roleLabel = computed(() => (this.auth.role() ? ROLE_LABEL[this.auth.role()!] : ''));
  private readonly alerts = inject(AlertService);

  protected async signOut(): Promise<void> {
    const ok = await this.alerts.confirm({ title: 'Sign out?', text: 'You will need to sign in again to report or follow an incident.', confirmText: 'Sign out', tone: 'danger' });
    if (!ok) return;
    this.auth.logout();
    void this.alerts.success('Signed out', 'You have been signed out safely. See you soon.', 'OK', 2500);
  }

  protected readonly userInitials = computed(() => initials(this.auth.user()?.fullName ?? ''));

  protected readonly nav = computed(() => {
    const role = this.auth.role();
    return NAV.map((g) => ({ heading: g.heading, items: g.items.filter((i) => !i.roles || (role && i.roles.includes(role))) })).filter(
      (g) => g.items.length,
    );
  });

  protected toggleBell(event: Event): void {
    event.stopPropagation();
    this.bellOpen.update((v) => !v);
  }

  protected open(n: AppNotification): void {
    void this.store.markRead(n);
    this.closeMenus();
    void this.router.navigate(n.emergencyId ? ['/incidents', n.emergencyId] : ['/notifications']);
  }

  protected closeMenus(): void {
    this.bellOpen.set(false);
    this.menuOpen.set(false);
  }

  protected onDocumentClick(event: Event): void {
    if (this.bellOpen() && !(event.target as HTMLElement).closest('[role="menu"]')) this.bellOpen.set(false);
  }
}
