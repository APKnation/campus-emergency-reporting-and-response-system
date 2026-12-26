import { Location } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { Router } from '@angular/router';
import { IconComponent } from './icon.component';

/** Arrow that returns to the previous page, or to `fallback` when this page was opened directly. */
@Component({
  selector: 'app-back-button',
  imports: [IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <button type="button" class="btn-ghost group !px-3 text-sm" aria-label="Go back" (click)="back()">
      <app-icon name="arrow-left" class="size-5 transition-transform group-hover:-translate-x-0.5 motion-reduce:transition-none" />
      <span class="hidden sm:inline">Back</span>
    </button>
  `,
})
export class BackButtonComponent {
  readonly fallback = input('/');
  private readonly location = inject(Location);
  private readonly router = inject(Router);

  protected back(): void {
    // navigationId is above 1 only when an earlier page of this app is in the history.
    const id = (this.location.getState() as { navigationId?: number } | null)?.navigationId ?? 1;
    if (id > 1) this.location.back();
    else void this.router.navigateByUrl(this.fallback());
  }
}
