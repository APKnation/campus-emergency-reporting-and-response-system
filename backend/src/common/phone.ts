/** "0712 345-678" becomes "0712345678"; "255712345678" and "+2550712345678" become "+255712345678". */
export const normalizePhone = (value: unknown): unknown =>
  typeof value === 'string' ? value.replace(/[\s().-]/g, '').replace(/^\+?2550?(?=\d{9}$)/, '+255') : value;

/** Tanzanian mobile (06/07 or +2556/+2557), or an international number with its country code. */
export const PHONE_PATTERN = /^(?:0[67]\d{8}|\+255[67]\d{8}|\+(?!255)[1-9]\d{6,14})$/;
/** Emergency contacts may also be short codes such as 112. */
export const CONTACT_PHONE_PATTERN = /^(?=(?:\D*\d){3,15}\D*$)\+?[\d\s().-]{3,29}$/;
export const PHONE_MESSAGE = 'Phone number is not valid. Use 0712345678 or +255712345678 (other countries: start with + and the country code)';
