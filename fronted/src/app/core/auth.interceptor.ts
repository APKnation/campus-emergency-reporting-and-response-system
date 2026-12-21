import { HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { API_URL } from './env';
import { TokenStore } from './token.store';

/** Adds the bearer token to REST calls (evidence upload and download). GraphQL sets its own header. */
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const token = inject(TokenStore).get();
  if (token && req.url.startsWith(`${API_URL}/api/`)) {
    return next(req.clone({ setHeaders: { Authorization: `Bearer ${token}` } }));
  }
  return next(req);
};
