import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-not-found',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <main class="grid min-h-dvh place-items-center bg-canvas p-6 text-center">
      <div>
        <p class="text-sm font-semibold text-brand-700">404</p>
        <h1 class="mt-2 text-2xl font-semibold">Page not found</h1>
        <p class="mt-2 text-slate-500">The page you are looking for does not exist or has moved.</p>
        <a routerLink="/" class="btn-primary mt-6">Go to home</a>
      </div>
    </main>
  `,
})
export class NotFoundComponent {}
