import { EmergencyStatus as S } from '../common/enums.js';
import { generateReference } from './reference.js';
import { ACTIVE_STATUSES, canTransition, isActiveStatus, TRANSITIONS } from './status-machine.js';

describe('status machine', () => {
  it('follows the normal lifecycle', () => {
    expect(canTransition(S.REPORTED, S.ACKNOWLEDGED)).toBe(true);
    expect(canTransition(S.ACKNOWLEDGED, S.ASSIGNED)).toBe(true);
    expect(canTransition(S.ASSIGNED, S.IN_PROGRESS)).toBe(true);
    expect(canTransition(S.IN_PROGRESS, S.RESOLVED)).toBe(true);
    expect(canTransition(S.RESOLVED, S.CLOSED)).toBe(true);
  });

  it('blocks skipping acknowledgement and closing unresolved incidents', () => {
    expect(canTransition(S.REPORTED, S.CLOSED)).toBe(false);
    expect(canTransition(S.REPORTED, S.RESOLVED)).toBe(false);
    expect(canTransition(S.IN_PROGRESS, S.CLOSED)).toBe(false);
  });

  it('only allows reopening resolved or closed incidents', () => {
    const reopenable = Object.values(S).filter((s) => canTransition(s, S.REOPENED));
    expect(reopenable.sort()).toEqual([S.CLOSED, S.RESOLVED].sort());
  });

  it('defines transitions for every status and classifies active ones', () => {
    expect(Object.keys(TRANSITIONS).sort()).toEqual(Object.values(S).sort());
    expect(ACTIVE_STATUSES).not.toContain(S.CLOSED);
    expect(isActiveStatus(S.REOPENED)).toBe(true);
    expect(isActiveStatus(S.RESOLVED)).toBe(false);
  });
});

describe('incident reference', () => {
  it('is readable and effectively unique', () => {
    const refs = new Set(Array.from({ length: 2000 }, () => generateReference(new Date('2026-12-21T00:00:00Z'))));
    expect(refs.size).toBe(2000);
    for (const ref of refs) expect(ref).toMatch(/^EM-261221-[A-HJ-NP-Z2-9]{6}$/);
  });
});
