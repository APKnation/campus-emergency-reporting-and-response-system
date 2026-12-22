/** Removes spaces, dashes, dots and brackets, so "0712 345-678" is stored as "0712345678". */
export const normalizePhone = (value: unknown): unknown =>
  typeof value === 'string' ? value.replace(/[\s().-]/g, '') : value;

/** Digits only, with an optional leading +, 7 to 15 digits: +255712345678 or 0712345678. */
export const PHONE_PATTERN = /^\+?\d{7,15}$/;
/** Emergency contacts may also be short codes such as 112. */
export const CONTACT_PHONE_PATTERN = /^(?=(?:\D*\d){3,15}\D*$)\+?[\d\s().-]{3,29}$/;
export const PHONE_MESSAGE = 'Enter a valid phone number, e.g. +255712345678 or 0712345678';
