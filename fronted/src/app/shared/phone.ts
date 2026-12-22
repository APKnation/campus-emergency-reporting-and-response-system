import { Directive, inject } from '@angular/core';
import { AbstractControl, NgControl, ValidationErrors } from '@angular/forms';

/** Same rule as the server (backend/src/common/phone.ts). */
const PHONE = /^(?:0[67]\d{8}|\+255[67]\d{8}|\+(?!255)[1-9]\d{6,14})$/;
export const PHONE_MESSAGE = 'Phone number is not valid. Use 0712345678 or +255712345678 (other countries: start with + and the country code)';
/** Emergency contacts may also be short codes such as 112. */
const CONTACT = /^(?=(?:\D*\d){3,15}\D*$)\+?[\d\s().-]{3,29}$/;

export const PHONE_PLACEHOLDER = 'e.g. +255712345678 or 0612345678';

/** "0712 345-678" becomes "0712345678". */
export const normalizePhone = (value: string | null | undefined): string => (value ?? '').replace(/[\s().-]/g, '').replace(/^\+?2550?(?=\d{9}$)/, '+255');

/** Keeps a phone input clean as the person types or pastes: spaces and other symbols are removed automatically. */
export const cleanPhoneInput = (value: string): string => {
  const plus = value.trimStart().startsWith('+') ? '+' : '';
  return plus + value.replace(/\D/g, '').slice(0, 15);
};

@Directive({
  selector: 'input[appPhone]',
  host: { '(input)': 'clean($event)', inputmode: 'tel', autocomplete: 'tel', maxlength: '16' },
})
export class PhoneInputDirective {
  private readonly ngControl = inject(NgControl, { self: true, optional: true });

  protected clean(event: Event): void {
    const el = event.target as HTMLInputElement;
    const cleaned = cleanPhoneInput(el.value);
    if (cleaned === el.value) return;
    el.value = cleaned;
    this.ngControl?.control?.setValue(cleaned);
  }
}

function check(pattern: RegExp, control: AbstractControl, clean = false): ValidationErrors | null {
  const raw = String(control.value ?? '').trim();
  const value = clean ? normalizePhone(raw) : raw;
  return !value || pattern.test(value) ? null : { phone: true };
}

export const phoneValidator = (control: AbstractControl) => check(PHONE, control, true);
export const contactPhoneValidator = (control: AbstractControl) => check(CONTACT, control);
