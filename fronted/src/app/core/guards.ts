import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from './auth.service';
import { Role } from './models';

/** Landing page for each kind of user. */
export function homeFor(role: Role | null): string {
  switch (role) {
    case 'ADMIN':
    case 'EMERGENCY_COORDINATOR':
      return '/overview';
    case 'SECURITY_OFFICER':
      return '/assignments';
    default:
      return '/home';
  }
}

export const authGuard: CanActivateFn = (_route, state) => {
  const auth = inject(AuthService);
  if (auth.isAuthenticated()) return true;
  return inject(Router).createUrlTree(['/login'], { queryParams: { returnUrl: state.url } });
};

export const guestGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  return auth.isAuthenticated() ? inject(Router).parseUrl(homeFor(auth.role())) : true;
};

/** Restrict a route to some roles. Others are sent to their own landing page. */
export const roleGuard =
  (...roles: Role[]): CanActivateFn =>
  () => {
    const auth = inject(AuthService);
    return auth.hasRole(...roles) ? true : inject(Router).parseUrl(homeFor(auth.role()));
  };
