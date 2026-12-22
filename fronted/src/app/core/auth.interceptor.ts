import { HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { API_URL } from './env';
import { TokenStore } from './token.store';

const KEY = 'ces.device-id';
let memoryId: string | null = null;

/** randomUUID exists only on https and localhost; a phone opening the app by IP address needs the fallback. */
const newId = (): string => crypto.randomUUID?.() ?? Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');

/** A random id kept in this browser, so the same phone or laptop is recognised on later visits. */
export function deviceId(): string {
  try {
    let id = localStorage.getItem(KEY);
    if (!id) {
      id = newId();
      localStorage.setItem(KEY, id);
    }
    return id;
  } catch {
    return (memoryId ??= newId());
  }
}

/** Adds the bearer token to REST calls and the device id to every call to our API. GraphQL sets its own auth header. */
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  if (!req.url.startsWith(API_URL)) return next(req);
  const headers: Record<string, string> = { 'X-Device-Id': deviceId() };
  const token = inject(TokenStore).get();
  if (token && req.url.startsWith(`${API_URL}/api/`)) headers['Authorization'] = `Bearer ${token}`;
  return next(req.clone({ setHeaders: headers }));
};
