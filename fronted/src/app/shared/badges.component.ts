import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import {
  ASSIGNMENT_LABEL,
  AssignmentStatus,
  EmergencyStatus,
  SEVERITY_LABEL,
  STATUS_LABEL,
  Severity,
} from '../core/models';

/* Hierarchy comes from fill weight, not hue: solid = urgent, tonal = active, outline = passive. */
const SEVERITY_STYLE: Record<Severity, string> = {
  CRITICAL: 'bg-critical-500 text-white',
  HIGH: 'bg-brand-700 text-white',
  MEDIUM: 'bg-brand-100 text-brand-700',
  LOW: 'border border-slate-300 bg-white text-slate-600',
};

const STATUS_STYLE: Record<EmergencyStatus, string> = {
  REPORTED: 'border border-brand-700 bg-white text-brand-700',
  ACKNOWLEDGED: 'bg-brand-100 text-brand-700',
  ASSIGNED: 'bg-brand-100 text-brand-700',
  IN_PROGRESS: 'bg-brand-100 text-brand-700',
  RESOLVED: 'border border-slate-300 bg-slate-100 text-slate-700',
  CLOSED: 'border border-slate-200 bg-white text-slate-500',
  REOPENED: 'border border-accent-500 bg-accent-100 text-accent-700',
};

@Component({
  selector: 'app-severity-badge',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<span class="badge" [class]="cls()">{{ label() }}</span>`,
})
export class SeverityBadgeComponent {
  readonly value = input.required<Severity>();
  protected readonly cls = computed(() => SEVERITY_STYLE[this.value()]);
  protected readonly label = computed(() => SEVERITY_LABEL[this.value()]);
}

@Component({
  selector: 'app-status-badge',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<span class="badge" [class]="cls()">{{ label() }}</span>`,
})
export class StatusBadgeComponent {
  readonly value = input.required<EmergencyStatus>();
  protected readonly cls = computed(() => STATUS_STYLE[this.value()]);
  protected readonly label = computed(() => STATUS_LABEL[this.value()]);
}

@Component({
  selector: 'app-assignment-badge',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<span class="badge" [class]="cls()">{{ label() }}</span>`,
})
export class AssignmentBadgeComponent {
  readonly value = input.required<AssignmentStatus>();
  protected readonly label = computed(() => ASSIGNMENT_LABEL[this.value()]);
  protected readonly cls = computed(() => {
    switch (this.value()) {
      case 'PENDING':
        return 'border border-brand-700 bg-white text-brand-700';
      case 'ACCEPTED':
      case 'EN_ROUTE':
      case 'ON_SCENE':
        return 'bg-brand-100 text-brand-700';
      case 'COMPLETED':
        return 'border border-slate-300 bg-slate-100 text-slate-700';
      case 'REJECTED':
        return 'bg-brand-900 text-white';
      default:
        return 'border border-slate-200 bg-white text-slate-500';
    }
  });
}
