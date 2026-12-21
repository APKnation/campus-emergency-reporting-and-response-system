import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnDestroy,
  effect,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import type * as Leaflet from 'leaflet';
import { CampusConfig, Severity } from '../core/models';
import { TANZANIA_BOUNDS, TANZANIA_RINGS } from './tanzania';

export interface MapMarker {
  id: string;
  lat: number;
  lng: number;
  label: string;
  priority?: Severity;
  /** Colour for non-incident markers such as campus locations. */
  color?: string;
}

interface SearchHit {
  name: string;
  lat: number;
  lng: number;
}

const PRIORITY_COLOR: Record<Severity, string> = {
  CRITICAL: '#ea580c',
  HIGH: '#386995',
  MEDIUM: '#6e9a34',
  LOW: '#64748b',
};
const PICK_COLOR = '#82b440';
const DEFAULT_COLOR = '#6690b8';
const FALLBACK = { lat: -6.2195, lng: 35.81, zoom: 14 }; // University of Dodoma, when the backend sends no campus config
const NOMINATIM = 'https://nominatim.openstreetmap.org';

type LeafletModule = typeof Leaflet;

/**
 * Leaflet + OpenStreetMap map, loaded lazily so it stays out of the main bundle. No API key needed.
 * - `markers` are drawn as coloured pins (critical ones pulse).
 * - With `pickable`: search any place (Nominatim), tap the map, or drag the pin.
 *   Emits `picked` (coordinates) and `addressFound` (reverse-geocoded address).
 */
@Component({
  selector: 'app-campus-map',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="relative size-full overflow-hidden rounded-xl border border-line bg-brand-50">
      @if (pickable()) {
        <form class="absolute top-2.5 right-2.5 left-2.5 z-[1100] sm:right-auto sm:w-80" (submit)="$event.preventDefault(); find()" role="search">
          <div class="flex gap-1.5 rounded-[8px] bg-white p-1.5 shadow-md">
            <input
              class="input min-h-10 flex-1 border-0 bg-brand-50"
              type="search"
              placeholder="Search a place or address"
              aria-label="Search a place or address"
              [value]="query()"
              (input)="query.set($any($event.target).value)"
            />
            <button type="submit" class="btn-primary btn-sm !min-h-10" [disabled]="searching()">{{ searching() ? '…' : 'Search' }}</button>
          </div>
          @if (hits().length) {
            <ul class="mt-1 max-h-56 overflow-y-auto rounded-[8px] bg-white py-1 text-sm shadow-md" role="listbox">
              @for (h of hits(); track $index) {
                <li><button type="button" class="block w-full px-3 py-2 text-left hover:bg-brand-50" (click)="pickHit(h)">{{ h.name }}</button></li>
              }
            </ul>
          }
          @if (searchMsg()) {
            <p class="mt-1 rounded-[8px] bg-white px-3 py-2 text-sm text-slate-600 shadow-md" role="status">{{ searchMsg() }}</p>
          }
        </form>
      }
      <div #host class="size-full" role="application" [attr.aria-label]="ariaLabel()"></div>
      @if (!ready()) {
        <div class="skeleton absolute inset-0" aria-hidden="true"></div>
      }
    </div>
  `,
})
export class CampusMapComponent implements AfterViewInit, OnDestroy {
  readonly config = input<CampusConfig | null>(null);
  readonly markers = input<MapMarker[]>([]);
  readonly pickable = input(false);
  readonly selected = input<{ lat: number; lng: number } | null>(null);
  readonly fitMarkers = input(true);
  readonly ariaLabel = input('Campus map');
  readonly mapType = input<'roadmap' | 'hybrid'>('roadmap');
  /** Pan and zoom to a point. Pass a new object each time to re-trigger. */
  readonly focus = input<{ lat: number; lng: number; zoom?: number } | null>(null);
  /** The viewer's own position, drawn as a blue dot. */
  readonly userPosition = input<{ lat: number; lng: number; accuracy?: number } | null>(null);
  /** Highlighted marker id. */
  readonly activeId = input<string | null>(null);
  /** Increment to fit every marker in view. */
  readonly fitSignal = input(0);

  readonly picked = output<{ lat: number; lng: number }>();
  readonly markerClick = output<string>();
  /** Street address of the chosen point, when OpenStreetMap can resolve one. */
  readonly addressFound = output<string>();

  protected readonly ready = signal(false);
  protected readonly query = signal('');
  protected readonly hits = signal<SearchHit[]>([]);
  protected readonly searching = signal(false);
  protected readonly searchMsg = signal('');

  private readonly host = viewChild.required<ElementRef<HTMLDivElement>>('host');
  private L!: LeafletModule;
  private map?: Leaflet.Map;
  private street?: Leaflet.TileLayer;
  private imagery?: Leaflet.TileLayer;
  private layer?: Leaflet.LayerGroup;
  private shown: { id: string; marker: Leaflet.Marker; el: HTMLElement }[] = [];
  private lastMarkers: MapMarker[] = [];
  private pick?: Leaflet.Marker;
  private me?: Leaflet.Marker;
  private resizeObserver?: ResizeObserver;
  private destroyed = false;

  constructor() {
    effect(() => {
      const markers = this.markers();
      const fit = this.fitMarkers();
      if (this.ready()) this.drawMarkers(markers, fit);
    });
    effect(() => {
      const point = this.selected();
      if (this.ready()) this.drawPick(point);
    });
    effect(() => {
      const cfg = this.config();
      if (this.ready() && cfg && !this.markers().length && !this.selected()) {
        this.map!.setView([cfg.centerLat, cfg.centerLng], cfg.zoom);
      }
    });
    effect(() => {
      const type = this.mapType();
      if (this.ready()) this.applyBase(type);
    });
    effect(() => {
      const f = this.focus();
      if (this.ready() && f) this.map!.setView([f.lat, f.lng], f.zoom ?? 18, { animate: true });
    });
    effect(() => {
      const u = this.userPosition();
      if (this.ready()) this.drawMe(u);
    });
    effect(() => {
      const id = this.activeId();
      if (this.ready()) this.highlight(id);
    });
    effect(() => {
      const n = this.fitSignal();
      if (this.ready() && n > 0) this.fitAll();
    });
  }

  async ngAfterViewInit(): Promise<void> {
    const mod = await import('leaflet');
    if (this.destroyed) return;
    this.L = ((mod as unknown as { default?: LeafletModule }).default ?? mod) as LeafletModule;
    const L = this.L;
    const cfg = this.config();
    this.map = L.map(this.host().nativeElement, {
      center: [cfg?.centerLat ?? FALLBACK.lat, cfg?.centerLng ?? FALLBACK.lng],
      zoom: cfg?.zoom ?? FALLBACK.zoom,
      zoomControl: true,
      // The map stays inside Tanzania, opening on the campus in Dodoma.
      maxBounds: TANZANIA_BOUNDS,
      maxBoundsViscosity: 1,
      minZoom: 5,
    });
    this.limitToTanzania();
    this.street = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    });
    this.imagery = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
      maxZoom: 19,
      attribution: 'Tiles &copy; Esri',
    });
    this.applyBase(this.mapType());
    this.layer = L.layerGroup().addTo(this.map);

    if (this.pickable()) {
      this.map.on('click', (e: Leaflet.LeafletMouseEvent) => this.choose(e.latlng.lat, e.latlng.lng));
    }
    this.resizeObserver = new ResizeObserver(() => {
      this.map?.invalidateSize();
      this.fitMinZoom();
    });
    this.resizeObserver.observe(this.host().nativeElement);
    this.ready.set(true);
  }

  /** Hide everything outside Tanzania and outline the border. */
  private limitToTanzania(): void {
    const L = this.L!;
    const rings = TANZANIA_RINGS as Leaflet.LatLngExpression[][];
    const world: Leaflet.LatLngExpression[] = [[-89, -179], [-89, 179], [89, 179], [89, -179]];
    L.polygon([world, ...rings], { stroke: false, fillColor: '#eef1f6', fillOpacity: 1, interactive: false }).addTo(this.map!);
    L.polygon(rings, { color: '#386995', weight: 2, fill: false, interactive: false }).addTo(this.map!);
    this.fitMinZoom();
  }

  /** The furthest the user can zoom out is the whole of Tanzania, no further. */
  private fitMinZoom(): void {
    if (!this.map || !this.L) return;
    const fit = this.map.getBoundsZoom(this.L.latLngBounds(TANZANIA_BOUNDS));
    this.map.setMinZoom(Math.max(5, Math.min(fit, 8)));
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.resizeObserver?.disconnect();
    this.map?.remove();
  }

  private applyBase(type: 'roadmap' | 'hybrid'): void {
    if (!this.map || !this.street || !this.imagery) return;
    const [on, off] = type === 'hybrid' ? [this.imagery, this.street] : [this.street, this.imagery];
    if (this.map.hasLayer(off)) this.map.removeLayer(off);
    if (!this.map.hasLayer(on)) on.addTo(this.map);
  }

  /* ---------------- search (Nominatim) ---------------- */

  protected async find(): Promise<void> {
    const q = this.query().trim();
    this.hits.set([]);
    this.searchMsg.set('');
    if (!q) return;
    this.searching.set(true);
    try {
      const res = await fetch(`${NOMINATIM}/search?format=jsonv2&limit=5&q=${encodeURIComponent(q)}`, { headers: { 'Accept-Language': 'en' } });
      if (!res.ok) throw new Error('bad status');
      const data = (await res.json()) as { lat: string; lon: string; display_name: string }[];
      if (!data.length) {
        this.searchMsg.set('Location not found. Try a nearby landmark or tap the map.');
      } else if (data.length === 1) {
        this.pickHit({ name: data[0].display_name, lat: +data[0].lat, lng: +data[0].lon });
      } else {
        this.hits.set(data.map((d) => ({ name: d.display_name, lat: +d.lat, lng: +d.lon })));
      }
    } catch {
      this.searchMsg.set('Search failed. Check your connection, or tap the map instead.');
    } finally {
      this.searching.set(false);
    }
  }

  protected pickHit(h: SearchHit): void {
    this.hits.set([]);
    this.searchMsg.set('');
    this.query.set(h.name.split(',').slice(0, 2).join(','));
    this.choose(h.lat, h.lng, h.name);
  }

  private choose(lat: number, lng: number, address?: string): void {
    this.picked.emit({ lat, lng });
    if (address) {
      this.addressFound.emit(address);
      return;
    }
    fetch(`${NOMINATIM}/reverse?format=jsonv2&lat=${lat}&lon=${lng}`, { headers: { 'Accept-Language': 'en' } })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { display_name?: string } | null) => {
        if (d?.display_name) this.addressFound.emit(d.display_name);
      })
      .catch(() => undefined);
  }

  /* ---------------- drawing ---------------- */

  private dot(color: string, pulse: boolean, size: number): HTMLElement {
    const el = document.createElement('div');
    el.className = `map-pin ${pulse ? 'critical' : ''}`;
    el.style.cssText = `width:${size}px;height:${size}px;background:${color}`;
    return el;
  }

  private icon(el: HTMLElement, size: number): Leaflet.DivIcon {
    return this.L.divIcon({ className: '', html: el, iconSize: [size, size], iconAnchor: [size / 2, size / 2] });
  }

  private drawMarkers(markers: MapMarker[], fit: boolean): void {
    const L = this.L;
    this.layer!.clearLayers();
    this.lastMarkers = markers;
    this.shown = markers.map((m) => {
      const color = m.priority ? PRIORITY_COLOR[m.priority] : (m.color ?? DEFAULT_COLOR);
      const size = m.priority === 'CRITICAL' ? 22 : m.priority ? 18 : 14;
      const el = this.dot(color, m.priority === 'CRITICAL', size);
      const marker = L.marker([m.lat, m.lng], { icon: this.icon(el, size), title: m.label, keyboard: true }).addTo(this.layer!);
      marker.bindTooltip(m.label, { direction: 'top', offset: [0, -size / 2] });
      marker.on('click', () => this.markerClick.emit(m.id));
      return { id: m.id, marker, el };
    });
    this.highlight(this.activeId());
    if (fit && markers.length && !this.selected()) this.fitAll();
  }

  private fitAll(): void {
    if (!this.lastMarkers.length) return;
    const bounds = this.L.latLngBounds(this.lastMarkers.map((m) => [m.lat, m.lng] as [number, number]));
    this.map!.fitBounds(bounds, { padding: [56, 56], maxZoom: 18 });
  }

  private highlight(id: string | null): void {
    for (const s of this.shown) {
      const on = s.id === id;
      s.el.classList.toggle('active', on);
      s.marker.setZIndexOffset(on ? 1000 : 0);
    }
  }

  private meCircle?: Leaflet.Circle;

  private drawMe(point: { lat: number; lng: number; accuracy?: number } | null): void {
    this.me?.remove();
    this.me = undefined;
    this.meCircle?.remove();
    this.meCircle = undefined;
    if (!point) return;
    if (point.accuracy && point.accuracy > 15) {
      this.meCircle = this.L.circle([point.lat, point.lng], { radius: point.accuracy, color: '#386995', weight: 1, fillColor: '#386995', fillOpacity: 0.12, interactive: false }).addTo(this.map!);
    }
    const el = document.createElement('div');
    el.className = 'me-dot';
    this.me = this.L.marker([point.lat, point.lng], { icon: this.icon(el, 16), title: 'You are here', zIndexOffset: 900, interactive: false }).addTo(this.map!);
  }

  private drawPick(point: { lat: number; lng: number } | null): void {
    const L = this.L;
    this.pick?.remove();
    this.pick = undefined;
    if (!point) return;
    this.pick = L.marker([point.lat, point.lng], {
      icon: this.icon(this.dot(PICK_COLOR, false, 24), 24),
      draggable: this.pickable(),
      title: 'Selected location',
    }).addTo(this.map!);
    this.pick.on('dragend', () => {
      const p = this.pick!.getLatLng();
      this.choose(p.lat, p.lng);
    });
    this.map!.setView([point.lat, point.lng], Math.max(this.map!.getZoom(), 17), { animate: true });
  }
}
