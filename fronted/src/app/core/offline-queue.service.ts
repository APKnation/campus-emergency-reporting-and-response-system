import { Injectable, computed, inject, signal } from '@angular/core';
import { ApiError } from './graphql.service';
import { ApiService, CreateEmergencyPayload } from './api.service';
import { ToastService } from './toast.service';

const KEY = 'ces.pending-reports';

interface Pending {
  at: string;
  payload: CreateEmergencyPayload;
}

/**
 * Keeps reports written while offline and sends them when the connection returns.
 * Only the text and location are queued; photos and files cannot be stored offline.
 */
@Injectable({ providedIn: 'root' })
export class OfflineQueueService {
  private readonly api = inject(ApiService);
  private readonly toast = inject(ToastService);

  private readonly items = signal<Pending[]>(this.read());
  private flushing = false;

  readonly online = signal(typeof navigator === 'undefined' ? true : navigator.onLine);
  readonly count = computed(() => this.items().length);

  constructor() {
    window.addEventListener('online', () => {
      this.online.set(true);
      void this.flush();
    });
    window.addEventListener('offline', () => this.online.set(false));
    if (this.items().length && this.online()) void this.flush();
  }

  /** Send now, or queue when the network is unreachable. Resolves with the saved report, or null when queued. */
  async submit(payload: CreateEmergencyPayload) {
    if (this.online()) {
      try {
        return await this.api.createEmergency(payload);
      } catch (err) {
        if (!this.isNetwork(err)) throw err;
      }
    }
    this.items.update((list) => [...list, { at: new Date().toISOString(), payload }]);
    this.write();
    return null;
  }

  async flush(): Promise<void> {
    if (this.flushing || !this.items().length) return;
    this.flushing = true;
    try {
      for (const item of [...this.items()]) {
        try {
          const report = await this.api.createEmergency(item.payload);
          this.drop(item);
          this.toast.show('success', `Queued report ${report.reference} sent`, 'It was saved while you were offline.');
        } catch (err) {
          if (this.isNetwork(err)) break;
          // Rejected by the server (expired session, invalid data): keep it out of the loop so it cannot block others.
          if (err instanceof ApiError && err.code === 'UNAUTHENTICATED') break;
          this.drop(item);
          this.toast.error('A queued report could not be sent', err instanceof ApiError ? err.message : undefined);
        }
      }
    } finally {
      this.flushing = false;
    }
  }

  private drop(item: Pending): void {
    this.items.update((list) => list.filter((i) => i !== item));
    this.write();
  }

  private isNetwork(err: unknown): boolean {
    return err instanceof ApiError && err.code === 'NETWORK';
  }

  private read(): Pending[] {
    try {
      const v = JSON.parse(localStorage.getItem(KEY) ?? '[]');
      return Array.isArray(v) ? v : [];
    } catch {
      return [];
    }
  }

  private write(): void {
    try {
      localStorage.setItem(KEY, JSON.stringify(this.items()));
    } catch {
      /* storage unavailable: the queue stays in memory for this session */
    }
  }
}
