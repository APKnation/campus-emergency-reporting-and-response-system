import { Injectable, signal } from '@angular/core';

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
  private nextId = 1;
  readonly toasts = signal<Toast[]>([]);

  show(kind: ToastKind, title: string, message?: string, options: { link?: string; duration?: number } = {}): void {
    const toast: Toast = { id: this.nextId++, kind, title, message, link: options.link };
    this.toasts.update((list) => [...list.slice(-3), toast]);
    const duration = options.duration ?? (kind === 'error' || kind === 'alert' ? 8000 : 4500);
    if (duration > 0) setTimeout(() => this.dismiss(toast.id), duration);
  }

  success(title: string, message?: string): void {
    this.show('success', title, message);
  }

  error(title: string, message?: string): void {
    this.show('error', title, message);
  }

  info(title: string, message?: string, link?: string): void {
    this.show('info', title, message, { link });
  }

  dismiss(id: number): void {
    this.toasts.update((list) => list.filter((t) => t.id !== id));
  }
}
