import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { AbstractControl, ValidationErrors } from '@angular/forms';
import { PHONE_MESSAGE } from './phone';
import { STUDENT_NUMBER_MESSAGE } from './student-number';

const DEFAULTS: Record<string, string | ((e: any) => string)> = {
  required: 'This field is required',
  email: 'Enter a valid email address',
  minlength: (e) => `Enter at least ${e.requiredLength} characters`,
  maxlength: (e) => `Use at most ${e.requiredLength} characters`,
  min: (e) => `Must be at least ${e.min}`,
  max: (e) => `Must be at most ${e.max}`,
  pattern: 'The format is not valid',
  mismatch: 'The values do not match',
  phone: PHONE_MESSAGE,
  studentNumber: STUDENT_NUMBER_MESSAGE,
  password: (message: string) => message,
};

/** Shows the first validation error of a control once the user has interacted with it. */
@Component({
  selector: 'app-field-error',
  changeDetection: ChangeDetectionStrategy.Default,
  template: `
    @if (message(); as m) {
      <p class="field-error" role="alert">{{ m }}</p>
    }
  `,
})
export class FieldErrorComponent {
  readonly control = input.required<AbstractControl>();
  readonly messages = input<Record<string, string>>({});

  // Controls are mutable objects, so evaluate on each change detection pass.
  protected message(): string | null {
    const c = this.control();
    return c.touched && c.errors ? this.format(c.errors) : null;
  }

  protected format(errors: ValidationErrors): string {
    const key = Object.keys(errors)[0];
    const custom = this.messages()[key];
    if (custom) return custom;
    const fallback = DEFAULTS[key];
    return typeof fallback === 'function' ? fallback(errors[key]) : (fallback ?? 'This value is not valid');
  }
}
