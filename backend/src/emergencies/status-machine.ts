import { EmergencyStatus as S } from '../common/enums.js';

/** Allowed incident status transitions. */
export const TRANSITIONS: Readonly<Record<S, readonly S[]>> = {
  [S.REPORTED]: [S.ACKNOWLEDGED],
  [S.ACKNOWLEDGED]: [S.ASSIGNED, S.IN_PROGRESS, S.RESOLVED],
  [S.ASSIGNED]: [S.ACKNOWLEDGED, S.IN_PROGRESS, S.RESOLVED],
  [S.IN_PROGRESS]: [S.ASSIGNED, S.RESOLVED],
  [S.RESOLVED]: [S.CLOSED, S.REOPENED],
  [S.CLOSED]: [S.REOPENED],
  [S.REOPENED]: [S.ACKNOWLEDGED, S.ASSIGNED, S.IN_PROGRESS],
};

/** Statuses an assigned officer may move an incident to. */
export const OFFICER_TARGETS: readonly S[] = [S.IN_PROGRESS, S.RESOLVED];

/** Statuses in which an incident is still being handled. */
export const ACTIVE_STATUSES: readonly S[] = [S.REPORTED, S.ACKNOWLEDGED, S.ASSIGNED, S.IN_PROGRESS, S.REOPENED];

export const canTransition = (from: S, to: S): boolean => TRANSITIONS[from].includes(to);

export const isActiveStatus = (status: S): boolean => ACTIVE_STATUSES.includes(status);
