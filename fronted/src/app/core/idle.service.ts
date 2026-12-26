import { Injectable, computed, effect, inject, untracked } from '@angular/core';
import { ApiService } from './api.service';
import { AuthService } from './auth.service';
import { idleLimitMs } from './env';
import { ToastService } from './toast.service';
import { TokenStore } from './token.store';

/** pointermove and friends rather than scroll: the app also scrolls by itself (chat, navigation). */
const ACTIVITY_EVENTS = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart', 'touchmove'] as const;
const CHECK_EVERY_MS = 5_000;
const PING_EVERY_MS = 30_000;
const WARN_BEFORE_MS = 60_000;

/** Signs the user out after their role's idle limit without activity in any tab, and keeps the server session alive while active. */
@Injectable({ providedIn: 'root' })
export class IdleService {
  private readonly api = inject(ApiService);
  private readonly auth = inject(AuthService);
  private readonly tokens = inject(TokenStore);
  private readonly toast = inject(ToastService);

  private readonly signedIn = computed(() => this.auth.isAuthenticated());
  private lastSeen = 0;
  private lastPing = 0;
  private warned = false;

  constructor() {
    for (const event of ACTIVITY_EVENTS) {
      window.addEventListener(event, () => this.onActivity(), { passive: true, capture: true });
    }
    // Timers are throttled in hidden tabs and stop during sleep, so check again on return.
    document.addEventListener('visibilitychange', () => this.check());

    effect((onCleanup) => {
      if (!this.signedIn()) return;
      untracked(() => {
        this.lastPing = 0;
        this.warned = false;
      });
      const timer = setInterval(() => this.check(), CHECK_EVERY_MS);
      onCleanup(() => clearInterval(timer));
    });
  }

  private onActivity(): void {
    const now = Date.now();
    // Check first: moving the mouse after an hour away must not restart the clock.
    if (now - this.lastSeen < 1_000 || !this.check()) return;
    this.lastSeen = now;
    this.warned = false;
    this.tokens.setLastActive(now);
    if (now - this.lastPing >= PING_EVERY_MS) {
      this.lastPing = now;
      void this.api.touchSession().catch(() => undefined);
    }
  }

  /** True while the session is still within the idle limit. */
  private check(): boolean {
    if (!this.signedIn()) return false;
    if (!this.tokens.get()) {
      this.auth.signOutLocally();
      return false;
    }
    const last = this.tokens.getLastActive();
    if (!last) {
      this.tokens.setLastActive(Date.now());
      return true;
    }
    const left = last + idleLimitMs(this.auth.role()) - Date.now();
    if (left <= 0) {
      this.auth.signOutIdle();
      return false;
    }
    if (left <= WARN_BEFORE_MS && !this.warned) {
      this.warned = true;
      this.toast.show('alert', 'Are you still there?', 'You will be signed out in 1 minute. Move the mouse or press a key to stay.', { duration: WARN_BEFORE_MS });
    }
    return true;
  }
}
