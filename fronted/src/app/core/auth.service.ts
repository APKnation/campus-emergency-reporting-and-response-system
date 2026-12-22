import { Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { ApiService } from './api.service';
import { GraphqlService } from './graphql.service';
import { Role, User } from './models';
import { ToastService } from './toast.service';
import { TokenStore } from './token.store';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly api = inject(ApiService);
  private readonly tokens = inject(TokenStore);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);

  readonly token = signal<string | null>(this.tokens.get());
  readonly user = signal<User | null>(null);
  readonly isAuthenticated = computed(() => !!this.token() && !!this.user());
  readonly role = computed<Role | null>(() => this.user()?.role ?? null);

  constructor() {
    const gql = inject(GraphqlService);
    gql.unauthorized$.subscribe(() => this.expire());
    // A silent refresh produced a new access token: keep the signal (and the socket) in step.
    gql.refreshed$.subscribe((t) => this.token.set(t));
  }

  /** Runs before the first route: restores a saved session if it is still valid. */
  async restore(): Promise<void> {
    if (!this.token()) return;
    try {
      this.user.set(await this.api.me());
    } catch {
      this.clear();
    }
  }

  async login(email: string, password: string): Promise<User> {
    return this.start(await this.api.login(email, password));
  }

  async register(input: Parameters<ApiService['register']>[0]): Promise<User> {
    return this.start(await this.api.register(input));
  }

  /** Ends the session on the server first (best effort), then clears this device. */
  logout(): void {
    const refresh = this.tokens.getRefresh();
    if (this.token()) void this.api.logout(refresh).catch(() => undefined);
    this.clear();
    void this.router.navigate(['/login']);
  }

  /** Signs this account out of every device. */
  async logoutEverywhere(): Promise<void> {
    await this.api.logoutAllDevices();
    this.clear();
    void this.router.navigate(['/login']);
  }

  hasRole(...roles: Role[]): boolean {
    const role = this.role();
    return !!role && roles.includes(role);
  }

  setUser(user: User): void {
    this.user.set(user);
  }

  private start(payload: { accessToken: string; refreshToken: string; user: User }): User {
    this.tokens.set(payload.accessToken);
    this.tokens.setRefresh(payload.refreshToken);
    this.token.set(payload.accessToken);
    this.user.set(payload.user);
    return payload.user;
  }

  private expire(): void {
    if (!this.token()) return;
    this.clear();
    this.toast.info('Session expired', 'Please sign in again.');
    void this.router.navigate(['/login']);
  }

  private clear(): void {
    this.tokens.set(null);
    this.tokens.setRefresh(null);
    this.token.set(null);
    this.user.set(null);
  }
}
