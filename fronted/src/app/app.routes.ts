import { Routes } from '@angular/router';
import { authGuard, guestGuard, roleGuard } from './core/guards';

const DESK = ['EMERGENCY_COORDINATOR', 'ADMIN'] as const;
/** Everyone except the system administrator, whose job is management only. */
const REPORTERS = ['STUDENT', 'LECTURER', 'STAFF', 'EMERGENCY_COORDINATOR', 'SECURITY_OFFICER'] as const;

export const routes: Routes = [
  // '/' → /home; authGuard sends signed-out users on to /login.
  { path: '', pathMatch: 'full', redirectTo: 'home' },

  // ---- Public ---------------------------------------------------------
  { path: 'emergency-contacts', title: 'Emergency contacts', loadComponent: () => import('./features/contacts/contacts.component').then((m) => m.PublicContactsPageComponent) },
  {
    path: '',
    loadComponent: () => import('./layout/public-layout.component').then((m) => m.PublicLayoutComponent),
    children: [
      { path: 'login', canActivate: [guestGuard], title: 'Sign in', loadComponent: () => import('./features/auth/login.component').then((m) => m.LoginComponent) },
      { path: 'register', canActivate: [guestGuard], title: 'Create account', loadComponent: () => import('./features/auth/register.component').then((m) => m.RegisterComponent) },
      { path: 'forgot-password', canActivate: [guestGuard], title: 'Reset password', loadComponent: () => import('./features/auth/forgot-password.component').then((m) => m.ForgotPasswordComponent) },
      { path: 'reset-password', canActivate: [guestGuard], title: 'Choose a new password', loadComponent: () => import('./features/auth/reset-password.component').then((m) => m.ResetPasswordComponent) },
    ],
  },

  // ---- Signed in ------------------------------------------------------
  {
    path: '',
    canActivate: [authGuard],
    loadComponent: () => import('./layout/shell.component').then((m) => m.ShellComponent),
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'home' },
      { path: 'overview', title: 'Overview', canActivate: [roleGuard(...DESK)], loadComponent: () => import('./features/overview/overview.component').then((m) => m.OverviewComponent) },
      { path: 'home', title: 'Home', canActivate: [roleGuard(...REPORTERS)], loadComponent: () => import('./features/home/home.component').then((m) => m.HomeComponent) },
      { path: 'report/new', title: 'Report an emergency', canActivate: [roleGuard(...REPORTERS)], loadComponent: () => import('./features/report/report-form.component').then((m) => m.ReportFormComponent) },
      { path: 'reports', title: 'My reports', canActivate: [roleGuard(...REPORTERS)], loadComponent: () => import('./features/report/my-reports.component').then((m) => m.MyReportsComponent) },
      { path: 'reports/:id/edit', title: 'Edit report', canActivate: [roleGuard(...REPORTERS)], loadComponent: () => import('./features/report/report-form.component').then((m) => m.ReportFormComponent) },
      { path: 'incidents', title: 'Incident board', canActivate: [roleGuard(...DESK)], loadComponent: () => import('./features/incidents/incident-board.component').then((m) => m.IncidentBoardComponent) },
      { path: 'incidents/:id', title: 'Incident', loadComponent: () => import('./features/incidents/incident-detail.component').then((m) => m.IncidentDetailComponent) },
      { path: 'assignments', title: 'My assignments', canActivate: [roleGuard('SECURITY_OFFICER')], loadComponent: () => import('./features/assignments/assignments.component').then((m) => m.AssignmentsComponent) },
      { path: 'scan', title: 'Scan QR code', loadComponent: () => import('./features/scan/scan.component').then((m) => m.ScanComponent) },
      { path: 'place/:id', title: 'Campus place', loadComponent: () => import('./features/place/place.component').then((m) => m.PlaceComponent) },
      { path: 'map', title: 'Campus map', loadComponent: () => import('./features/map/map-page.component').then((m) => m.MapPageComponent) },
      { path: 'notifications', title: 'Notifications', loadComponent: () => import('./features/notifications/notifications.component').then((m) => m.NotificationsComponent) },
      { path: 'announcements', title: 'Announcements', loadComponent: () => import('./features/announcements/announcements.component').then((m) => m.AnnouncementsComponent) },
      { path: 'broadcast', title: 'Broadcast alert', canActivate: [roleGuard(...DESK, 'SECURITY_OFFICER')], loadComponent: () => import('./features/notifications/broadcast.component').then((m) => m.BroadcastComponent) },
      { path: 'analytics', title: 'Analytics', canActivate: [roleGuard(...DESK)], loadComponent: () => import('./features/analytics/analytics.component').then((m) => m.AnalyticsComponent) },
      { path: 'contacts', title: 'Emergency contacts', loadComponent: () => import('./features/contacts/contacts.component').then((m) => m.ContactsComponent) },
      { path: 'safety', title: 'Safety tips', loadComponent: () => import('./features/safety/safety.component').then((m) => m.SafetyComponent) },
      { path: 'profile', title: 'My profile', loadComponent: () => import('./features/profile/profile.component').then((m) => m.ProfileComponent) },
      {
        path: 'admin',
        canActivate: [roleGuard('ADMIN')],
        children: [
          { path: '', pathMatch: 'full', redirectTo: 'users' },
          { path: 'visitors', title: 'Visitors', loadComponent: () => import('./features/overview/visitors.component').then((m) => m.VisitorsComponent) },
          { path: 'users', title: 'Users', loadComponent: () => import('./features/admin/users.component').then((m) => m.UsersAdminComponent) },
          { path: 'teams', title: 'Response teams', loadComponent: () => import('./features/admin/teams.component').then((m) => m.TeamsAdminComponent) },
          { path: 'categories', title: 'Categories', loadComponent: () => import('./features/admin/categories.component').then((m) => m.CategoriesAdminComponent) },
          { path: 'locations', title: 'Campus locations', loadComponent: () => import('./features/admin/locations.component').then((m) => m.LocationsAdminComponent) },
          { path: 'contacts', title: 'Emergency contacts', loadComponent: () => import('./features/admin/contacts-admin.component').then((m) => m.ContactsAdminComponent) },
          { path: 'audit', title: 'Audit log', loadComponent: () => import('./features/admin/audit.component').then((m) => m.AuditComponent) },
        ],
      },
    ],
  },

  { path: '**', title: 'Page not found', loadComponent: () => import('./features/not-found.component').then((m) => m.NotFoundComponent) },
];
