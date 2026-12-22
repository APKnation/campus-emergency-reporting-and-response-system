import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ApiService } from './api.service';
import { AuthService } from './auth.service';
import { Announcement, AppNotification } from './models';
import { RealtimeService } from './realtime.service';
import { ToastService } from './toast.service';

/** Notification centre state shared by the top bar, the notifications page and the dashboard. */
@Injectable({ providedIn: 'root' })
export class NotificationStore {
  private readonly api = inject(ApiService);
  private readonly auth = inject(AuthService);
  private readonly realtime = inject(RealtimeService);
  private readonly toast = inject(ToastService);

  readonly items = signal<AppNotification[]>([]);
  readonly unread = signal(0);
  readonly loading = signal(false);
  readonly announcements = signal<Announcement[]>([]);
  /** When this user last opened the Announcements page (kept per browser). */
  private readonly seenAt = signal('');
  readonly unreadAnnouncements = computed(() => {
    const seen = this.seenAt();
    const me = this.auth.user()?.fullName;
    return this.announcements().filter((a) => a.createdAt > seen && a.authorName !== me).length;
  });
  /** Latest critical alert shown in the banner until dismissed. */
  readonly alert = signal<{ title: string; body: string; emergencyId: string | null } | null>(null);

  constructor() {
    effect(() => {
      const user = this.auth.user();
      untracked(() => {
        if (user) {
          this.seenAt.set(this.readSeen(user.id));
          void this.refresh();
        } else this.reset();
      });
    });

    this.realtime.notification$.pipe(takeUntilDestroyed()).subscribe((n) => {
      this.items.update((list) => [n, ...list.filter((x) => x.id !== n.id)].slice(0, 60));
      this.unread.update((c) => c + 1);
      const critical = n.type === 'NEW_EMERGENCY' && /critical/i.test(n.title);
      if (critical) this.alert.set({ title: n.title, body: n.body, emergencyId: n.emergencyId });
      this.toast.show(critical ? 'alert' : 'info', n.title, n.body, {
        link: n.emergencyId ? `/incidents/${n.emergencyId}` : undefined,
      });
    });

    this.realtime.announcement$.pipe(takeUntilDestroyed()).subscribe((a) => {
      this.announcements.update((list) => [a, ...list.filter((x) => x.id !== a.id)].slice(0, 50));
      this.toast.show(a.severity === 'CRITICAL' || a.severity === 'HIGH' ? 'alert' : 'info', a.title, a.body, { duration: 12000, link: '/announcements' });
    });

    // After a dropped connection, pull anything we may have missed.
    this.realtime.reconnected$.pipe(takeUntilDestroyed()).subscribe(() => void this.refresh());
  }

  async refresh(): Promise<void> {
    this.loading.set(true);
    try {
      const [page, announcements] = await Promise.all([this.api.notifications(false, 40), this.api.announcements(50)]);
      this.items.set(page.items);
      this.unread.set(page.unread);
      this.announcements.set(announcements);
    } catch {
      /* the bell simply keeps its last state; the next event or refresh recovers */
    } finally {
      this.loading.set(false);
    }
  }

  async markRead(n: AppNotification): Promise<void> {
    if (n.readAt) return;
    const now = new Date().toISOString();
    this.items.update((list) => list.map((x) => (x.id === n.id ? { ...x, readAt: now } : x)));
    this.unread.update((c) => Math.max(0, c - 1));
    try {
      await this.api.markNotificationRead(n.id);
    } catch {
      void this.refresh();
    }
  }

  async markAllRead(): Promise<void> {
    const now = new Date().toISOString();
    this.items.update((list) => list.map((x) => ({ ...x, readAt: x.readAt ?? now })));
    this.unread.set(0);
    try {
      await this.api.markAllNotificationsRead();
      this.toast.success('All notifications marked as read');
    } catch {
      void this.refresh();
    }
  }

  markAnnouncementsSeen(): void {
    const user = this.auth.user();
    const latest = this.announcements()[0]?.createdAt;
    if (!user || !latest || latest === this.seenAt()) return;
    this.seenAt.set(latest);
    try {
      localStorage.setItem(`announcements-seen:${user.id}`, latest);
    } catch {
      /* private browsing: the badge returns after a reload */
    }
  }

  private readSeen(userId: string): string {
    try {
      return localStorage.getItem(`announcements-seen:${userId}`) ?? '';
    } catch {
      return '';
    }
  }

  dismissAlert(): void {
    this.alert.set(null);
  }

  private reset(): void {
    this.items.set([]);
    this.unread.set(0);
    this.announcements.set([]);
    this.alert.set(null);
  }
}
