import { Injectable } from '@angular/core';

const KEY = 'campus-emergency.token';
const REFRESH_KEY = 'campus-emergency.refresh';
const ACTIVE_KEY = 'campus-emergency.last-active';

/**
 * Persists the short-lived access token and the long-lived refresh token.
 * Storage can be unavailable (private mode), so every call is guarded and memory is the fallback.
 * Reads go to storage first so a token rotated in another tab is picked up.
 */
@Injectable({ providedIn: 'root' })
export class TokenStore {
  private readonly memory = new Map<string, string | null>();

  get(): string | null {
    return this.read(KEY);
  }

  set(token: string | null): void {
    this.write(KEY, token);
  }

  getRefresh(): string | null {
    return this.read(REFRESH_KEY);
  }

  setRefresh(token: string | null): void {
    this.write(REFRESH_KEY, token);
  }

  /** When the user last did something, shared by every tab. 0 if unknown. */
  getLastActive(): number {
    return Number(this.read(ACTIVE_KEY)) || 0;
  }

  setLastActive(at: number | null): void {
    this.write(ACTIVE_KEY, at ? String(at) : null);
  }

  private read(key: string): string | null {
    try {
      const v = localStorage.getItem(key);
      this.memory.set(key, v);
      return v;
    } catch {
      return this.memory.get(key) ?? null;
    }
  }

  private write(key: string, value: string | null): void {
    this.memory.set(key, value);
    try {
      if (value) localStorage.setItem(key, value);
      else localStorage.removeItem(key);
    } catch {
      /* storage unavailable */
    }
  }
}
