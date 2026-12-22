import { Injectable, inject, signal } from '@angular/core';
import { AlertService } from './alert.service';

export type ToastKind = 'success' | 'error' | 'info' | 'alert';

export interface Toast {
  id: number;
  kind: ToastKind;
  title: string;
  message?: string;
  link?: string;
}

@Injectable({ providedIn: 'root' })
export class ToastService {
  private readonly alerts = inject(AlertService);
  private nextId = 1;
  readonly toasts = signal<Toast[]>([]);

  show(kind: ToastKind, title: string, message?: string, options: { link?: string; duration?: number } = {}): void {
    const toast: Toast = { id: this.nextId++, kind, title, message, link: options.link };
    this.toasts.update((list) => [...list.slice(-3), toast]);
    const duration = options.duration ?? (kind === 'error' || kind === 'alert' ? 8000 : 4500);
    if (duration > 0) setTimeout(() => this.dismiss(toast.id), duration);
  }

  /** The result of something the person just did: a pop-up they cannot miss. */
  success(title: string, message?: string): void {
    void this.alerts.success(title, message, 'OK', 3000);
  }

  error(title: string, message?: string): void {
    void this.alerts.error(title, message);
  }

  info(title: string, message?: string, link?: string): void {
    this.show('info', title, message, { link });
  }

  dismiss(id: number): void {
    this.toasts.update((list) => list.filter((t) => t.id !== id));
  }
}
