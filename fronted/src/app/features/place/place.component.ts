import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { ApiService } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import { CampusLocation, Emergency, Role } from '../../core/models';
import { IconComponent } from '../../shared/icon.component';
import { IncidentCardComponent } from '../../shared/incident-card.component';
import { EmptyStateComponent, PageHeaderComponent } from '../../shared/ui.components';

interface Shortcut {
  label: string;
  hint: string;
  icon: string;
  link: string;
  query?: Record<string, string>;
  /** Left out means everyone. The route guards and the server still enforce access. */
  roles?: Role[];
}

const DESK: Role[] = ['EMERGENCY_COORDINATOR', 'ADMIN'];
const REPORTING: Role[] = ['STUDENT', 'LECTURER', 'STAFF', 'EMERGENCY_COORDINATOR', 'SECURITY_OFFICER'];

/** Where a scanned place code leads: the place, plus what this user's role can do about it. */
@Component({
  selector: 'app-place',
  imports: [RouterLink, IconComponent, IncidentCardComponent, EmptyStateComponent, PageHeaderComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (loading()) {
      <div class="space-y-3"><div class="skeleton h-16"></div><div class="skeleton h-40"></div></div>
    } @else if (!place()) {
      <app-empty-state icon="pin" title="Place not found" message="This code may belong to a place that was removed." />
    } @else {
      @let p = place()!;
      <app-page-header [title]="p.name" [subtitle]="p.description ?? 'You scanned the code for this campus place.'">
        <a class="btn-secondary" target="_blank" rel="noopener" [href]="mapUrl()"><app-icon name="map" class="size-4" /> Open in map</a>
      </app-page-header>

      <ul class="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
        @for (s of shortcuts(); track s.label) {
          <li class="min-w-0">
            <a [routerLink]="s.link" [queryParams]="s.query ?? {}" class="card flex h-full items-center gap-3 p-4 hover:border-brand-300">
              <span class="flex size-11 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-700"><app-icon [name]="s.icon" class="size-5" /></span>
              <span class="min-w-0"><span class="block font-semibold">{{ s.label }}</span><span class="block text-sm text-muted">{{ s.hint }}</span></span>
            </a>
          </li>
        }
      </ul>

      @if (isDesk) {
        <section class="mt-6" aria-label="Incidents at this place">
          <h2 class="mb-3 text-base font-semibold">Latest incidents here @if (total()) { <span class="text-muted">({{ total() }})</span> }</h2>
          @if (failed()) {
            <p class="text-sm text-alert-700" role="alert">Incidents could not be loaded.</p>
          } @else {
            <div class="space-y-3">
              @for (e of incidents(); track e.id) { <app-incident-card [emergency]="e" /> } @empty { <p class="text-sm text-muted">No incidents have been reported here.</p> }
            </div>
          }
        </section>
      }
    }
  `,
})
export class PlaceComponent {
  private readonly api = inject(ApiService);
  private readonly auth = inject(AuthService);
  private readonly id = inject(ActivatedRoute).snapshot.paramMap.get('id') ?? '';

  protected readonly isDesk = this.auth.hasRole(...DESK);
  protected readonly loading = signal(true);
  protected readonly place = signal<CampusLocation | null>(null);
  protected readonly incidents = signal<Emergency[]>([]);
  protected readonly total = signal(0);
  protected readonly failed = signal(false);

  protected readonly mapUrl = computed(() => {
    const p = this.place();
    return p ? `https://www.openstreetmap.org/?mlat=${p.latitude}&mlon=${p.longitude}#map=18/${p.latitude}/${p.longitude}` : '';
  });

  protected readonly shortcuts = computed(() => {
    const all: Shortcut[] = [
      { label: 'Report an emergency here', hint: 'This place is already selected', icon: 'alert', link: '/report/new', query: { loc: this.id }, roles: REPORTING },
      { label: 'Facility problem here', hint: 'Water, power, hostel and repairs', icon: 'wrench', link: '/report/new', query: { loc: this.id, kind: 'FACILITY' }, roles: REPORTING },
      { label: 'My assignments', hint: 'Incidents given to you', icon: 'clipboard', link: '/assignments', roles: ['SECURITY_OFFICER'] },
      { label: 'Incident board', hint: 'All open incidents', icon: 'activity', link: '/incidents', roles: DESK },
      { label: 'Broadcast alert', hint: 'Warn people on campus', icon: 'megaphone', link: '/broadcast', roles: [...DESK, 'SECURITY_OFFICER'] },
      { label: 'Analytics', hint: 'Trends and busy places', icon: 'chart', link: '/analytics', roles: DESK },
      { label: 'Users', hint: 'Accounts and roles', icon: 'users', link: '/admin/users', roles: ['ADMIN'] },
      { label: 'Campus locations', hint: 'Edit places and print codes', icon: 'building', link: '/admin/locations', roles: ['ADMIN'] },
      { label: 'Audit log', hint: 'Who did what, and where', icon: 'history', link: '/admin/audit', roles: ['ADMIN'] },
      { label: 'My reports', hint: 'Follow what you sent', icon: 'file', link: '/reports', roles: REPORTING },
      { label: 'Emergency contacts', hint: 'Call for help now', icon: 'phone', link: '/contacts' },
      { label: 'Announcements', hint: 'Campus news and alerts', icon: 'megaphone', link: '/announcements' },
      { label: 'Safety tips', hint: 'What to do in an emergency', icon: 'shield', link: '/safety' },
    ];
    return all.filter((s) => !s.roles || this.auth.hasRole(...s.roles));
  });

  constructor() {
    void this.load();
  }

  private async load(): Promise<void> {
    try {
      this.place.set((await this.api.locations()).find((l) => l.id === this.id) ?? null);
    } catch {
      this.place.set(null);
    } finally {
      this.loading.set(false);
    }
    if (!this.isDesk || !this.place()) return;
    try {
      const page = await this.api.emergencies({ locationId: this.id, limit: 5 });
      this.incidents.set(page.items);
      this.total.set(page.total);
    } catch {
      this.failed.set(true);
    }
  }
}
