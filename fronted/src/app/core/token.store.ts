import { Injectable } from '@angular/core';

const KEY = 'campus-emergency.token';

/** Persists the access token. Storage can be unavailable (private mode), so every call is guarded. */
@Injectable({ providedIn: 'root' })
export class TokenStore {
  private memory: string | null = null;

  get(): string | null {
    if (this.memory) return this.memory;
    try {
      this.memory = localStorage.getItem(KEY);
    } catch {
      /* storage unavailable */
    }
    return this.memory;
  }

  set(token: string | null): void {
    this.memory = token;
    try {
      if (token) localStorage.setItem(KEY, token);
      else localStorage.removeItem(KEY);
    } catch {
      /* storage unavailable */
    }
  }
}
