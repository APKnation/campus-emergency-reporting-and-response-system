import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { API_URL } from './env';
import { GraphqlService } from './graphql.service';
import {
  Analytics,
  PlatformStats,
  Announcement,
  AppNotification,
  AuditLogEntry,
  Assignment,
  CampusConfig,
  CampusLocation,
  Category,
  Contact,
  Emergency,
  EmergencyStatus,
  Evidence,
  IncidentMessage,
  Page,
  Role,
  Severity,
  Team,
  User,
} from './models';

const USER_FIELDS = `id email fullName phone identifier avatar locationName latitude longitude role isActive teamId lastLoginAt createdAt team{id name}`;
const CATEGORY_FIELDS = `id name description icon defaultSeverity kind isActive`;
const LOCATION_FIELDS = `id name type latitude longitude description isActive`;
const CONTACT_FIELDS = `id name department phone email sortOrder isActive`;

const EMERGENCY_LIST = `id reference title severity priority status createdAt updatedAt isAnonymous latitude longitude
  locationDescription category{id name icon} location{id name} reporter{id fullName}`;

const EMERGENCY_DETAIL = `${EMERGENCY_LIST} description acknowledgedAt arrivedAt resolvedAt closedAt
  reporter{id fullName email phone}
  evidence{id originalName mimeType size createdAt}
  history{id fromStatus toStatus note createdAt changedBy{fullName role}}
  messages{id type body createdAt author{id fullName role}}
  assignments{id status isActive note rejectionReason respondedAt createdAt officer{id fullName phone} team{id name} assignedBy{fullName}}`;

const ASSIGNMENT_FIELDS = `id status isActive note rejectionReason respondedAt createdAt officer{id fullName phone} team{id name}
  assignedBy{fullName} emergency{${EMERGENCY_LIST}}`;

export interface EmergencyFilter {
  search?: string;
  categoryId?: string;
  priorities?: Severity[];
  statuses?: EmergencyStatus[];
  activeOnly?: boolean;
  locationId?: string;
  from?: string;
  to?: string;
  limit?: number;
  offset?: number;
}

export interface CreateEmergencyPayload {
  categoryId: string;
  title: string;
  description: string;
  severity: Severity;
  latitude?: number | null;
  longitude?: number | null;
  locationId?: string | null;
  locationDescription?: string | null;
  isAnonymous: boolean;
}

/** Typed facade over the GraphQL and REST endpoints. */
@Injectable({ providedIn: 'root' })
export class ApiService {
  private readonly gql = inject(GraphqlService);
  private readonly http = inject(HttpClient);

  private async call<T, K extends string>(query: string, key: K, variables?: Record<string, unknown>): Promise<T> {
    const data = await this.gql.request<Record<K, T>>(query, variables);
    return data[key];
  }

  // ---- Auth & profile ---------------------------------------------------

  login(email: string, password: string) {
    return this.call<{ accessToken: string; refreshToken: string; user: User }, 'login'>(
      `mutation($i:LoginInput!){login(input:$i){accessToken refreshToken user{${USER_FIELDS}}}}`,
      'login',
      { i: { email, password } },
    );
  }

  register(input: { email: string; password: string; fullName: string; role: Role; phone?: string; identifier?: string; latitude?: number; longitude?: number; locationName?: string }) {
    return this.call<{ accessToken: string; refreshToken: string; user: User }, 'register'>(
      `mutation($i:RegisterInput!){register(input:$i){accessToken refreshToken user{${USER_FIELDS}}}}`,
      'register',
      { i: input },
    );
  }

  googleClientId() {
    return this.call<string | null, 'googleClientId'>('{googleClientId}', 'googleClientId');
  }

  googleSignIn(idToken: string) {
    return this.call<{ accessToken: string; refreshToken: string; user: User }, 'googleSignIn'>(
      `mutation($i:GoogleSignInInput!){googleSignIn(input:$i){accessToken refreshToken user{${USER_FIELDS}}}}`,
      'googleSignIn',
      { i: { idToken } },
    );
  }

  touchSession() {
    return this.call<boolean, 'touchSession'>('mutation{touchSession}', 'touchSession');
  }

  logout(refreshToken: string | null) {
    return this.call<boolean, 'logout'>(`mutation($r:String){logout(refreshToken:$r)}`, 'logout', { r: refreshToken });
  }

  logoutAllDevices() {
    return this.call<boolean, 'logoutAllDevices'>(`mutation{logoutAllDevices}`, 'logoutAllDevices');
  }

  requestPasswordReset(email: string) {
    return this.call<boolean, 'requestPasswordReset'>(
      `mutation($i:ForgotPasswordInput!){requestPasswordReset(input:$i)}`,
      'requestPasswordReset',
      { i: { email } },
    );
  }

  resetPassword(token: string, newPassword: string) {
    return this.call<boolean, 'resetPassword'>(`mutation($i:ResetPasswordInput!){resetPassword(input:$i)}`, 'resetPassword', {
      i: { token, newPassword },
    });
  }

  me() {
    return this.call<User, 'me'>(`{me{${USER_FIELDS}}}`, 'me');
  }

  updateMyProfile(input: { fullName?: string; phone?: string; identifier?: string; avatar?: string; latitude?: number; longitude?: number; locationName?: string }) {
    return this.call<User, 'updateMyProfile'>(
      `mutation($i:UpdateProfileInput!){updateMyProfile(input:$i){${USER_FIELDS}}}`,
      'updateMyProfile',
      { i: input },
    );
  }

  changeMyPassword(currentPassword: string, newPassword: string) {
    return this.call<boolean, 'changeMyPassword'>(`mutation($i:ChangePasswordInput!){changeMyPassword(input:$i)}`, 'changeMyPassword', {
      i: { currentPassword, newPassword },
    });
  }

  // ---- Reference data ---------------------------------------------------

  campusConfig() {
    return this.call<CampusConfig, 'campusConfig'>(`{campusConfig{name centerLat centerLng zoom}}`, 'campusConfig');
  }

  emergencyContacts() {
    return this.call<Contact[], 'emergencyContacts'>(`{emergencyContacts{${CONTACT_FIELDS}}}`, 'emergencyContacts');
  }

  categories() {
    return this.call<Category[], 'emergencyCategories'>(`{emergencyCategories{${CATEGORY_FIELDS}}}`, 'emergencyCategories');
  }

  locations() {
    return this.call<CampusLocation[], 'campusLocations'>(`{campusLocations{${LOCATION_FIELDS}}}`, 'campusLocations');
  }

  // ---- Emergencies ------------------------------------------------------

  createEmergency(input: CreateEmergencyPayload) {
    return this.call<Emergency, 'createEmergency'>(
      `mutation($i:CreateEmergencyInput!){createEmergency(input:$i){${EMERGENCY_LIST}}}`,
      'createEmergency',
      { i: input },
    );
  }

  updateMyEmergency(input: Partial<CreateEmergencyPayload> & { id: string }) {
    return this.call<Emergency, 'updateMyEmergency'>(
      `mutation($i:UpdateMyEmergencyInput!){updateMyEmergency(input:$i){${EMERGENCY_LIST}}}`,
      'updateMyEmergency',
      { i: input },
    );
  }

  deleteMyEmergency(id: string) {
    return this.call<boolean, 'deleteMyEmergency'>(`mutation($id:ID!){deleteMyEmergency(id:$id)}`, 'deleteMyEmergency', { id });
  }

  myEmergencies() {
    return this.call<Emergency[], 'myEmergencies'>(`{myEmergencies{${EMERGENCY_LIST}}}`, 'myEmergencies');
  }

  emergency(id: string) {
    return this.call<Emergency, 'emergency'>(`query($id:ID!){emergency(id:$id){${EMERGENCY_DETAIL}}}`, 'emergency', { id });
  }

  emergencies(filter: EmergencyFilter) {
    return this.call<Page<Emergency>, 'emergencies'>(
      `query($f:EmergencyFilterInput){emergencies(filter:$f){total items{${EMERGENCY_LIST}}}}`,
      'emergencies',
      { f: { limit: 25, offset: 0, ...filter } },
    );
  }

  incidentMessages(emergencyId: string) {
    return this.call<IncidentMessage[], 'incidentMessages'>(
      `query($id:ID!){incidentMessages(emergencyId:$id){id type body createdAt author{id fullName role}}}`,
      'incidentMessages',
      { id: emergencyId },
    );
  }

  postMessage(emergencyId: string, body: string, type: 'MESSAGE' | 'UPDATE' | 'ACTION' = 'MESSAGE') {
    return this.call<IncidentMessage, 'postIncidentMessage'>(
      `mutation($i:PostMessageInput!){postIncidentMessage(input:$i){id type body createdAt author{id fullName role}}}`,
      'postIncidentMessage',
      { i: { emergencyId, body, type } },
    );
  }

  updateClassification(emergencyId: string, input: { categoryId?: string; priority?: Severity; note?: string }) {
    return this.call<Emergency, 'updateEmergencyClassification'>(
      `mutation($i:UpdateClassificationInput!){updateEmergencyClassification(input:$i){${EMERGENCY_DETAIL}}}`,
      'updateEmergencyClassification',
      { i: { emergencyId, ...input } },
    );
  }

  changeStatus(emergencyId: string, status: EmergencyStatus, note?: string) {
    return this.call<Emergency, 'changeEmergencyStatus'>(
      `mutation($i:ChangeStatusInput!){changeEmergencyStatus(input:$i){${EMERGENCY_DETAIL}}}`,
      'changeEmergencyStatus',
      { i: { emergencyId, status, note } },
    );
  }

  reopen(emergencyId: string, reason: string) {
    return this.call<Emergency, 'reopenEmergency'>(
      `mutation($i:ReopenInput!){reopenEmergency(input:$i){${EMERGENCY_DETAIL}}}`,
      'reopenEmergency',
      { i: { emergencyId, reason } },
    );
  }

  assign(emergencyId: string, target: { officerId?: string; teamId?: string }, note?: string) {
    return this.call<Emergency, 'assignEmergency'>(
      `mutation($i:AssignEmergencyInput!){assignEmergency(input:$i){${EMERGENCY_DETAIL}}}`,
      'assignEmergency',
      { i: { emergencyId, ...target, note } },
    );
  }

  submitResolution(emergencyId: string, summary: string) {
    return this.call<Emergency, 'submitResolution'>(
      `mutation($i:SubmitResolutionInput!){submitResolution(input:$i){${EMERGENCY_DETAIL}}}`,
      'submitResolution',
      { i: { emergencyId, summary } },
    );
  }

  // ---- Officer workflow -------------------------------------------------

  myAssignments() {
    return this.call<Assignment[], 'myAssignments'>(`{myAssignments{${ASSIGNMENT_FIELDS}}}`, 'myAssignments');
  }

  respondToAssignment(assignmentId: string, accept: boolean, reason?: string) {
    return this.call<Assignment, 'respondToAssignment'>(
      `mutation($i:RespondToAssignmentInput!){respondToAssignment(input:$i){${ASSIGNMENT_FIELDS}}}`,
      'respondToAssignment',
      { i: { assignmentId, accept, reason } },
    );
  }

  updateResponseStatus(assignmentId: string, status: 'EN_ROUTE' | 'ON_SCENE') {
    return this.call<Assignment, 'updateResponseStatus'>(
      `mutation($i:UpdateResponseStatusInput!){updateResponseStatus(input:$i){${ASSIGNMENT_FIELDS}}}`,
      'updateResponseStatus',
      { i: { assignmentId, status } },
    );
  }

  responders() {
    return this.call<User[], 'responders'>(`{responders{${USER_FIELDS}}}`, 'responders');
  }

  teams() {
    return this.call<Team[], 'teamsList'>(`{teamsList{id name description isActive members{id fullName isActive}}}`, 'teamsList');
  }

  // ---- Evidence (REST) --------------------------------------------------

  async uploadEvidence(emergencyId: string, file: File): Promise<Evidence> {
    const form = new FormData();
    form.append('file', file);
    return firstValueFrom(this.http.post<Evidence>(`${API_URL}/api/emergencies/${emergencyId}/evidence`, form));
  }

  async evidenceBlob(id: string): Promise<Blob> {
    return firstValueFrom(this.http.get(`${API_URL}/api/evidence/${id}`, { responseType: 'blob' }));
  }

  // ---- Notifications ----------------------------------------------------

  notifications(unreadOnly = false, limit = 40) {
    return this.call<{ items: AppNotification[]; total: number; unread: number }, 'myNotifications'>(
      `query($u:Boolean,$l:Int){myNotifications(unreadOnly:$u,limit:$l){total unread items{id type title body emergencyId readAt createdAt}}}`,
      'myNotifications',
      { u: unreadOnly, l: limit },
    );
  }

  markNotificationRead(id: string) {
    return this.call<boolean, 'markNotificationRead'>(`mutation($id:ID!){markNotificationRead(id:$id)}`, 'markNotificationRead', { id });
  }

  markAllNotificationsRead() {
    return this.call<boolean, 'markAllNotificationsRead'>(`mutation{markAllNotificationsRead}`, 'markAllNotificationsRead');
  }

  announcements(limit = 5) {
    return this.call<Announcement[], 'announcements'>(
      `query($l:Int){announcements(limit:$l){id title body severity authorName location createdAt}}`,
      'announcements',
      { l: limit },
    );
  }

  broadcast(input: { title: string; body: string; severity: Severity; location?: string | null }) {
    return this.call<Announcement, 'broadcastAnnouncement'>(
      `mutation($i:AnnouncementInput!){broadcastAnnouncement(input:$i){id title body severity authorName location createdAt}}`,
      'broadcastAnnouncement',
      { i: input },
    );
  }

  // ---- Analytics --------------------------------------------------------

  platformStats() {
    return this.call<PlatformStats, 'platformStats'>(
      `query{platformStats{totalUsers activeUsers inactiveUsers newUsers7d newUsers30d signedInLast7d usersByRole{label count}
        totalReports reports7d reports30d reportsByStatus{label count}
        totalDevices newDevices7d newDevices30d returningDevices sharedDevices usersWithManyDevices
        devicesByType{label count} devicesByOs{label count} devicesByBrowser{label count}
        recentDevices{id userName userEmail deviceType os browser loginCount isNew isShared firstSeenAt lastSeenAt}
        daily{date accounts reports newDevices}}}`,
      'platformStats',
    );
  }

  incidentTotals() {
    return this.call<{ label: EmergencyStatus; count: number }[], 'incidentTotals'>('query{incidentTotals{label count}}', 'incidentTotals');
  }

  analytics(range: { from?: string; to?: string } = {}) {
    return this.call<Analytics, 'analyticsSummary'>(
      `query($r:DateRangeInput){analyticsSummary(range:$r){from to total pending active resolved
        byCategory{label count} byPriority{label count} byStatus{label count}
        avgAcknowledgeSeconds avgArrivalSeconds avgResolutionSeconds
        hotspots{locationId name count latitude longitude categories{label count}}
        officers{officerId name assigned completed rejected avgResolutionSeconds}
        trend{date count}}}`,
      'analyticsSummary',
      { r: range },
    );
  }

  exportCsv(range: { from?: string; to?: string } = {}) {
    return this.call<string, 'exportEmergenciesCsv'>(`query($r:DateRangeInput){exportEmergenciesCsv(range:$r)}`, 'exportEmergenciesCsv', { r: range });
  }

  // ---- Administration ---------------------------------------------------

  users(filter: { search?: string; role?: Role; isActive?: boolean; limit?: number; offset?: number }) {
    return this.call<Page<User>, 'users'>(
      `query($f:UsersFilterInput){users(filter:$f){total items{${USER_FIELDS}}}}`,
      'users',
      { f: { limit: 25, offset: 0, ...filter } },
    );
  }

  adminCreateUser(input: {
    email: string;
    password: string;
    fullName: string;
    role: Role;
    phone?: string;
    teamId?: string;
  }) {
    return this.call<User, 'adminCreateUser'>(
      `mutation($i:AdminCreateUserInput!){adminCreateUser(input:$i){${USER_FIELDS}}}`,
      'adminCreateUser',
      { i: input },
    );
  }

  adminUpdateUser(input: { id: string; fullName?: string; role?: Role; isActive?: boolean; teamId?: string }) {
    return this.call<User, 'adminUpdateUser'>(
      `mutation($i:AdminUpdateUserInput!){adminUpdateUser(input:$i){${USER_FIELDS}}}`,
      'adminUpdateUser',
      { i: input },
    );
  }

  saveTeam(input: { id?: string; name: string; description?: string; isActive?: boolean }) {
    return this.call<Team, 'saveTeam'>(`mutation($i:TeamInput!){saveTeam(input:$i){id name description isActive}}`, 'saveTeam', { i: input });
  }

  adminCategories() {
    return this.call<Category[], 'adminCategories'>(`{adminCategories{${CATEGORY_FIELDS}}}`, 'adminCategories');
  }

  saveCategory(input: Partial<Category> & { name: string }) {
    const { id, name, description, icon, defaultSeverity, isActive } = input;
    return this.call<Category, 'saveCategory'>(`mutation($i:CategoryInput!){saveCategory(input:$i){${CATEGORY_FIELDS}}}`, 'saveCategory', {
      i: { id, name, description, icon, defaultSeverity, isActive },
    });
  }

  adminLocations() {
    return this.call<CampusLocation[], 'adminLocations'>(`{adminLocations{${LOCATION_FIELDS}}}`, 'adminLocations');
  }

  saveLocation(input: Partial<CampusLocation> & Pick<CampusLocation, 'name' | 'type' | 'latitude' | 'longitude'>) {
    const { id, name, type, latitude, longitude, description, isActive } = input;
    return this.call<CampusLocation, 'saveLocation'>(`mutation($i:LocationInput!){saveLocation(input:$i){${LOCATION_FIELDS}}}`, 'saveLocation', {
      i: { id, name, type, latitude, longitude, description, isActive },
    });
  }

  adminContacts() {
    return this.call<Contact[], 'adminContacts'>(`{adminContacts{${CONTACT_FIELDS}}}`, 'adminContacts');
  }

  saveContact(input: Partial<Contact> & Pick<Contact, 'name' | 'phone'>) {
    const { id, name, department, phone, email, sortOrder, isActive } = input;
    return this.call<Contact, 'saveContact'>(`mutation($i:ContactInput!){saveContact(input:$i){${CONTACT_FIELDS}}}`, 'saveContact', {
      i: { id, name, department, phone, email, sortOrder, isActive },
    });
  }

  adminDeleteUser(id: string) {
    return this.call<boolean, 'adminDeleteUser'>(`mutation($id:ID!){adminDeleteUser(id:$id)}`, 'adminDeleteUser', { id });
  }

  deleteTeam(id: string) {
    return this.call<boolean, 'deleteTeam'>(`mutation($id:ID!){deleteTeam(id:$id)}`, 'deleteTeam', { id });
  }

  deleteCategory(id: string) {
    return this.call<boolean, 'deleteCategory'>(`mutation($id:ID!){deleteCategory(id:$id)}`, 'deleteCategory', { id });
  }

  deleteLocation(id: string) {
    return this.call<boolean, 'deleteLocation'>(`mutation($id:ID!){deleteLocation(id:$id)}`, 'deleteLocation', { id });
  }

  deleteContact(id: string) {
    return this.call<boolean, 'deleteContact'>(`mutation($id:ID!){deleteContact(id:$id)}`, 'deleteContact', { id });
  }

  auditLogs(filter: { action?: string; limit?: number; offset?: number }) {
    return this.call<Page<AuditLogEntry>, 'auditLogs'>(
      `query($f:AuditLogFilterInput){auditLogs(filter:$f){total items{id action entity entityId actorEmail details ip location latitude longitude userAgent createdAt}}}`,
      'auditLogs',
      { f: { limit: 50, offset: 0, ...filter } },
    );
  }
}
