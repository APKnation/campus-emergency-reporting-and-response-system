import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Emergency } from '../core/models';
import { SeverityBadgeComponent, StatusBadgeComponent } from './badges.component';
import { TimeAgoPipe } from './format';
import { categoryIcon, IconComponent } from './icon.component';

/** Compact, tappable summary of an incident for lists. */
@Component({
  selector: 'app-incident-card',
  imports: [RouterLink, IconComponent, SeverityBadgeComponent, StatusBadgeComponent, TimeAgoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <a
      [routerLink]="['/incidents', emergency().id]"
      class="group flex items-center gap-4 rounded-xl border border-black/5 bg-white p-4 shadow-[0_5px_27px_rgba(0,0,0,0.08)] transition-shadow hover:shadow-[0_8px_32px_rgba(0,0,0,0.13)] sm:p-5"
    >
      <span class="flex size-12 shrink-0 items-center justify-center rounded-full" [class]="emergency().priority === 'CRITICAL' && active() ? 'bg-alert-100 text-alert-600' : 'bg-brand-50 text-brand-700'">
        <app-icon [name]="icon(emergency().category?.icon)" class="size-5" />
      </span>
      <span class="min-w-0 flex-1">
        <span class="block truncate text-[15px] font-semibold text-ink">{{ emergency().title }}</span>
        <span class="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[13px] text-muted">
          <span class="font-medium">{{ emergency().reference }}</span>
          <span class="inline-flex items-center gap-1"><app-icon name="pin" class="size-3.5" /> {{ emergency().location?.name ?? emergency().locationDescription ?? 'Pinned on map' }}</span>
          <span class="inline-flex items-center gap-1"><app-icon name="clock" class="size-3.5" /> {{ emergency().createdAt | timeAgo }}</span>
        </span>
        <span class="mt-2 flex flex-wrap gap-1.5 sm:hidden">
          <app-severity-badge [value]="emergency().priority" />
          <app-status-badge [value]="emergency().status" />
        </span>
      </span>
      <span class="hidden shrink-0 items-center gap-1.5 sm:flex">
        <app-severity-badge [value]="emergency().priority" />
        <app-status-badge [value]="emergency().status" />
      </span>
      <app-icon name="chevron-right" class="hidden size-5 shrink-0 text-slate-300 transition-transform group-hover:translate-x-0.5 group-hover:text-brand-700 sm:block" />
    </a>
  `,
})
export class IncidentCardComponent {
  readonly emergency = input.required<Emergency>();
  protected readonly icon = categoryIcon;
  protected active(): boolean {
    return !['RESOLVED', 'CLOSED'].includes(this.emergency().status);
  }
}
