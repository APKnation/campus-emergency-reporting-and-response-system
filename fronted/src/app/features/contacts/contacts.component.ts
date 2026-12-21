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
    <app-page-header title="Emergency contacts" subtitle="In immediate danger? Call campus security first, then report here." />
    @if (loading()) {
      <div class="grid gap-3 sm:grid-cols-2"><div class="skeleton h-24"></div><div class="skeleton h-24"></div></div>
    } @else if (error()) {
      <div class="card"><app-empty-state icon="alert" title="Could not load contacts" [message]="error()!" /></div>
    } @else if (!items().length) {
      <div class="card"><app-empty-state icon="phone" title="No contacts listed yet" /></div>
    } @else {
      <ul class="grid gap-3 sm:grid-cols-2">
        @for (c of items(); track c.id) {
          <li class="card flex items-center gap-4 p-4">
            <span class="flex size-11 shrink-0 items-center justify-center rounded-full bg-brand-50 text-brand-700"><app-icon name="phone" class="size-5" /></span>
            <div class="min-w-0 flex-1">
              <p class="font-medium">{{ c.name }}</p>
              @if (c.department) { <p class="text-sm text-slate-500">{{ c.department }}</p> }
              @if (c.email) { <a class="text-sm text-brand-700 hover:underline" [href]="'mailto:' + c.email">{{ c.email }}</a> }
            </div>
            <a class="btn-primary" [href]="'tel:' + c.phone" [attr.aria-label]="'Call ' + c.name">{{ c.phone }}</a>
          </li>
        }
      </ul>
    }
    @if (!auth.isAuthenticated()) { <p class="mt-6 text-sm"><a class="font-medium text-brand-700 hover:underline" href="/login">Sign in to report an emergency</a></p> }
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
