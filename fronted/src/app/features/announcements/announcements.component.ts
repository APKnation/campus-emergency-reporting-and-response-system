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
      <ul class="max-w-3xl space-y-3">
        @for (a of store.announcements(); track a.id) {
          <li class="card card-pad flex gap-3.5">
            <span class="flex size-9 shrink-0 items-center justify-center rounded-full bg-brand-50 text-brand-700"><app-icon name="megaphone" class="size-[18px]" /></span>
            <article class="min-w-0 flex-1">
              <h2 class="flex flex-wrap items-center gap-2 text-base font-semibold">{{ a.title }} <app-severity-badge [value]="a.severity" /></h2>
              <p class="mt-1 text-[15px] break-words whitespace-pre-line text-slate-700">{{ a.body }}</p>
              <p class="mt-2 text-xs text-slate-500">{{ a.authorName }} · {{ a.createdAt | date: 'medium' }}</p>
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
