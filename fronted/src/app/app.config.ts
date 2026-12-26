import { provideHttpClient, withFetch, withInterceptors } from '@angular/common/http';
import {
  ApplicationConfig,
  inject,
  provideAppInitializer,
  provideBrowserGlobalErrorListeners,
} from '@angular/core';
import { PreloadAllModules, provideRouter, withComponentInputBinding, withInMemoryScrolling, withNavigationErrorHandler, withPreloading, type NavigationError } from '@angular/router';

import { routes } from './app.routes';
import { authInterceptor } from './core/auth.interceptor';
import { AuthService } from './core/auth.service';
import { IdleService } from './core/idle.service';
import { NotificationStore } from './core/notification.store';

/**
 * After a new deploy, a tab that is still open asks for files that no longer exist.
 * Loading the page again fetches the new version. At most once per 10 seconds, so it cannot loop.
 */
function reloadAfterDeploy({ error, url }: NavigationError): void {
  if (!/dynamically imported module|importing a module script failed/i.test(String(error?.message ?? error))) return;
  try {
    const key = 'ces.reloaded-at';
    if (Date.now() - Number(sessionStorage.getItem(key)) < 10_000) return;
    sessionStorage.setItem(key, String(Date.now()));
  } catch {
    return;
  }
  location.assign(url);
}

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(routes, withComponentInputBinding(), withInMemoryScrolling({ scrollPositionRestoration: 'enabled' }), withPreloading(PreloadAllModules), withNavigationErrorHandler(reloadAfterDeploy)),
    provideHttpClient(withFetch(), withInterceptors([authInterceptor])),
    // Restore a saved session before the first route renders, and start live notifications.
    provideAppInitializer(async () => {
      const auth = inject(AuthService);
      inject(NotificationStore); // instantiate early so live notifications start
      inject(IdleService); // watches for inactivity once signed in
      await auth.restore();
    }),
  ],
};
