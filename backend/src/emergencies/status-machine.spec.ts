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
  it('is a short numeric code that grows after repeated clashes', () => {
    for (let i = 0; i < 200; i++) expect(generateReference()).toMatch(/^\d{4}$/);
    expect(generateReference(6)).toMatch(/^\d{5}$/);
    expect(generateReference(12)).toMatch(/^\d{6}$/);
  });
});
