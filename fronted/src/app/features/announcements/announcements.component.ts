import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, effect, inject, untracked } from '@angular/core';
import { NotificationStore } from '../../core/notification.store';
import { SeverityBadgeComponent } from '../../shared/badges.component';
import { IconComponent } from '../../shared/icon.component';
import { EmptyStateComponent, PageHeaderComponent } from '../../shared/ui.components';

@Component({
  selector: 'app-announcements',
  imports: [DatePipe, IconComponent, PageHeaderComponent, EmptyStateComponent, SeverityBadgeComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header title="Announcements" subtitle="Alerts and notices sent to everyone on campus." />
    @if (store.loading() && !store.announcements().length) {
      <div class="space-y-3"><div class="skeleton h-24"></div><div class="skeleton h-24"></div></div>
    } @else if (!store.announcements().length) {
      <div class="card"><app-empty-state icon="megaphone" title="No announcements yet" message="Campus broadcasts appear here." /></div>
    } @else {
      <ul class="grid grid-cols-1 gap-3 xl:grid-cols-2">
        @for (a of store.announcements(); track a.id) {
          <li class="card card-pad flex gap-3.5">
            <span class="flex size-9 shrink-0 items-center justify-center rounded-full bg-brand-50 text-brand-700"><app-icon name="megaphone" class="size-[18px]" /></span>
            <article class="min-w-0 flex-1">
              <h2 class="flex flex-wrap items-center gap-2 text-base font-semibold">{{ a.title }} <app-severity-badge [value]="a.severity" /></h2>
              <p class="mt-1 text-[15px] break-words whitespace-pre-line text-slate-700">{{ a.body }}</p>
              <dl class="mt-3 flex flex-wrap gap-x-5 gap-y-1 border-t border-line pt-2.5 text-xs text-slate-500">
                <div class="flex gap-1"><dt>Sent by</dt><dd class="font-medium text-slate-700">{{ a.authorName }}</dd></div>
                <div class="flex gap-1"><dt>Time</dt><dd class="font-medium text-slate-700">{{ a.createdAt | date: 'd MMM y, HH:mm' }}</dd></div>
                <div class="flex gap-1"><dt>Location</dt><dd class="font-medium text-slate-700">{{ a.location || 'Whole campus' }}</dd></div>
              </dl>
            </article>
          </li>
        }
      </ul>
    }
  `,
})
export class AnnouncementsComponent {
  protected readonly store = inject(NotificationStore);

  constructor() {
    // Opening the page (or receiving one while it is open) counts as reading.
    effect(() => {
      this.store.announcements();
      untracked(() => this.store.markAnnouncementsSeen());
    });
  }
}
