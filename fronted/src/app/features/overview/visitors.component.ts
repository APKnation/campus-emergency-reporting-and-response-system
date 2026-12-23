import { ChangeDetectionStrategy, Component } from '@angular/core';
import { PageHeaderComponent } from '../../shared/ui.components';
import { PlatformStatsComponent } from './platform-stats.component';

/** Who signs in and from which devices. For the system administrator. */
@Component({
  selector: 'app-visitors',
  imports: [PageHeaderComponent, PlatformStatsComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header title="Visitors" subtitle="Sign-ins, accounts and the devices people use.">
      <button type="button" class="btn-ghost btn-sm" (click)="stats.load()">Refresh</button>
    </app-page-header>
    <app-platform-stats #stats />
  `,
})
export class VisitorsComponent {}
