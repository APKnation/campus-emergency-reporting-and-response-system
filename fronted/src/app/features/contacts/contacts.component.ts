import { BackButtonComponent } from '../../shared/back-button.component';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { ApiService } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import { errorMessage } from '../../core/graphql.service';
import { Contact } from '../../core/models';
import { IconComponent } from '../../shared/icon.component';
import { EmptyStateComponent, PageHeaderComponent } from '../../shared/ui.components';

/** Public (no sign-in needed) and in-app list of emergency phone numbers. */
@Component({
  selector: 'app-contacts',
  imports: [IconComponent, PageHeaderComponent, EmptyStateComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header title="Emergency contacts" subtitle="In immediate danger? Call the number below first, then report the incident here." />

    @if (loading()) {
      <div class="grid gap-4 sm:grid-cols-2 xl:grid-cols-3"><div class="skeleton h-44"></div><div class="skeleton h-44"></div><div class="skeleton h-44"></div></div>
    } @else if (error()) {
      <div class="card"><app-empty-state icon="alert" title="Could not load contacts" [message]="error()!" /></div>
    } @else if (!items().length) {
      <div class="card"><app-empty-state icon="phone" title="No contacts listed yet" message="An administrator can add emergency numbers." /></div>
    } @else {
      <ul class="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        @for (c of items(); track c.id; let first = $first) {
          <li class="card flex min-w-0 flex-col p-5 transition-colors hover:border-brand-300" [class.border-alert-200]="first">
            <div class="flex items-start gap-3.5">
              <span class="flex size-12 shrink-0 items-center justify-center rounded-lg text-lg font-semibold" [class]="first ? 'bg-alert-100 text-alert-700' : 'bg-brand-50 text-brand-800'" aria-hidden="true">{{ c.name.charAt(0).toUpperCase() }}</span>
              <div class="min-w-0 flex-1">
                <h2 class="text-base font-semibold break-words text-slate-900">{{ c.name }}</h2>
                @if (c.department) { <p class="mt-0.5 text-sm break-words text-slate-500">{{ c.department }}</p> }
              </div>
            </div>
            @if (c.email) {
              <a class="mt-4 block truncate text-sm text-brand-700 hover:underline" [href]="'mailto:' + c.email" [title]="c.email">{{ c.email }}</a>
            }
            <a class="mt-auto flex items-center justify-center gap-2 rounded-md px-4 py-3 text-base font-semibold text-white transition-colors" [class]="first ? 'bg-alert-500 hover:bg-alert-600' : 'bg-brand-700 hover:bg-brand-800'" [class.mt-5]="true" [href]="'tel:' + c.phone" [attr.aria-label]="'Call ' + c.name + ' on ' + c.phone">
              <app-icon name="phone" class="size-5" /> {{ c.phone }}
            </a>
          </li>
        }
      </ul>
    }
    @if (!auth.isAuthenticated()) { <p class="mt-8 text-sm"><a class="font-medium text-brand-700 hover:underline" href="/login">Sign in to report an emergency</a></p> }
  `,
})
export class ContactsComponent {
  protected readonly auth = inject(AuthService);
  protected readonly items = signal<Contact[]>([]);
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);

  constructor() {
    inject(ApiService)
      .emergencyContacts()
      .then((c) => this.items.set(c))
      .catch((e) => this.error.set(errorMessage(e, 'Contacts could not be loaded.')))
      .finally(() => this.loading.set(false));
  }
}

/** Frame for the public (signed-out) contacts page: a wide, simple layout. */
@Component({
  selector: 'app-public-contacts-page',
  imports: [ContactsComponent, IconComponent, BackButtonComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <header class="border-b border-line bg-white">
      <div class="mx-auto flex max-w-6xl items-center gap-3 px-5 py-4">
        <span class="flex size-9 items-center justify-center rounded-md bg-brand-900 text-white"><app-icon name="alert" class="size-5" /></span>
        <span class="font-semibold">Campus Emergency</span>
        <app-back-button class="ml-auto" />
      </div>
    </header>
    <main class="mx-auto max-w-6xl px-5 py-8"><app-contacts /></main>
  `,
})
export class PublicContactsPageComponent {}
