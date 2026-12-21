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
      class="card group flex gap-3.5 p-4 hover:border-brand-300 sm:gap-4"
      [class.!border-critical-200]="emergency().priority === 'CRITICAL' && active()"
    >
      <span class="flex size-11 shrink-0 items-center justify-center rounded-lg" [class]="emergency().priority === 'CRITICAL' && active() ? 'bg-critical-100 text-critical-600' : 'bg-brand-50 text-brand-700'">
        <app-icon [name]="icon(emergency().category?.icon)" class="size-5" />
      </span>
      <span class="min-w-0 flex-1">
        <span class="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span class="text-xs font-semibold tracking-wide text-slate-500 uppercase">{{ emergency().reference }}</span>
          <app-status-badge [value]="emergency().status" />
          <app-severity-badge [value]="emergency().priority" />
        </span>
        <span class="mt-1 block truncate font-medium text-slate-900 group-hover:text-brand-800">{{ emergency().title }}</span>
        <span class="mt-0.5 flex flex-wrap items-center gap-x-3 text-[13px] text-slate-500">
          <span class="inline-flex items-center gap-1"><app-icon name="pin" class="size-3.5" /> {{ emergency().location?.name ?? emergency().locationDescription ?? 'Pinned on map' }}</span>
          <span class="inline-flex items-center gap-1"><app-icon name="clock" class="size-3.5" /> {{ emergency().createdAt | timeAgo }}</span>
        </span>
      </span>
      <app-icon name="chevron-right" class="hidden size-5 self-center text-slate-300 group-hover:text-brand-600 sm:block" />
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
