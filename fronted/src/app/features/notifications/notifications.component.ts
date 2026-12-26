import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Router } from '@angular/router';
import { AppNotification } from '../../core/models';
import { NotificationStore } from '../../core/notification.store';
import { TimeAgoPipe } from '../../shared/format';
import { IconComponent } from '../../shared/icon.component';
import { EmptyStateComponent, PageHeaderComponent } from '../../shared/ui.components';

const ICON: Record<string, string | undefined> = { NEW_EMERGENCY: 'alert', ASSIGNMENT: 'clipboard', STATUS_CHANGE: 'activity', MESSAGE: 'send', SYSTEM: 'megaphone' };

@Component({
  selector: 'app-notifications',
  imports: [IconComponent, PageHeaderComponent, EmptyStateComponent, TimeAgoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header title="Notifications" [subtitle]="store.unread() ? store.unread() + ' unread' : 'You are all caught up.'">
      <button type="button" class="btn-secondary" [disabled]="!store.unread()" (click)="store.markAllRead()"><app-icon name="check" class="size-4" /> Mark all as read</button>
    </app-page-header>
    <div class="card">
      @if (store.loading() && !store.items().length) {
        <div class="space-y-3 p-4"><div class="skeleton h-14"></div><div class="skeleton h-14"></div></div>
      } @else if (!store.items().length) {
        <app-empty-state icon="bell" title="No notifications yet" message="Updates about your reports and assignments appear here." />
      } @else {
        <ul class="grid grid-cols-1 xl:grid-cols-2">
          @for (n of store.items(); track n.id) {
            <li class="border-b border-line xl:odd:border-r">
              <button type="button" class="flex h-full w-full gap-3.5 px-4 py-3.5 text-left transition-colors hover:bg-slate-50" [class.bg-brand-50/40]="!n.readAt" (click)="open(n)">
                <span class="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-full" [class]="n.readAt ? 'bg-slate-100 text-slate-500' : 'bg-brand-100 text-brand-700'"><app-icon [name]="icons[n.type] || 'bell'" class="size-4" /></span>
                <span class="min-w-0 flex-1">
                  <span class="block text-sm" [class]="n.readAt ? 'text-slate-700' : 'font-semibold text-slate-900'">{{ n.title }}</span>
                  <span class="block text-sm text-slate-600">{{ n.body }}</span>
                  <span class="mt-0.5 block text-xs text-slate-500">{{ n.createdAt | timeAgo }}</span>
                </span>
                @if (!n.readAt) { <span class="mt-2 size-2 shrink-0 rounded-full bg-brand-600" aria-label="Unread"></span> }
              </button>
            </li>
          }
        </ul>
      }
    </div>
  `,
})
export class NotificationsComponent {
  protected readonly store = inject(NotificationStore);
  private readonly router = inject(Router);
  protected readonly icons = ICON;

  protected async open(n: AppNotification): Promise<void> {
    if (!n.readAt) void this.store.markRead(n);
    if (n.emergencyId) await this.router.navigate(['/incidents', n.emergencyId]);
  }
}
