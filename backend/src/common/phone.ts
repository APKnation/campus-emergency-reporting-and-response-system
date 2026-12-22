/** Any country's number, e.g. +255 6.., +255 7.. or 07... */
export const PHONE_PATTERN = /^(?=(?:\D*\d){7,15}\D*$)\+?[\d\s().-]{7,25}$/;
/** Emergency contacts may also be short codes such as 112. */
export const CONTACT_PHONE_PATTERN = /^(?=(?:\D*\d){3,15}\D*$)\+?[\d\s().-]{3,29}$/;
export const PHONE_MESSAGE = 'Enter a valid phone number, e.g. +255 712 345 678';
