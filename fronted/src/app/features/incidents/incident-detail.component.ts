import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, OnDestroy, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AlertService } from '../../core/alert.service';
import { ApiService } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import { errorMessage } from '../../core/graphql.service';
import {
  Assignment,
  CampusConfig,
  Category,
  Emergency,
  EmergencyStatus,
  isManager,
  SEVERITIES,
  SEVERITY_LABEL,
  STATUS_LABEL,
  Severity,
  Team,
  User,
} from '../../core/models';
import { RealtimeService } from '../../core/realtime.service';
import { ToastService } from '../../core/toast.service';
import { AssignmentBadgeComponent, SeverityBadgeComponent, StatusBadgeComponent } from '../../shared/badges.component';
import { CampusMapComponent } from '../../shared/campus-map.component';
import { DurationPipe, TimeAgoPipe } from '../../shared/format';
import { categoryIcon, IconComponent } from '../../shared/icon.component';
import { ModalComponent } from '../../shared/ui.components';
import { EvidenceGalleryComponent } from './evidence-gallery.component';
import { IncidentChatComponent } from './incident-chat.component';

const STEPS: { status: EmergencyStatus; label: string }[] = [
  { status: 'REPORTED', label: 'Reported' },
  { status: 'ACKNOWLEDGED', label: 'Acknowledged' },
  { status: 'ASSIGNED', label: 'Assigned' },
  { status: 'IN_PROGRESS', label: 'In progress' },
  { status: 'RESOLVED', label: 'Resolved' },
  { status: 'CLOSED', label: 'Closed' },
];

@Component({
  selector: 'app-incident-detail',
  imports: [
    DatePipe,
    FormsModule,
    RouterLink,
    IconComponent,
    SeverityBadgeComponent,
    StatusBadgeComponent,
    AssignmentBadgeComponent,
    CampusMapComponent,
    IncidentChatComponent,
    EvidenceGalleryComponent,
    ModalComponent,
    TimeAgoPipe,
    DurationPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <a [routerLink]="backLink()" class="mb-4 inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"><app-icon name="arrow-left" class="size-4" /> Back</a>

    @if (loading() && !e()) {
      <div class="space-y-4"><div class="skeleton h-24"></div><div class="skeleton h-96"></div></div>
    } @else if (loadError()) {
      <div class="card card-pad text-center">
        <p class="font-medium">{{ loadError() }}</p>
        <button type="button" class="btn-secondary mt-4" (click)="load()">Try again</button>
      </div>
    } @else if (e(); as em) {
      <!-- Header -->
      <header class="card card-pad animate-fade-up">
        <div class="flex flex-wrap items-start justify-between gap-4">
          <div class="flex min-w-0 gap-4">
            <span class="hidden size-12 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-700 sm:flex"><app-icon [name]="icon(em.category?.icon)" class="size-6" /></span>
            <div class="min-w-0">
              <p class="text-xs font-semibold tracking-wide text-slate-500 uppercase">{{ em.reference }} · {{ em.category?.name }}</p>
              <h1 class="mt-0.5 text-xl font-semibold break-words text-slate-900 sm:text-2xl">{{ em.title }}</h1>
              <p class="mt-1.5 text-sm text-slate-500">
                Reported {{ em.createdAt | timeAgo }} · {{ em.createdAt | date: 'medium' }}
                @if (em.isAnonymous && !em.reporter) { · Anonymous reporter } @else if (em.reporter) { · by {{ em.reporter.fullName }} }
              </p>
            </div>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <app-severity-badge [value]="em.priority" />
            <app-status-badge [value]="em.status" />
          </div>
        </div>
        @if (canModify()) {
          <div class="mt-4 flex flex-wrap gap-2 border-t border-line pt-4">
            <a [routerLink]="['/reports', em.id, 'edit']" class="btn-secondary btn-sm"><app-icon name="edit" class="size-4" /> Edit report</a>
            <button type="button" class="btn-danger btn-sm" [class.is-loading]="pending() === 'Report deleted'" (click)="confirmDelete()"><app-icon name="trash" class="size-4" /> {{ pending() === 'Report deleted' ? 'Deleting…' : 'Delete report' }}</button>
            <p class="self-center text-xs text-muted">You can edit or delete this until the emergency desk acknowledges it.</p>
          </div>
        }

        <!-- Progress tracker -->
        <ol class="mt-6 grid grid-cols-6 gap-1" aria-label="Progress">
          @for (s of steps; track s.status; let i = $index) {
            <li class="min-w-0" [attr.aria-current]="i === stepIndex() ? 'step' : null">
              <div class="h-1.5 rounded-full" [class]="i <= stepIndex() ? (em.status === 'REOPENED' ? 'bg-accent-500' : 'bg-brand-700') : 'bg-slate-200'"></div>
              <p class="mt-1.5 truncate text-[11px] font-medium max-sm:sr-only sm:text-xs" [class]="i <= stepIndex() ? 'text-slate-900' : 'text-slate-400'">{{ s.label }}</p>
            </li>
          }
        </ol>
        @if (em.status === 'REOPENED') {
          <p class="mt-2 text-xs font-medium text-brand-700">This incident was reopened and is being handled again.</p>
        }
      </header>

      <div class="mt-5 grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <!-- Main column -->
        <div class="min-w-0 space-y-5">
          <section class="card card-pad">
            <h2 class="mb-2 font-semibold">What happened</h2>
            <p class="text-sm leading-relaxed whitespace-pre-wrap text-slate-700">{{ em.description }}</p>
            <dl class="mt-4 grid gap-3 border-t border-line pt-4 text-sm sm:grid-cols-2">
              <div><dt class="text-xs text-slate-500">Reporter's severity</dt><dd class="mt-0.5"><app-severity-badge [value]="em.severity" /></dd></div>
              <div>
                <dt class="text-xs text-slate-500">Location</dt>
                <dd class="mt-0.5 font-medium">{{ em.location?.name ?? em.locationDescription ?? 'Pin on map' }}</dd>
                @if (em.location && em.locationDescription) { <dd class="text-slate-500">{{ em.locationDescription }}</dd> }
              </div>
            </dl>
          </section>

          @if (em.latitude !== null && em.longitude !== null) {
            <section class="card overflow-hidden">
              <h2 class="border-b border-line px-5 py-3.5 font-semibold">Location</h2>
              <div class="h-64">
                <app-campus-map
                  [config]="config()"
                  [markers]="[{ id: em.id, lat: em.latitude, lng: em.longitude, label: em.reference, priority: em.priority }]"
                  ariaLabel="Map showing the incident location"
                />
              </div>
            </section>
          }

          <app-evidence-gallery [emergencyId]="em.id" [items]="em.evidence ?? []" [canUpload]="em.status !== 'CLOSED'" (uploaded)="load(false)" />

          <app-incident-chat [emergencyId]="em.id" [initial]="em.messages ?? []" [myId]="auth.user()!.id" [canPost]="em.status !== 'CLOSED'" [responder]="isManagerRole() || isOfficerRole()" />

          <section class="card card-pad">
            <h2 class="mb-4 font-semibold">History</h2>
            <ol class="relative space-y-4 border-l border-slate-200 pl-5">
              @for (h of historyDesc(); track h.id) {
                <li class="relative">
                  <span class="absolute top-1.5 -left-[25px] size-2.5 rounded-full border-2 border-white bg-brand-600 ring-1 ring-brand-200"></span>
                  <p class="text-sm font-medium text-slate-800">
                    @if (h.fromStatus === h.toStatus) { Updated } @else { {{ statusLabel[h.toStatus] }} }
                  </p>
                  @if (h.note) { <p class="text-sm text-slate-600">{{ h.note }}</p> }
                  <p class="text-xs text-slate-500">{{ h.changedBy?.fullName ?? 'System' }} · {{ h.createdAt | date: 'medium' }}</p>
                </li>
              }
            </ol>
          </section>
        </div>

        <!-- Side column -->
        <aside class="min-w-0 space-y-5">
          <!-- Officer actions -->
          @if (myAssignment(); as mine) {
            <section class="card card-pad border-brand-300 ring-1 ring-brand-200">
              <h2 class="mb-1 font-semibold">Your assignment</h2>
              <app-assignment-badge [value]="mine.status" />
              @if (mine.note) { <p class="mt-2 rounded-md bg-slate-50 p-2.5 text-sm text-slate-700">{{ mine.note }}</p> }
              <div class="mt-4 space-y-2">
                @switch (mine.status) {
                  @case ('PENDING') {
                    <button type="button" class="btn-primary w-full" [disabled]="busy()" [class.is-loading]="pending() === 'Assignment accepted'" (click)="accept(mine)"><app-icon name="check" class="size-4" /> {{ pending() === 'Assignment accepted' ? 'Accepting…' : 'Accept assignment' }}</button>
                    <button type="button" class="btn-secondary w-full" [disabled]="busy()" (click)="rejectAssignment()">Reject with reason</button>
                  }
                  @case ('ACCEPTED') {
                    <button type="button" class="btn-primary w-full" [disabled]="busy()" [class.is-loading]="pending() === 'Status: en route'" (click)="respond(mine, 'EN_ROUTE')">{{ pending() === 'Status: en route' ? 'Updating…' : 'I\'m on my way' }}</button>
                    <button type="button" class="btn-secondary w-full" [disabled]="busy()" [class.is-loading]="pending() === 'Status: on scene'" (click)="respond(mine, 'ON_SCENE')">{{ pending() === 'Status: on scene' ? 'Updating…' : 'I\'ve arrived on scene' }}</button>
                  }
                  @case ('EN_ROUTE') {
                    <button type="button" class="btn-primary w-full" [disabled]="busy()" [class.is-loading]="pending() === 'Status: on scene'" (click)="respond(mine, 'ON_SCENE')">{{ pending() === 'Status: on scene' ? 'Updating…' : 'I\'ve arrived on scene' }}</button>
                  }
                }
                @if (canResolve()) {
                  <button type="button" class="btn-secondary w-full" [disabled]="busy()" (click)="dialog.set('resolve')"><app-icon name="check-circle" class="size-4" /> Submit resolution report</button>
                }
              </div>
            </section>
          }

          <!-- Desk actions -->
          @if (isManagerRole() && em.status !== 'CLOSED') {
            <section class="card card-pad">
              <h2 class="mb-3 font-semibold">Emergency desk</h2>
              <div class="space-y-2">
                @if (em.status === 'REPORTED') {
                  <button type="button" class="btn-primary w-full" [disabled]="busy()" [class.is-loading]="pending() === 'Incident acknowledged'" (click)="changeStatus('ACKNOWLEDGED', 'Incident acknowledged')">{{ pending() === 'Incident acknowledged' ? 'Acknowledging…' : 'Acknowledge incident' }}</button>
                }
                @if (em.status === 'ACKNOWLEDGED' || em.status === 'ASSIGNED') {
                  <button type="button" class="btn-secondary w-full" [disabled]="busy()" [class.is-loading]="pending() === 'Marked in progress'" (click)="changeStatus('IN_PROGRESS', 'Marked in progress')">{{ pending() === 'Marked in progress' ? 'Updating…' : 'Mark in progress' }}</button>
                }
                @if (canResolve()) {
                  <button type="button" class="btn-secondary w-full" [disabled]="busy()" (click)="dialog.set('resolve')">Resolve incident</button>
                }
                @if (em.status === 'RESOLVED') {
                  <button type="button" class="btn-primary w-full" [disabled]="busy()" [class.is-loading]="pending() === 'Incident closed'" (click)="changeStatus('CLOSED', 'Incident closed')">{{ pending() === 'Incident closed' ? 'Closing…' : 'Close incident' }}</button>
                  <button type="button" class="btn-secondary w-full" [disabled]="busy()" (click)="dialog.set('reopen')">Reopen</button>
                }
              </div>

              @if (em.status !== 'RESOLVED') {
                <div class="mt-5 border-t border-line pt-4">
                  <label class="label" for="assignTo">{{ hasActiveAssignment() ? 'Reassign to' : 'Assign to' }}</label>
                  <select id="assignTo" class="input" [(ngModel)]="assignTarget">
                    <option value="">Choose officer or team…</option>
                    @if (teams().length) {
                      <optgroup label="Teams">
                        @for (t of teams(); track t.id) { <option [value]="'team:' + t.id">{{ t.name }} ({{ t.members?.length ?? 0 }})</option> }
                      </optgroup>
                    }
                    <optgroup label="Officers">
                      @for (o of responders(); track o.id) { <option [value]="'officer:' + o.id">{{ o.fullName }}{{ o.team ? ' · ' + o.team.name : '' }}</option> }
                    </optgroup>
                  </select>
                  <input class="input mt-2" [(ngModel)]="assignNote" placeholder="Instructions (optional)" maxlength="500" aria-label="Assignment instructions" />
                  <button type="button" class="btn-primary mt-2 w-full" [disabled]="busy() || !assignTarget" [class.is-loading]="pending() === 'Assignment sent'" (click)="assign()">{{ pending() === 'Assignment sent' ? 'Assigning…' : (hasActiveAssignment() ? 'Reassign' : 'Assign') }}</button>
                </div>
              }

              <div class="mt-5 border-t border-line pt-4">
                <p class="label">Classification</p>
                <div class="grid grid-cols-2 gap-2">
                  <select class="input" [(ngModel)]="priorityDraft" aria-label="Priority">
                    @for (s of severities; track s) { <option [value]="s">{{ severityLabel[s] }} priority</option> }
                  </select>
                  <select class="input" [(ngModel)]="categoryDraft" aria-label="Category">
                    @for (c of categories(); track c.id) { <option [value]="c.id">{{ c.name }}</option> }
                  </select>
                </div>
                <button type="button" class="btn-secondary mt-2 w-full" [disabled]="busy() || !classificationChanged()" [class.is-loading]="pending() === 'Classification updated'" (click)="classify()">{{ pending() === 'Classification updated' ? 'Saving…' : 'Update classification' }}</button>
              </div>
            </section>
          } @else if (isManagerRole() && em.status === 'CLOSED') {
            <section class="card card-pad">
              <h2 class="mb-2 font-semibold">Emergency desk</h2>
              <button type="button" class="btn-secondary w-full" [disabled]="busy()" (click)="dialog.set('reopen')">Reopen incident</button>
            </section>
          }

          <!-- Responders -->
          <section class="card card-pad">
            <h2 class="mb-3 font-semibold">Response</h2>
            @for (a of assignmentsDesc(); track a.id) {
              <div class="mb-3 rounded-lg border p-3 last:mb-0" [class]="a.isActive ? 'border-brand-200 bg-brand-50/40' : 'border-line opacity-75'">
                <div class="flex items-center justify-between gap-2">
                  <p class="min-w-0 truncate text-sm font-medium">{{ a.officer?.fullName ?? (a.team ? a.team.name + ' (team)' : 'Unassigned') }}</p>
                  <app-assignment-badge [value]="a.status" />
                </div>
                @if (a.team && a.officer) { <p class="text-xs text-slate-500">Team {{ a.team.name }}</p> }
                @if (a.officer?.phone && isResponderView()) { <p class="mt-1 text-xs text-slate-500">{{ a.officer?.phone }}</p> }
                @if (a.rejectionReason) { <p class="mt-1.5 text-xs text-alert-700">Reason: {{ a.rejectionReason }}</p> }
                <p class="mt-1 text-[11px] text-slate-500">{{ a.createdAt | timeAgo }}@if (a.assignedBy) { · by {{ a.assignedBy.fullName }} }</p>
              </div>
            } @empty {
              <p class="text-sm text-slate-500">{{ em.status === 'REPORTED' ? 'Waiting for the emergency desk to review.' : 'No responder assigned yet.' }}</p>
            }
          </section>

          <section class="card card-pad">
            <h2 class="mb-3 font-semibold">Key times</h2>
            <dl class="space-y-2.5 text-sm">
              <div class="flex justify-between gap-3"><dt class="text-slate-500">Acknowledged</dt><dd class="font-medium">{{ em.acknowledgedAt ? (em.acknowledgedAt | date: 'short') : '—' }}</dd></div>
              <div class="flex justify-between gap-3"><dt class="text-slate-500">Responder on scene</dt><dd class="font-medium">{{ em.arrivedAt ? (em.arrivedAt | date: 'short') : '—' }}</dd></div>
              <div class="flex justify-between gap-3"><dt class="text-slate-500">Resolved</dt><dd class="font-medium">{{ em.resolvedAt ? (em.resolvedAt | date: 'short') : '—' }}</dd></div>
              <div class="flex justify-between gap-3 border-t border-line pt-2.5"><dt class="text-slate-500">Time to acknowledge</dt><dd class="font-medium">{{ ackSeconds() | duration }}</dd></div>
            </dl>
            @if (em.reporter?.phone && isResponderView()) {
              <p class="mt-3 flex items-center gap-2 border-t border-line pt-3 text-sm"><app-icon name="phone" class="size-4 text-slate-500" /> Reporter: <a class="font-medium text-brand-700" [href]="'tel:' + em.reporter?.phone">{{ em.reporter?.phone }}</a></p>
            }
          </section>
        </aside>
      </div>

      <!-- Dialogs -->
      <app-modal [open]="dialog() === 'resolve'" title="Resolution report" (closed)="closeDialog()">
        <label class="label" for="summary">What was done to resolve this incident?</label>
        <textarea id="summary" class="input !min-h-32" [(ngModel)]="text" maxlength="4000" placeholder="Describe the actions taken, the outcome and any follow-up needed (at least 10 characters)."></textarea>
        @if (text && text.trim().length < 10) { <p class="field-error" role="alert">Resolution report needs at least 10 characters ({{ text.trim().length }}/10).</p> }
        <p class="hint">The reporter will be told the incident is resolved.</p>
        <div class="mt-4 flex justify-end gap-2">
          <button type="button" class="btn-secondary" (click)="closeDialog()">Cancel</button>
          <button type="button" class="btn-primary" [disabled]="busy() || text.trim().length < 10" [class.is-loading]="pending() === 'Incident resolved'" (click)="resolve()">{{ pending() === 'Incident resolved' ? 'Submitting…' : 'Submit and resolve' }}</button>
        </div>
      </app-modal>

      <app-modal [open]="dialog() === 'reopen'" title="Reopen incident" (closed)="closeDialog()">
        <label class="label" for="why">Why is this being reopened?</label>
        <textarea id="why" class="input" [(ngModel)]="text" maxlength="500" placeholder="At least 5 characters"></textarea>
        @if (text && text.trim().length < 5) { <p class="field-error" role="alert">Reason needs at least 5 characters ({{ text.trim().length }}/5).</p> }
        <div class="mt-4 flex justify-end gap-2">
          <button type="button" class="btn-secondary" (click)="closeDialog()">Cancel</button>
          <button type="button" class="btn-primary" [disabled]="busy() || text.trim().length < 5" [class.is-loading]="pending() === 'Incident reopened'" (click)="reopen()">{{ pending() === 'Incident reopened' ? 'Opening…' : 'Reopen incident' }}</button>
        </div>
      </app-modal>
    }
  `,
})
export class IncidentDetailComponent implements OnDestroy {
  protected readonly auth = inject(AuthService);
  private readonly api = inject(ApiService);
  private readonly realtime = inject(RealtimeService);
  private readonly toast = inject(ToastService);
  private readonly alerts = inject(AlertService);
  private readonly destroyRef = inject(DestroyRef);

  /** Bound from the route parameter. */
  readonly id = input.required<string>();

  protected readonly steps = STEPS;
  protected readonly severities = SEVERITIES;
  protected readonly severityLabel = SEVERITY_LABEL;
  protected readonly statusLabel = STATUS_LABEL;
  protected readonly icon = categoryIcon;

  protected readonly e = signal<Emergency | null>(null);
  protected readonly loading = signal(true);
  protected readonly loadError = signal<string | null>(null);
  protected readonly busy = signal(false);
  /** The action now running, named by its success message. */
  protected readonly pending = signal('');
  protected readonly dialog = signal<'reject' | 'resolve' | 'reopen' | 'delete' | null>(null);
  protected readonly config = signal<CampusConfig | null>(null);
  protected readonly responders = signal<User[]>([]);
  protected readonly teams = signal<Team[]>([]);
  protected readonly categories = signal<Category[]>([]);

  protected assignTarget = '';
  protected assignNote = '';
  protected priorityDraft: Severity = 'MEDIUM';
  protected categoryDraft = '';
  protected text = '';

  private readonly router = inject(Router);
  protected readonly canModify = computed(() => {
    const e = this.e();
    const me = this.auth.user();
    return !!e && !!me && e.status === 'REPORTED' && e.reporter?.id === me.id && me.role !== 'ADMIN';
  });
  protected readonly isManagerRole = computed(() => isManager(this.auth.role()));
  protected readonly isOfficerRole = computed(() => this.auth.role() === 'SECURITY_OFFICER');
  protected readonly isResponderView = computed(() => this.isManagerRole() || this.isOfficerRole());
  protected readonly backLink = computed(() => (this.isManagerRole() ? '/incidents' : this.isOfficerRole() ? '/assignments' : '/reports'));

  protected readonly stepIndex = computed(() => {
    const status = this.e()?.status;
    if (!status) return 0;
    if (status === 'REOPENED') return 1;
    return Math.max(0, STEPS.findIndex((s) => s.status === status));
  });
  protected readonly historyDesc = computed(() => [...(this.e()?.history ?? [])].reverse());
  protected readonly assignmentsDesc = computed(() => [...(this.e()?.assignments ?? [])].reverse());
  protected readonly hasActiveAssignment = computed(() => (this.e()?.assignments ?? []).some((a) => a.isActive));
  protected readonly ackSeconds = computed(() => {
    const e = this.e();
    return e?.acknowledgedAt ? (new Date(e.acknowledgedAt).getTime() - new Date(e.createdAt).getTime()) / 1000 : null;
  });

  protected readonly myAssignment = computed<Assignment | null>(() => {
    const me = this.auth.user();
    if (!me || me.role !== 'SECURITY_OFFICER') return null;
    return (
      (this.e()?.assignments ?? []).find(
        (a) => a.isActive && ['PENDING', 'ACCEPTED', 'EN_ROUTE', 'ON_SCENE'].includes(a.status) && (a.officer?.id === me.id || (!a.officer && !!me.teamId && a.team?.id === me.teamId)),
      ) ?? null
    );
  });

  protected readonly canResolve = computed(() => {
    const e = this.e();
    if (!e || !['ACKNOWLEDGED', 'ASSIGNED', 'IN_PROGRESS'].includes(e.status)) return false;
    if (this.isManagerRole()) return true;
    const mine = this.myAssignment();
    return !!mine && mine.status !== 'PENDING';
  });

  protected readonly classificationChanged = computed(() => {
    const e = this.e();
    return !!e && (this.priorityDraft !== e.priority || this.categoryDraft !== e.category?.id);
  });

  private watching: string | null = null;

  constructor() {
    effect(() => {
      const id = this.id();
      untracked(() => {
        this.unwatch();
        this.e.set(null);
        this.loading.set(true);
        this.watching = id;
        this.realtime.watchIncident(id);
        void this.load();
      });
    });

    this.realtime.emergency$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(({ data }) => {
      if (data.id === this.id()) void this.load(false);
    });
    this.realtime.reconnected$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => void this.load(false));

    void this.api.campusConfig().then((c) => this.config.set(c)).catch(() => undefined);
    if (isManager(this.auth.role())) {
      void Promise.all([this.api.responders(), this.api.teams(), this.api.categories()])
        .then(([r, t, c]) => {
          this.responders.set(r);
          this.teams.set(t.filter((x) => x.isActive));
          this.categories.set(c);
        })
        .catch(() => undefined);
    }
  }

  ngOnDestroy(): void {
    this.unwatch();
  }

  private unwatch(): void {
    if (this.watching) this.realtime.unwatchIncident(this.watching);
    this.watching = null;
  }

  protected async confirmDelete(): Promise<void> {
    const e = this.e();
    if (!e || this.busy()) return;
    const ok = await this.alerts.confirm({
      title: 'Delete this report?',
      text: `Report ${e.reference} and its attachments will be removed for good. This cannot be undone.`,
      confirmText: 'Delete report',
      tone: 'danger',
    });
    if (ok) await this.remove();
  }

  protected async rejectAssignment(): Promise<void> {
    const reason = await this.alerts.prompt({
      title: 'Reject this assignment?',
      text: 'Tell the desk why you cannot take it, so they can send someone else.',
      placeholder: 'e.g. Already responding to another incident',
      minLength: 5,
      maxLength: 500,
      confirmText: 'Reject assignment',
      tone: 'danger',
    });
    if (reason) {
      this.text = reason;
      await this.reject();
    }
  }

  protected async remove(): Promise<void> {
    const e = this.e();
    if (!e || this.busy()) return;
    this.busy.set(true);
    this.pending.set('Report deleted');
    try {
      await this.api.deleteMyEmergency(e.id);
      this.toast.success('Report deleted');
      this.dialog.set(null);
      await this.router.navigate(['/reports']);
    } catch (err) {
      this.toast.error('Could not delete the report', errorMessage(err));
    } finally {
      this.pending.set('');
      this.busy.set(false);
    }
  }

  protected async load(showSpinner = true): Promise<void> {
    if (showSpinner) this.loading.set(true);
    this.loadError.set(null);
    try {
      const e = await this.api.emergency(this.id());
      this.e.set(e);
      this.priorityDraft = e.priority;
      this.categoryDraft = e.category?.id ?? '';
    } catch (err) {
      if (!this.e()) this.loadError.set(errorMessage(err, 'This incident could not be loaded.'));
    } finally {
      this.loading.set(false);
    }
  }

  protected closeDialog(): void {
    this.dialog.set(null);
    this.text = '';
  }

  private async run(success: string, action: () => Promise<unknown>): Promise<boolean> {
    if (this.busy()) return false;
    this.busy.set(true);
    this.pending.set(success);
    try {
      await action();
      this.toast.success(success);
      await this.load(false);
      return true;
    } catch (err) {
      this.toast.error('Action failed', errorMessage(err));
      return false;
    } finally {
      this.pending.set('');
      this.busy.set(false);
    }
  }

  protected changeStatus(status: EmergencyStatus, message: string): Promise<boolean> {
    return this.run(message, () => this.api.changeStatus(this.id(), status));
  }

  protected async assign(): Promise<void> {
    const [kind, id] = this.assignTarget.split(':');
    const ok = await this.run('Assignment sent', () =>
      this.api.assign(this.id(), kind === 'team' ? { teamId: id } : { officerId: id }, this.assignNote.trim() || undefined),
    );
    if (ok) {
      this.assignTarget = '';
      this.assignNote = '';
    }
  }

  protected classify(): Promise<boolean> {
    const e = this.e()!;
    return this.run('Classification updated', () =>
      this.api.updateClassification(this.id(), {
        priority: this.priorityDraft !== e.priority ? this.priorityDraft : undefined,
        categoryId: this.categoryDraft !== e.category?.id ? this.categoryDraft : undefined,
      }),
    );
  }

  protected accept(a: Assignment): Promise<boolean> {
    return this.run('Assignment accepted', () => this.api.respondToAssignment(a.id, true));
  }

  protected async reject(): Promise<void> {
    const a = this.myAssignment();
    if (!a) return;
    if (await this.run('Assignment rejected', () => this.api.respondToAssignment(a.id, false, this.text.trim()))) this.closeDialog();
  }

  protected respond(a: Assignment, status: 'EN_ROUTE' | 'ON_SCENE'): Promise<boolean> {
    return this.run(status === 'EN_ROUTE' ? 'Status: en route' : 'Status: on scene', () => this.api.updateResponseStatus(a.id, status));
  }

  protected async resolve(): Promise<void> {
    if (await this.run('Incident resolved', () => this.api.submitResolution(this.id(), this.text.trim()))) this.closeDialog();
  }

  protected async reopen(): Promise<void> {
    if (await this.run('Incident reopened', () => this.api.reopen(this.id(), this.text.trim()))) this.closeDialog();
  }
}
