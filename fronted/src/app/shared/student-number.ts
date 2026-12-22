import { Directive, inject } from '@angular/core';
import { AbstractControl, NgControl, ValidationErrors } from '@angular/forms';

/** Same rules as the server (backend/src/common/student-number.ts). */
const PATTERN = /^T\d{2}-\d{2}-\d{5}$/;
export const STUDENT_NUMBER_PLACEHOLDER = 'e.g. T23-03-13143';
export const STUDENT_NUMBER_MESSAGE = 'Student number is not valid. Use the format T23-03-13143';

export const normalizeStudentNumber = (value: string | null | undefined): string => {
  const text = (value ?? '').trim().toUpperCase();
  const match = /^T(\d{2})(\d{2})(\d{5})$/.exec(text.replace(/[\s./_-]/g, ''));
  return match ? `T${match[1]}-${match[2]}-${match[3]}` : text;
};

export const studentNumberValidator = (control: AbstractControl): ValidationErrors | null => {
  const value = normalizeStudentNumber(control.value);
  return !value || PATTERN.test(value) ? null : { studentNumber: true };
};

/** Tidies the number (capital T, dashes) when the person leaves the field. */
@Directive({
  selector: 'input[appStudentNumber]',
  host: { '(blur)': 'format($event)', autocomplete: 'off', autocapitalize: 'characters' },
})
export class StudentNumberInputDirective {
  private readonly ngControl = inject(NgControl, { self: true, optional: true });

  protected format(event: Event): void {
    const el = event.target as HTMLInputElement;
    const formatted = normalizeStudentNumber(el.value);
    if (formatted === el.value) return;
    el.value = formatted;
    this.ngControl?.control?.setValue(formatted);
  }
}
