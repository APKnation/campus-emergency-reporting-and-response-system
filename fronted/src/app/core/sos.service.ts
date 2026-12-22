import { Injectable, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { AlertService } from './alert.service';
import { ApiService } from './api.service';
import { bestPosition } from '../shared/geo';
import { errorMessage } from './graphql.service';
import { OfflineQueueService } from './offline-queue.service';
import { ToastService } from './toast.service';

/** One-tap SOS: sends a critical report with the best available GPS position. */
@Injectable({ providedIn: 'root' })
export class SosService {
  private readonly api = inject(ApiService);
  private readonly queue = inject(OfflineQueueService);
  private readonly toast = inject(ToastService);
  private readonly alerts = inject(AlertService);
  private readonly router = inject(Router);

  readonly sending = signal(false);

  async send(): Promise<void> {
    if (this.sending()) return;
    const ok = await this.alerts.confirm({
      title: 'Send an SOS?',
      text: 'The emergency desk will get a critical alert with your location. Use it only if you need help now.',
      confirmText: 'Send SOS',
      cancelText: 'Not now',
      tone: 'sos',
    });
    if (!ok) return;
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
        void this.alerts.success('SOS sent', `Responders have been alerted. Your reference is ${report.reference}. Stay where it is safe.`);
        await this.router.navigate(['/incidents', report.id]);
      } else {
        void this.alerts.info('SOS saved on your phone', 'You are offline. It will be sent by itself when the connection returns. Call the emergency contacts now.', 'Open contacts').then(() => this.router.navigate(['/contacts']));
      }
    } catch (err) {
      this.toast.error('SOS could not be sent', errorMessage(err));
    } finally {
      this.sending.set(false);
    }
  }

  private position(): Promise<{ lat: number; lng: number } | null> {
    // Short wait: in an emergency a rough fix now beats a precise one later.
    return bestPosition(6000, 30).then((f) => ({ lat: f.lat, lng: f.lng })).catch(() => null);
  }
}
