import { randomBytes } from 'node:crypto';

// No 0/O/1/I so references can be read out over the phone.
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/** Unique human-friendly incident reference, e.g. EM-261221-K7Q2XM. */
export function generateReference(now = new Date()): string {
  const d = now.toISOString().slice(2, 10).replace(/-/g, '');
  const bytes = randomBytes(6);
  const code = Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join('');
  return `EM-${d}-${code}`;
}

