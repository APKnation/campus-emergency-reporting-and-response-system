import { hashPassword, PASSWORD_PATTERN, sha256, verifyPassword } from './password.js';

describe('password hashing', () => {
  it('verifies the right password and rejects the wrong one', async () => {
    const hash = await hashPassword('Correct1horse');
    expect(hash.startsWith('scrypt$')).toBe(true);
    expect(await verifyPassword('Correct1horse', hash)).toBe(true);
    expect(await verifyPassword('Wrong1horse', hash)).toBe(false);
  });

  it('salts every hash', async () => {
    expect(await hashPassword('Same1password')).not.toBe(await hashPassword('Same1password'));
  });

  it('rejects malformed stored hashes', async () => {
    expect(await verifyPassword('x', 'not-a-hash')).toBe(false);
  });

  it('enforces the password policy', () => {
    expect(PASSWORD_PATTERN.test('abcdefg1')).toBe(true);
    expect(PASSWORD_PATTERN.test('abcdefgh')).toBe(false);
    expect(PASSWORD_PATTERN.test('12345678')).toBe(false);
    expect(PASSWORD_PATTERN.test('a1')).toBe(false);
  });

  it('hashes tokens deterministically', () => {
    expect(sha256('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });
});
