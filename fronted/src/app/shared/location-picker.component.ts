import { ChangeDetectionStrategy, Component, inject, input, model, signal } from '@angular/core';
import { ApiService } from '../core/api.service';
import { CampusConfig } from '../core/models';
import { CampusMapComponent } from './campus-map.component';
import { IconComponent } from './icon.component';

export interface UserLocation {
  latitude: number;
  longitude: number;
  name: string;
}

/**
 * Lets a person say where they are: one tap for the device location,
 * or a pin on the map when GPS is denied or unavailable.
 */
@Component({
  selector: 'app-location-picker',
  imports: [CampusMapComponent, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="space-y-3">
      <div class="flex flex-wrap items-center gap-2">
        <button type="button" class="btn-secondary btn-sm" (click)="useCurrent()" [disabled]="locating()" [class.is-loading]="locating()">
          <app-icon name="pin" class="size-4" /> {{ locating() ? 'Locating…' : 'Use my current location' }}
        </button>
        <button type="button" class="btn-ghost btn-sm" (click)="toggleMap()" [attr.aria-expanded]="showMap()">
          {{ showMap() ? 'Hide map' : 'Choose on map' }}
        </button>
      </div>

      @if (message()) {
        <p class="text-sm text-alert-700" role="alert">{{ message() }}</p>
      }

      @if (value(); as v) {
        <p class="flex items-start gap-2 rounded-md border border-line bg-brand-50 p-3 text-sm text-ink" aria-live="polite">
          <app-icon name="pin" class="mt-0.5 size-4 shrink-0 text-brand-700" />
          <span class="min-w-0"><span class="block break-words font-medium">{{ v.name }}</span><span class="text-muted">{{ v.latitude.toFixed(5) }}, {{ v.longitude.toFixed(5) }}</span></span>
        </p>
      }

      @if (showMap()) {
        <div class="h-64 overflow-hidden rounded-md border border-line">
          <app-campus-map
            [config]="config()"
            [pickable]="true"
            [selected]="selectedPoint()"
            [focus]="focus()"
            ariaLabel="Tap the map to set your location"
            (picked)="setPoint($event.lat, $event.lng)"
            (addressFound)="setName($event)"
          />
        </div>
        <p class="hint">Tap the map to drop a pin where you are.</p>
      }
    </div>
  `,
})
export class LocationPickerComponent {
  private readonly api = inject(ApiService);

  readonly value = model<UserLocation | null>(null);
  /** Optional campus centre; loaded on demand when the map is opened. */
  readonly campus = input<CampusConfig | null>(null);

  protected readonly locating = signal(false);
  protected readonly showMap = signal(false);
  protected readonly message = signal('');
  protected readonly loaded = signal<CampusConfig | null>(null);
  protected readonly focus = signal<{ lat: number; lng: number; zoom?: number } | null>(null);

  protected config(): CampusConfig | null {
    return this.campus() ?? this.loaded();
  }

  protected selectedPoint(): { lat: number; lng: number } | null {
    const v = this.value();
    return v ? { lat: v.latitude, lng: v.longitude } : null;
  }

  protected async toggleMap(): Promise<void> {
    this.showMap.update((s) => !s);
    if (this.showMap() && !this.config()) {
      try {
        this.loaded.set(await this.api.campusConfig());
      } catch {
        /* the map falls back to its default centre */
      }
    }
  }

  protected useCurrent(): void {
    this.message.set('');
    if (!('geolocation' in navigator)) {
      this.message.set('Your device cannot share its location. Choose a point on the map instead.');
      this.showMap.set(true);
      void this.toggleMapLoadOnly();
      return;
    }
    this.locating.set(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        this.locating.set(false);
        const { latitude, longitude } = pos.coords;
        this.focus.set({ lat: latitude, lng: longitude, zoom: 17 });
        this.setPoint(latitude, longitude);
      },
      (err) => {
        this.locating.set(false);
        this.message.set(
          err.code === err.PERMISSION_DENIED
            ? 'Location permission was denied. Allow it in your browser, or choose a point on the map.'
            : 'We could not get your location. Choose a point on the map instead.',
        );
        this.showMap.set(true);
        void this.toggleMapLoadOnly();
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 },
    );
  }

  private async toggleMapLoadOnly(): Promise<void> {
    if (this.config()) return;
    try {
      this.loaded.set(await this.api.campusConfig());
    } catch {
      /* default centre */
    }
  }

  protected setPoint(lat: number, lng: number): void {
    this.message.set('');
    this.value.set({ latitude: lat, longitude: lng, name: `${lat.toFixed(5)}, ${lng.toFixed(5)}` });
    void this.nameFor(lat, lng);
  }

  protected setName(address: string): void {
    const v = this.value();
    if (v && address) this.value.set({ ...v, name: address.slice(0, 200) });
  }

  /** Resolve a readable place name for GPS fixes (the map does this itself for taps). */
  private async nameFor(lat: number, lng: number): Promise<void> {
    if (this.showMap()) return;
    try {
      const r = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}`, { headers: { 'Accept-Language': 'en' } });
      const d = (await r.json()) as { display_name?: string };
      const cur = this.value();
      if (d.display_name && cur && cur.latitude === lat && cur.longitude === lng) this.setName(d.display_name);
    } catch {
      /* coordinates remain as the label */
    }
  }
}
