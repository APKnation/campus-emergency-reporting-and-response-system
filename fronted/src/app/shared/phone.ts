import { AbstractControl, ValidationErrors } from '@angular/forms';

/** Same rules as the server (backend/src/common/phone.ts): any country, e.g. +255 6.., +255 7.. or 07... */
const PHONE = /^(?=(?:\D*\d){7,15}\D*$)\+?[\d\s().-]{7,25}$/;
/** Emergency contacts may also be short codes such as 112. */
const CONTACT = /^(?=(?:\D*\d){3,15}\D*$)\+?[\d\s().-]{3,29}$/;

export const PHONE_PLACEHOLDER = 'e.g. +255 712 345 678 or 0612 345 678';

function check(pattern: RegExp, control: AbstractControl): ValidationErrors | null {
  const value = String(control.value ?? '').trim();
  return !value || pattern.test(value) ? null : { phone: true };
}

export const phoneValidator = (control: AbstractControl) => check(PHONE, control);
export const contactPhoneValidator = (control: AbstractControl) => check(CONTACT, control);
