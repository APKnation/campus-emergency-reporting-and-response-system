import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { AbstractControl } from '@angular/forms';
import { PASSWORD_RULES } from './password';

/** Shows, while the user types, which password rules are met. */
@Component({
  selector: 'app-password-checklist',
  // The control is a mutable object, so evaluate on each change detection pass.
  changeDetection: ChangeDetectionStrategy.Default,
  template: `
    <ul class="flex flex-wrap gap-x-4 gap-y-1 text-sm" aria-live="polite">
      @for (rule of rules; track rule.label) {
        @let met = rule.test(control().value ?? '');
        <li [class]="met ? 'text-emerald-700' : control().value ? 'text-alert-700' : 'text-muted'">
          <span aria-hidden="true">{{ met ? '✓' : '○' }}</span>
          {{ rule.label }}<span class="sr-only">{{ met ? ': done' : ': missing' }}</span>
        </li>
      }
    </ul>
  `,
})
export class PasswordChecklistComponent {
  readonly control = input.required<AbstractControl>();
  protected readonly rules = PASSWORD_RULES;
}
