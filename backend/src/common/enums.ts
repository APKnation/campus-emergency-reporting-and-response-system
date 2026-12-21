import { registerEnumType } from '@nestjs/graphql';

export enum Role {
  STUDENT = 'STUDENT',
  LECTURER = 'LECTURER',
  STAFF = 'STAFF',
  SECURITY_OFFICER = 'SECURITY_OFFICER',
  EMERGENCY_COORDINATOR = 'EMERGENCY_COORDINATOR',
  ADMIN = 'ADMIN',
}

export enum Severity {
  LOW = 'LOW',
  MEDIUM = 'MEDIUM',
  HIGH = 'HIGH',
  CRITICAL = 'CRITICAL',
}

export enum EmergencyStatus {
  REPORTED = 'REPORTED',
  ACKNOWLEDGED = 'ACKNOWLEDGED',
  ASSIGNED = 'ASSIGNED',
  IN_PROGRESS = 'IN_PROGRESS',
  RESOLVED = 'RESOLVED',
  CLOSED = 'CLOSED',
  REOPENED = 'REOPENED',
}

export enum AssignmentStatus {
  PENDING = 'PENDING',
  ACCEPTED = 'ACCEPTED',
  REJECTED = 'REJECTED',
  EN_ROUTE = 'EN_ROUTE',
  ON_SCENE = 'ON_SCENE',
  COMPLETED = 'COMPLETED',
  REASSIGNED = 'REASSIGNED',
}

export enum MessageType {
  MESSAGE = 'MESSAGE',
  UPDATE = 'UPDATE',
  ACTION = 'ACTION',
  RESOLUTION = 'RESOLUTION',
}

export enum NotificationType {
  NEW_EMERGENCY = 'NEW_EMERGENCY',
  ASSIGNMENT = 'ASSIGNMENT',
  STATUS_CHANGE = 'STATUS_CHANGE',
  MESSAGE = 'MESSAGE',
  SYSTEM = 'SYSTEM',
}

export enum LocationType {
  COLLEGE = 'COLLEGE',
  HOSTEL = 'HOSTEL',
  LECTURE_HALL = 'LECTURE_HALL',
  LABORATORY = 'LABORATORY',
  ADMINISTRATIVE = 'ADMINISTRATIVE',
  LIBRARY = 'LIBRARY',
  OTHER = 'OTHER',
}

for (const [e, name] of [
  [Role, 'Role'],
  [Severity, 'Severity'],
  [EmergencyStatus, 'EmergencyStatus'],
  [AssignmentStatus, 'AssignmentStatus'],
  [MessageType, 'MessageType'],
  [NotificationType, 'NotificationType'],
  [LocationType, 'LocationType'],
] as const) {
  registerEnumType(e, { name });
}

/** Roles that run the emergency desk (dashboard, assignment, classification). */
export const MANAGER_ROLES: Role[] = [Role.EMERGENCY_COORDINATOR, Role.ADMIN];
/** Roles that may self-register. Privileged roles are granted by administrators. */
export const SELF_REGISTRATION_ROLES: Role[] = [Role.STUDENT, Role.LECTURER, Role.STAFF];

export const isManager = (role: Role): boolean => MANAGER_ROLES.includes(role);
