import { Injectable, effect, inject, signal, untracked } from '@angular/core';
import { Subject } from 'rxjs';
import { io, Socket } from 'socket.io-client';
import { AuthService } from './auth.service';
import { REALTIME_URL } from './env';
import { Announcement, AppNotification, EmergencySignal } from './models';

/**
 * One Socket.IO connection per signed-in session. Socket.IO reconnects by itself;
 * on every reconnect we re-join watched incidents and tell listeners to refetch,
 * so nothing sent while the user was offline is missed (notifications are stored server-side).
 */
@Injectable({ providedIn: 'root' })
export class RealtimeService {
  private readonly auth = inject(AuthService);
  private socket: Socket | null = null;
  private hasConnected = false;
  private readonly watched = new Set<string>();

  readonly connected = signal(false);

  readonly emergency$ = new Subject<{ event: 'created' | 'updated'; data: EmergencySignal }>();
  readonly message$ = new Subject<{ emergencyId: string; messageId: string }>();
  readonly notification$ = new Subject<AppNotification>();
  readonly announcement$ = new Subject<Announcement>();
  /** Fires after a dropped connection comes back. */
  readonly reconnected$ = new Subject<void>();

  constructor() {
    effect(() => {
      const token = this.auth.token();
      untracked(() => (token ? this.connect(token) : this.disconnect()));
    });
  }

  watchIncident(id: string): void {
    this.watched.add(id);
    this.socket?.emit('incident:join', { emergencyId: id });
  }

  unwatchIncident(id: string): void {
    this.watched.delete(id);
    this.socket?.emit('incident:leave', { emergencyId: id });
  }

  private connect(token: string): void {
    this.disconnect();
    const socket = io(REALTIME_URL, { auth: { token }, transports: ['websocket', 'polling'] });
    this.socket = socket;

    socket.on('connect', () => {
      this.connected.set(true);
      this.watched.forEach((id) => socket.emit('incident:join', { emergencyId: id }));
      if (this.hasConnected) this.reconnected$.next();
      this.hasConnected = true;
    });
    socket.on('disconnect', () => this.connected.set(false));
    socket.on('auth:error', () => this.connected.set(false));

    for (const event of ['created', 'updated'] as const) {
      socket.on(`emergency:${event}`, (data: EmergencySignal) => this.emergency$.next({ event, data }));
    }
    socket.on('incident:message', (data: { emergencyId: string; messageId: string }) => this.message$.next(data));
    socket.on('notification:new', (n: AppNotification) => this.notification$.next(n));
    socket.on('announcement:new', (a: Announcement) => this.announcement$.next(a));
  }

  private disconnect(): void {
    this.socket?.removeAllListeners();
    this.socket?.disconnect();
    this.socket = null;
    this.hasConnected = false;
    this.connected.set(false);
  }
}
