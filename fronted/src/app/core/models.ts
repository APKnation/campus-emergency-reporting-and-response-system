export type Role =
  | 'STUDENT'
  | 'LECTURER'
  | 'STAFF'
  | 'SECURITY_OFFICER'
  | 'EMERGENCY_COORDINATOR'
  | 'ADMIN';
export type Severity = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
export type EmergencyStatus =
  | 'REPORTED'
  | 'ACKNOWLEDGED'
  | 'ASSIGNED'
  | 'IN_PROGRESS'
  | 'RESOLVED'
  | 'CLOSED'
  | 'REOPENED';
export type AssignmentStatus =
  | 'PENDING'
  | 'ACCEPTED'
  | 'REJECTED'
  | 'EN_ROUTE'
  | 'ON_SCENE'
  | 'COMPLETED'
  | 'REASSIGNED';
export type MessageType = 'MESSAGE' | 'UPDATE' | 'ACTION' | 'RESOLUTION';
export type LocationType =
  | 'COLLEGE'
  | 'HOSTEL'
  | 'LECTURE_HALL'
  | 'LABORATORY'
  | 'ADMINISTRATIVE'
  | 'LIBRARY'
  | 'OTHER';
export type NotificationType = 'NEW_EMERGENCY' | 'ASSIGNMENT' | 'STATUS_CHANGE' | 'MESSAGE' | 'SYSTEM';

export const ROLES: Role[] = [
  'STUDENT',
  'LECTURER',
  'STAFF',
  'SECURITY_OFFICER',
  'EMERGENCY_COORDINATOR',
  'ADMIN',
];
export const SELF_REGISTRATION_ROLES: Role[] = ['STUDENT'];
export const SEVERITIES: Severity[] = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'];
export const STATUSES: EmergencyStatus[] = [
  'REPORTED',
  'ACKNOWLEDGED',
  'ASSIGNED',
  'IN_PROGRESS',
  'RESOLVED',
  'CLOSED',
  'REOPENED',
];
export const ACTIVE_STATUSES: EmergencyStatus[] = [
  'REPORTED',
  'ACKNOWLEDGED',
  'ASSIGNED',
  'IN_PROGRESS',
  'REOPENED',
];
export const LOCATION_TYPES: LocationType[] = [
  'COLLEGE',
  'HOSTEL',
  'LECTURE_HALL',
  'LABORATORY',
  'ADMINISTRATIVE',
  'LIBRARY',
  'OTHER',
];

export const ROLE_LABEL: Record<Role, string> = {
  STUDENT: 'Student',
  LECTURER: 'Lecturer',
  STAFF: 'University staff',
  SECURITY_OFFICER: 'Response officer',
  EMERGENCY_COORDINATOR: 'Emergency coordinator',
  ADMIN: 'Administrator',
};
export const SEVERITY_LABEL: Record<Severity, string> = {
  LOW: 'Low',
  MEDIUM: 'Medium',
  HIGH: 'High',
  CRITICAL: 'Critical',
};
export const STATUS_LABEL: Record<EmergencyStatus, string> = {
  REPORTED: 'Reported',
  ACKNOWLEDGED: 'Acknowledged',
  ASSIGNED: 'Assigned',
  IN_PROGRESS: 'In progress',
  RESOLVED: 'Resolved',
  CLOSED: 'Closed',
  REOPENED: 'Reopened',
};
export const ASSIGNMENT_LABEL: Record<AssignmentStatus, string> = {
  PENDING: 'Awaiting response',
  ACCEPTED: 'Accepted',
  REJECTED: 'Rejected',
  EN_ROUTE: 'En route',
  ON_SCENE: 'On scene',
  COMPLETED: 'Completed',
  REASSIGNED: 'Reassigned',
};
export const LOCATION_TYPE_LABEL: Record<LocationType, string> = {
  COLLEGE: 'College',
  HOSTEL: 'Hostel',
  LECTURE_HALL: 'Lecture hall',
  LABORATORY: 'Laboratory',
  ADMINISTRATIVE: 'Administrative building',
  LIBRARY: 'Library',
  OTHER: 'Other',
};

export const isManager = (role?: Role | null): boolean =>
  role === 'ADMIN' || role === 'EMERGENCY_COORDINATOR';

// ---------------------------------------------------------------------

export interface Team {
  id: string;
  name: string;
  description: string | null;
  isActive: boolean;
  members?: User[] | null;
}

export interface User {
  id: string;
  email: string;
  fullName: string;
  phone: string | null;
  identifier: string | null;
  avatar?: string | null;
  locationName?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  role: Role;
  isActive: boolean;
  teamId: string | null;
  team?: Team | null;
  lastLoginAt: string | null;
  createdAt: string;
}

export interface Category {
  id: string;
  name: string;
  description: string | null;
  icon: string;
  defaultSeverity: Severity;
  kind: 'EMERGENCY' | 'FACILITY';
  isActive: boolean;
}

export interface CampusLocation {
  id: string;
  name: string;
  type: LocationType;
  latitude: number;
  longitude: number;
  description: string | null;
  isActive: boolean;
}

export interface Contact {
  id: string;
  name: string;
  department: string | null;
  phone: string;
  email: string | null;
  sortOrder: number;
  isActive: boolean;
}

export interface CampusConfig {
  name: string;
  centerLat: number;
  centerLng: number;
  zoom: number;
}

export interface Evidence {
  id: string;
  originalName: string;
  mimeType: string;
  size: number;
  createdAt: string;
}

export interface StatusChange {
  id: string;
  fromStatus: EmergencyStatus | null;
  toStatus: EmergencyStatus;
  note: string | null;
  createdAt: string;
  changedBy: Pick<User, 'fullName' | 'role'> | null;
}

export interface IncidentMessage {
  id: string;
  type: MessageType;
  body: string;
  createdAt: string;
  author: Pick<User, 'id' | 'fullName' | 'role'> | null;
}

export interface Assignment {
  id: string;
  status: AssignmentStatus;
  isActive: boolean;
  note: string | null;
  rejectionReason: string | null;
  respondedAt: string | null;
  createdAt: string;
  officer: Pick<User, 'id' | 'fullName' | 'phone'> | null;
  team: Pick<Team, 'id' | 'name'> | null;
  assignedBy: Pick<User, 'fullName'> | null;
  emergency?: Emergency | null;
}

export interface Emergency {
  id: string;
  reference: string;
  title: string;
  description: string;
  severity: Severity;
  priority: Severity;
  status: EmergencyStatus;
  isAnonymous: boolean;
  latitude: number | null;
  longitude: number | null;
  locationDescription: string | null;
  createdAt: string;
  updatedAt: string;
  acknowledgedAt: string | null;
  arrivedAt: string | null;
  resolvedAt: string | null;
  closedAt: string | null;
  category: Pick<Category, 'id' | 'name' | 'icon'> | null;
  location: Pick<CampusLocation, 'id' | 'name'> | null;
  reporter: { id: string; fullName: string; email?: string; phone?: string | null } | null;
  evidence?: Evidence[] | null;
  history?: StatusChange[] | null;
  messages?: IncidentMessage[] | null;
  assignments?: Assignment[] | null;
}

export interface AppNotification {
  id: string;
  type: NotificationType;
  title: string;
  body: string;
  emergencyId: string | null;
  readAt: string | null;
  createdAt: string;
}

export interface Announcement {
  id: string;
  title: string;
  body: string;
  severity: Severity;
  authorName: string;
  location: string | null;
  createdAt: string;
}

export interface CountItem {
  label: string;
  count: number;
}

export interface Analytics {
  from: string;
  to: string;
  total: number;
  pending: number;
  active: number;
  resolved: number;
  byCategory: CountItem[];
  byPriority: CountItem[];
  byStatus: CountItem[];
  avgAcknowledgeSeconds: number | null;
  avgArrivalSeconds: number | null;
  avgResolutionSeconds: number | null;
  hotspots: { locationId: string | null; name: string; count: number; latitude: number | null; longitude: number | null; categories: CountItem[] }[];
  officers: {
    officerId: string;
    name: string;
    assigned: number;
    completed: number;
    rejected: number;
    avgResolutionSeconds: number | null;
  }[];
  trend: { date: string; count: number }[];
}

export interface AuditLogEntry {
  id: string;
  action: string;
  entity: string;
  entityId: string | null;
  actorEmail: string | null;
  details: string | null;
  ip: string | null;
  location: string | null;
  latitude: number | null;
  longitude: number | null;
  userAgent: string | null;
  createdAt: string;
}

export interface Page<T> {
  items: T[];
  total: number;
}

export interface EmergencySignal {
  id: string;
  reference: string;
  status: EmergencyStatus;
  severity: Severity;
  priority: Severity;
  at: string;
}

export interface StatCount {
  label: string;
  count: number;
}

export interface RecentDevice {
  id: string;
  userName: string;
  userEmail: string;
  deviceType: string;
  os: string;
  browser: string;
  loginCount: number;
  isNew: boolean;
  isShared: boolean;
  firstSeenAt: string;
  lastSeenAt: string;
}

export interface PlatformStats {
  totalUsers: number;
  activeUsers: number;
  inactiveUsers: number;
  newUsers7d: number;
  newUsers30d: number;
  signedInLast7d: number;
  usersByRole: StatCount[];
  totalReports: number;
  reports7d: number;
  reports30d: number;
  reportsByStatus: StatCount[];
  totalDevices: number;
  newDevices7d: number;
  newDevices30d: number;
  returningDevices: number;
  sharedDevices: number;
  usersWithManyDevices: number;
  devicesByType: StatCount[];
  devicesByOs: StatCount[];
  devicesByBrowser: StatCount[];
  recentDevices: RecentDevice[];
  daily: { date: string; accounts: number; reports: number; newDevices: number }[];
}
