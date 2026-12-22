import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { debounceTime } from 'rxjs';
import { ApiService } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import { CampusConfig, CampusLocation, Emergency, LOCATION_TYPE_LABEL, LocationType } from '../../core/models';
import { RealtimeService } from '../../core/realtime.service';
import { SeverityBadgeComponent, StatusBadgeComponent } from '../../shared/badges.component';
import { CampusMapComponent, MapMarker } from '../../shared/campus-map.component';
import { IconComponent } from '../../shared/icon.component';
import { accuracyText, bestPosition, formatDistance, nearestPlace, nearestPlaces } from '../../shared/geo';
import { PageHeaderComponent } from '../../shared/ui.components';

const PLACE_COLOR = '#6690b8';
const COLLEGE_COLOR = '#213f59';

@Component({
  selector: 'app-map-page',
  imports: [CampusMapComponent, PageHeaderComponent, IconComponent, SeverityBadgeComponent, StatusBadgeComponent, DatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header title="Campus map" [subtitle]="desk() ? 'Active incidents and campus locations, updated live.' : 'Find campus buildings and get directions.'" />

    <div class="grid gap-4 lg:grid-cols-[minmax(0,1fr)_21rem]">
      <!-- Map -->
      <section class="card overflow-hidden" aria-label="Map">
        <div class="flex flex-wrap items-center gap-2 border-b border-line p-3">
          <div class="relative min-w-0 flex-1 basis-48">
            <app-icon name="search" class="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
            <input class="input pl-9" type="search" placeholder="Search buildings{{ desk() ? ' or incidents' : '' }}" aria-label="Search the map" [value]="query()" (input)="query.set($any($event.target).value)" />
          </div>

          <div class="inline-flex overflow-hidden rounded-[6px] border border-slate-300" role="group" aria-label="Map style">
            <button type="button" class="px-3 py-2 text-sm font-medium transition-colors" [class]="mapType() === 'roadmap' ? 'bg-brand-700 text-white' : 'bg-white text-slate-700 hover:bg-brand-50'" [attr.aria-pressed]="mapType() === 'roadmap'" (click)="mapType.set('roadmap')">Map</button>
            <button type="button" class="border-l border-slate-300 px-3 py-2 text-sm font-medium transition-colors" [class]="mapType() === 'hybrid' ? 'bg-brand-700 text-white' : 'bg-white text-slate-700 hover:bg-brand-50'" [attr.aria-pressed]="mapType() === 'hybrid'" (click)="mapType.set('hybrid')">Satellite</button>
          </div>

          <button type="button" class="btn-secondary" [disabled]="locating()" [class.is-loading]="locating()" (click)="locateMe()">
            <app-icon name="locate" class="size-[18px]" /> <span class="max-sm:sr-only">{{ locating() ? 'Finding you…' : 'My location' }}</span>
          </button>
          <button type="button" class="btn-secondary" (click)="fitAll()" aria-label="Show everything">
            <app-icon name="map" class="size-[18px]" /> <span class="max-sm:sr-only">Show all</span>
          </button>
        </div>

        @if (colleges().length) {
          <div class="flex items-center gap-2 overflow-x-auto border-b border-line px-3 py-2.5" role="group" aria-label="Colleges">
            <span class="shrink-0 text-xs font-semibold tracking-wide text-slate-500 uppercase">Colleges</span>
            @for (c of colleges(); track c.id) {
              <button type="button" class="chip shrink-0" [class.on]="selectedId() === 'loc:' + c.id" [title]="c.name" [attr.aria-pressed]="selectedId() === 'loc:' + c.id" (click)="select('loc:' + c.id)">{{ short(c.name) }}</button>
            }
          </div>
        }

        @if (nearest(); as n) {
          <div class="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-line bg-accent-50 px-3 py-2.5 text-sm text-slate-800" role="status">
            <app-icon name="pin" class="size-4 shrink-0 text-accent-700" />
            @if (n.meters <= 300) {
              <span>You are at <strong>{{ n.place.name }}</strong> <span class="text-slate-600">({{ typeLabel[n.place.type] }}, about {{ dist(n.meters) }} away)</span></span>
            } @else {
              <span>Nearest campus place: <strong>{{ n.place.name }}</strong>, {{ dist(n.meters) }} away.</span>
            }
            @if (userPos()?.accuracy; as acc) { <span class="text-xs text-slate-600">GPS accuracy {{ accText(acc) }}</span> }
            <button type="button" class="btn-ghost btn-sm ml-auto" (click)="select('loc:' + n.place.id)">View</button>
          </div>
          @if (alternatives().length > 1) {
            <div class="flex flex-wrap items-center gap-2 border-b border-line bg-white px-3 py-2 text-sm">
              <span class="text-slate-600">Your phone is not sure. Which one are you at?</span>
              @for (a of alternatives(); track a.place.id) {
                <button type="button" class="chip" (click)="select('loc:' + a.place.id)">{{ a.place.name }}</button>
              }
            </div>
          }
        }

        <div class="flex flex-wrap items-center gap-2 border-b border-line bg-brand-50/60 px-3 py-2.5">
          <button type="button" class="chip" [class.on]="showPlaces()" [attr.aria-pressed]="showPlaces()" (click)="showPlaces.set(!showPlaces())"><span class="size-2.5 rounded-full bg-brand-700"></span>Campus places</button>
          @if (desk()) {
            <button type="button" class="chip" [class.on]="showIncidents()" [attr.aria-pressed]="showIncidents()" (click)="showIncidents.set(!showIncidents())"><span class="size-2.5 rounded-full bg-brand-700"></span>Incidents <span class="text-slate-500">{{ incidentCount() }}</span></button>
          }
          @if (showPlaces() && types().length > 1) {
            <span class="mx-1 hidden h-5 w-px bg-line sm:block"></span>
            <button type="button" class="chip" [class.on]="!typeFilter()" [attr.aria-pressed]="!typeFilter()" (click)="typeFilter.set(null)">All types</button>
            @for (t of types(); track t) {
              <button type="button" class="chip" [class.on]="typeFilter() === t" [attr.aria-pressed]="typeFilter() === t" (click)="typeFilter.set(typeFilter() === t ? null : t)">{{ typeLabel[t] }}</button>
            }
          }
        </div>

        <div class="h-[56dvh] min-h-80 lg:h-[64dvh]">
          <app-campus-map
            [config]="config()"
            [markers]="markers()"
            [fitMarkers]="false"
            [mapType]="mapType()"
            [focus]="focus()"
            [userPosition]="userPos()"
            [activeId]="selectedId()"
            [fitSignal]="fitN()"
            ariaLabel="Map of campus locations and active incidents"
            (markerClick)="select($event)"
          />
        </div>
        @if (geoError()) {
          <p class="border-t border-line px-4 py-2 text-sm text-brand-800" role="status">{{ geoError() }}</p>
        }
        <div class="flex flex-wrap gap-x-5 gap-y-1 border-t border-line px-4 py-2.5 text-xs text-slate-600">
          @if (desk()) {
            <span><span class="mr-1.5 inline-block size-2.5 rounded-full bg-critical-500"></span>Critical incident</span>
            <span><span class="mr-1.5 inline-block size-2.5 rounded-full bg-brand-700"></span>Other active incident</span>
          }
          <span><span class="mr-1.5 inline-block size-2.5 rounded-full bg-brand-700"></span>College</span>
          <span><span class="mr-1.5 inline-block size-2.5 rounded-full bg-brand-400"></span>Block or building</span>
          <span><span class="mr-1.5 inline-block size-2.5 rounded-full bg-brand-500 ring-2 ring-brand-200"></span>You</span>
        </div>
      </section>

      <!-- Side panel -->
      <aside class="space-y-4" aria-label="Details and list">
        @if (selected(); as s) {
          <section class="card card-pad animate-fade-up" aria-live="polite">
            <div class="flex items-start justify-between gap-3">
              <div class="min-w-0">
                @if (s.kind === 'place') {
                  <p class="text-xs font-semibold tracking-wide text-brand-700 uppercase">{{ typeLabel[s.place.type] }}</p>
                  <h2 class="mt-0.5 text-lg font-semibold text-slate-900">{{ s.place.name }}</h2>
                } @else {
                  <p class="text-xs font-semibold tracking-wide text-slate-500 uppercase">{{ s.incident.reference }}</p>
                  <h2 class="mt-0.5 text-lg font-semibold text-slate-900">{{ s.incident.title }}</h2>
                }
              </div>
              <button type="button" class="btn-ghost btn-sm -mt-1 -mr-2 !px-2" aria-label="Close details" (click)="clear()"><app-icon name="x" class="size-[18px]" /></button>
            </div>

            @if (s.kind === 'place') {
              @if (s.place.description) { <p class="mt-2 text-sm text-slate-600">{{ s.place.description }}</p> }
            } @else {
              <div class="mt-2 flex flex-wrap gap-1.5"><app-severity-badge [value]="s.incident.priority" /><app-status-badge [value]="s.incident.status" /></div>
              <p class="mt-2 text-sm text-slate-600">{{ s.incident.locationDescription || s.incident.location?.name || 'Pinned on the map' }}</p>
              <p class="mt-1 text-xs text-slate-500">Reported {{ s.incident.createdAt | date: 'd MMM, HH:mm' }}</p>
            }

            <div class="mt-4 flex flex-wrap gap-2">
              @if (s.kind === 'incident') { <button type="button" class="btn-primary btn-sm" (click)="openIncident(s.incident.id)">Open incident</button> }
              <a class="btn-secondary btn-sm" target="_blank" rel="noopener noreferrer" [href]="directionsUrl(s.lat, s.lng)">Directions</a>
            </div>
          </section>
        }

        <section class="card overflow-hidden" aria-label="Results">
          <div class="flex items-center justify-between border-b border-line px-4 py-2.5">
            <h2 class="text-sm font-semibold text-slate-900">{{ desk() ? 'Places and incidents' : 'Campus places' }}</h2>
            <span class="text-xs text-slate-500">{{ listItems().length }}</span>
          </div>
          @if (!listItems().length) {
            <p class="px-4 py-8 text-center text-sm text-slate-500">{{ loaded() ? 'Nothing matches your search.' : 'Loading…' }}</p>
          } @else {
            <ul class="max-h-80 divide-y divide-line overflow-y-auto lg:max-h-[46dvh]">
              @for (i of listItems(); track i.id) {
                <li>
                  <button type="button" class="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-brand-50" [class.bg-brand-50]="selectedId() === i.id" (click)="select(i.id)">
                    <span class="size-2.5 shrink-0 rounded-full" [style.background]="i.color"></span>
                    <span class="min-w-0 flex-1">
                      <span class="block truncate text-sm font-medium text-slate-900">{{ i.title }}</span>
                      <span class="block truncate text-xs text-slate-500">{{ i.sub }}</span>
                    </span>
                    <app-icon name="chevron-right" class="size-4 shrink-0 text-slate-400" />
                  </button>
                </li>
              }
            </ul>
          }
        </section>
      </aside>
    </div>
  `,
})
export class MapPageComponent {
  private readonly api = inject(ApiService);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly realtime = inject(RealtimeService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly typeLabel = LOCATION_TYPE_LABEL;
  protected readonly config = signal<CampusConfig | null>(null);
  private readonly places = signal<CampusLocation[]>([]);
  private readonly incidents = signal<Emergency[]>([]);
  protected readonly loaded = signal(false);
  protected readonly desk = computed(() => this.auth.hasRole('ADMIN', 'EMERGENCY_COORDINATOR', 'SECURITY_OFFICER'));

  protected readonly query = signal('');
  protected readonly typeFilter = signal<LocationType | null>(null);
  protected readonly showPlaces = signal(true);
  protected readonly showIncidents = signal(true);
  protected readonly mapType = signal<'roadmap' | 'hybrid'>('roadmap');
  protected readonly selectedId = signal<string | null>(null);
  protected readonly focus = signal<{ lat: number; lng: number; zoom?: number } | null>(null);
  protected readonly userPos = signal<{ lat: number; lng: number; accuracy?: number } | null>(null);
  protected readonly accText = accuracyText;
  /** When the GPS reading is rough, several places could be the right one. */
  protected readonly alternatives = computed(() => {
    const u = this.userPos();
    if (!u?.accuracy || u.accuracy <= 40) return [];
    return nearestPlaces(this.places(), u, 4).filter((n) => n.meters <= u.accuracy! + 60);
  });
  protected readonly fitN = signal(0);
  protected readonly locating = signal(false);
  protected readonly geoError = signal('');

  protected readonly colleges = computed(() => this.places().filter((p) => p.type === 'COLLEGE'));
  protected readonly nearest = computed(() => {
    const u = this.userPos();
    return u ? nearestPlace(this.places(), u) : null;
  });
  protected readonly types = computed(() => [...new Set(this.places().map((p) => p.type))]);
  protected readonly incidentCount = computed(() => this.incidents().filter((e) => e.latitude !== null && e.longitude !== null).length);

  private readonly visiblePlaces = computed(() => {
    const q = this.query().trim().toLowerCase();
    const t = this.typeFilter();
    if (!this.showPlaces()) return [];
    return this.places().filter((p) => (!t || p.type === t) && (!q || `${p.name} ${p.description ?? ''}`.toLowerCase().includes(q)));
  });
  private readonly visibleIncidents = computed(() => {
    const q = this.query().trim().toLowerCase();
    if (!this.showIncidents() || !this.desk()) return [];
    return this.incidents().filter(
      (e) => e.latitude !== null && e.longitude !== null && (!q || `${e.reference} ${e.title} ${e.locationDescription ?? ''}`.toLowerCase().includes(q)),
    );
  });

  protected readonly markers = computed<MapMarker[]>(() => [
    ...this.visiblePlaces().map((p) => ({ id: `loc:${p.id}`, lat: p.latitude, lng: p.longitude, label: p.name, color: p.type === 'COLLEGE' ? COLLEGE_COLOR : PLACE_COLOR })),
    ...this.visibleIncidents().map((e) => ({ id: e.id, lat: e.latitude!, lng: e.longitude!, label: `${e.reference} · ${e.title}`, priority: e.priority })),
  ]);

  protected readonly listItems = computed(() => [
    ...this.visibleIncidents().map((e) => ({
      id: e.id,
      title: e.title,
      sub: `${e.reference} · ${e.locationDescription || e.location?.name || 'On map'}`,
      color: e.priority === 'CRITICAL' ? '#ea580c' : '#386995',
    })),
    ...this.visiblePlaces().map((p) => ({ id: `loc:${p.id}`, title: p.name, sub: LOCATION_TYPE_LABEL[p.type], color: PLACE_COLOR })),
  ]);

  protected readonly selected = computed(() => {
    const id = this.selectedId();
    if (!id) return null;
    if (id.startsWith('loc:')) {
      const place = this.places().find((p) => `loc:${p.id}` === id);
      return place ? ({ kind: 'place', place, lat: place.latitude, lng: place.longitude } as const) : null;
    }
    const incident = this.incidents().find((e) => e.id === id);
    return incident && incident.latitude !== null && incident.longitude !== null
      ? ({ kind: 'incident', incident, lat: incident.latitude, lng: incident.longitude } as const)
      : null;
  });

  constructor() {
    void this.api.campusConfig().then((c) => this.config.set(c)).catch(() => undefined);
    void this.api.locations().then((l) => this.places.set(l)).catch(() => undefined).finally(() => this.loaded.set(true));
    void this.loadIncidents();
    this.realtime.emergency$.pipe(debounceTime(500), takeUntilDestroyed(this.destroyRef)).subscribe(() => void this.loadIncidents());
  }

  private async loadIncidents(): Promise<void> {
    if (!this.desk()) return;
    try {
      this.incidents.set((await this.api.emergencies({ activeOnly: true, limit: 200 })).items);
    } catch {
      /* keep last */
    }
  }

  protected short(name: string): string {
    return /\(([^)]+)\)/.exec(name)?.[1] ?? name;
  }

  protected dist = formatDistance;

  protected select(id: string): void {
    this.selectedId.set(id);
    const s = this.selected();
    if (s) this.focus.set({ lat: s.lat, lng: s.lng, zoom: 18 });
  }

  protected clear(): void {
    this.selectedId.set(null);
  }

  protected fitAll(): void {
    this.selectedId.set(null);
    this.fitN.update((n) => n + 1);
  }

  protected openIncident(id: string): void {
    void this.router.navigate(['/incidents', id]);
  }

  protected directionsUrl(lat: number, lng: number): string {
    return `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;
  }

  protected locateMe(): void {
    this.geoError.set('');
    if (!('geolocation' in navigator)) {
      this.geoError.set('Your browser cannot share its location.');
      return;
    }
    this.locating.set(true);
    bestPosition(15000, 20, (fix) => {
      // Show the rough position straight away, then refine it as better readings arrive.
      this.userPos.set(fix);
      this.focus.set({ lat: fix.lat, lng: fix.lng, zoom: 17 });
    })
      .then((fix) => {
        this.userPos.set(fix);
        this.focus.set({ lat: fix.lat, lng: fix.lng, zoom: 18 });
      })
      .catch((err: GeolocationPositionError | Error) => {
        this.geoError.set('code' in err && err.code === 1 ? 'Location access was blocked in your browser settings.' : 'We could not find your location. Move near a window or outdoors and try again.');
      })
      .finally(() => this.locating.set(false));
  }
}
