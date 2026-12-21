import { randomInt } from 'node:crypto';

/**
 * Short, random incident reference: four digits, for example 4821.
 * When a number is already taken, later attempts use one more digit, so a busy system never runs out.
 */
export function generateReference(attempt = 0): string {
  const digits = 4 + Math.floor(attempt / 6);
  return String(randomInt(10 ** (digits - 1), 10 ** digits));
}
