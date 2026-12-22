import { AbstractControl, ValidationErrors } from '@angular/forms';

export const PASSWORD_HINT = 'At least 8 characters, including a letter and a number.';
export const PASSWORD_PLACEHOLDER = '8+ letters and numbers';

/** Same rule as the server (backend/src/common/password.ts), but says which part is missing. */
export function passwordValidator(control: AbstractControl): ValidationErrors | null {
  const value: string = control.value ?? '';
  if (!value) return null;
  const missing: string[] = [];
  if (value.length < 8) missing.push('at least 8 characters');
  if (!/[A-Za-z]/.test(value)) missing.push('a letter');
  if (!/\d/.test(value)) missing.push('a number');
  if (missing.length) return { password: `Password needs ${missing.join(' and ')}.` };
  return value.length > 128 ? { password: 'Password can be at most 128 characters.' } : null;
}
