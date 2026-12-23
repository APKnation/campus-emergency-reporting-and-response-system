import { AbstractControl, ValidationErrors } from '@angular/forms';

export const PASSWORD_HINT = 'At least 8 characters, including a letter and a number.';
export const PASSWORD_PLACEHOLDER = '8+ letters and numbers';

/** The parts of the rule, shared by the validator and the live checklist. */
export const PASSWORD_RULES = [
  { label: 'At least 8 characters', missing: 'at least 8 characters', test: (v: string) => v.length >= 8 },
  { label: 'A letter', missing: 'a letter', test: (v: string) => /[A-Za-z]/.test(v) },
  { label: 'A number', missing: 'a number', test: (v: string) => /\d/.test(v) },
];

/** Same rule as the server (backend/src/common/password.ts), but says which part is missing. */
export function passwordValidator(control: AbstractControl): ValidationErrors | null {
  const value: string = control.value ?? '';
  if (!value) return null;
  const missing = PASSWORD_RULES.filter((rule) => !rule.test(value)).map((rule) => rule.missing);
  if (missing.length) return { password: `Password needs ${missing.join(' and ')}.` };
  return value.length > 128 ? { password: 'Password can be at most 128 characters.' } : null;
}
