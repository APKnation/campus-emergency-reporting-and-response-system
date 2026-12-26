import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink, RouterOutlet } from '@angular/router';
import { BackButtonComponent } from '../shared/back-button.component';
import { IconComponent } from '../shared/icon.component';

/** Frame for sign-in, registration and other pages visible without an account. */
@Component({
  selector: 'app-public-layout',
  imports: [RouterOutlet, RouterLink, IconComponent, NgTemplateOutlet, BackButtonComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ng-template #photo>
      <img src="/number%201.jpeg" alt="" decoding="async" class="absolute inset-0 size-full object-cover" />
    </ng-template>

    <div class="flex min-h-dvh items-center justify-center bg-white p-5 sm:p-8">
      <div class="grid w-full max-w-6xl items-stretch gap-10 lg:grid-cols-[minmax(0,6fr)_minmax(0,5fr)] lg:gap-16">
        <!-- Photo only. The card is exactly as tall as the form beside it. -->
        <aside class="relative hidden min-h-[30rem] lg:block">
          <div class="absolute inset-0 overflow-hidden rounded-2xl shadow-[0_5px_27px_rgba(0,0,0,0.08)]" aria-hidden="true">
            <ng-container *ngTemplateOutlet="photo" />
          </div>
        </aside>

        <main class="mx-auto w-full max-w-md animate-fade-up lg:max-w-none">
          <app-back-button class="mb-3 -ml-3 block" />
          <a routerLink="/" class="mb-6 flex items-center justify-start gap-3 sm:mb-8 sm:gap-3.5" aria-label="Campus Emergency, front page">
            <span class="flex size-11 shrink-0 items-center sm:size-14 justify-center rounded-full bg-brand-700 text-white"><app-icon name="alert" class="size-6 sm:size-7" /></span>
            <span class="text-xl font-extrabold tracking-tight text-brand-700 sm:text-3xl">Campus Emergency</span>
          </a>
          <div class="relative mb-6 hidden h-40 overflow-hidden rounded-xl sm:block lg:hidden" aria-hidden="true">
            <ng-container *ngTemplateOutlet="photo" />
          </div>
          <router-outlet />
        </main>
      </div>
    </div>
  `,
})
export class PublicLayoutComponent {}
