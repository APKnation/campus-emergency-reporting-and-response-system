import { Injectable, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { ApiService } from './api.service';
import { errorMessage } from './graphql.service';
import { OfflineQueueService } from './offline-queue.service';
import { ToastService } from './toast.service';

/** One-tap SOS: sends a critical report with the best available GPS position. */
@Injectable({ providedIn: 'root' })
export class SosService {
  private readonly api = inject(ApiService);
  private readonly queue = inject(OfflineQueueService);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);

  readonly sending = signal(false);

  async send(): Promise<void> {
    if (this.sending()) return;
    this.sending.set(true);
    try {
      const categories = await this.api.categories().catch(() => []);
      const category = categories.find((c) => /security|safety|assault|threat/i.test(c.name)) ?? categories[0];
      if (!category) {
        this.toast.error('SOS could not be sent', 'No emergency categories are set up. Call the emergency contacts.');
        await this.router.navigate(['/contacts']);
        return;
      }
      const point = await this.position();
      const report = await this.queue.submit({
        categoryId: category.id,
        title: 'SOS: immediate help needed',
        description: 'SOS alert sent with one tap. The reporter needs immediate help at the location shown.',
        severity: 'CRITICAL',
        latitude: point?.lat ?? null,
        longitude: point?.lng ?? null,
        locationId: null,
        locationDescription: point ? null : 'Location unavailable (SOS alert). Contact the reporter immediately.',
        isAnonymous: false,
      });
      if (report) {
        this.toast.success(`SOS sent (${report.reference})`, 'Responders have been alerted.');
        await this.router.navigate(['/incidents', report.id]);
      } else {
        this.toast.success('SOS saved', 'You are offline. It will be sent automatically when the connection returns. Call the emergency contacts now.');
      }
    } catch (err) {
      this.toast.error('SOS could not be sent', errorMessage(err));
    } finally {
      this.sending.set(false);
    }
  }

  private position(): Promise<{ lat: number; lng: number } | null> {
    if (!('geolocation' in navigator)) return Promise.resolve(null);
    return new Promise((resolve) =>
      navigator.geolocation.getCurrentPosition(
        (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude }),
        () => resolve(null),
        { enableHighAccuracy: true, timeout: 8000, maximumAge: 30000 },
      ),
    );
  }
}
