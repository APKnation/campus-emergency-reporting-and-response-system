import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AlertService } from '../../core/alert.service';
import { ApiService } from '../../core/api.service';
import { OfflineQueueService } from '../../core/offline-queue.service';
import { errorMessage } from '../../core/graphql.service';
import { CampusConfig, CampusLocation, Category, SEVERITIES, SEVERITY_LABEL, Severity } from '../../core/models';
import { ToastService } from '../../core/toast.service';
import { CampusMapComponent, MapMarker } from '../../shared/campus-map.component';
import { accuracyText, bestPosition, formatDistance, nearestPlace, nearestPlaces } from '../../shared/geo';
import { FieldErrorComponent } from '../../shared/field-error.component';
import { formatBytes } from '../../shared/format';
import { categoryIcon, IconComponent } from '../../shared/icon.component';
import { PageHeaderComponent } from '../../shared/ui.components';

const MAX_FILES = 10;
const MAX_BYTES = 25 * 1024 * 1024;
const ACCEPTED = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'video/mp4', 'video/webm', 'video/quicktime', 'application/pdf'];

const SEVERITY_HELP: Record<Severity, string> = {
  LOW: 'No immediate risk',
  MEDIUM: 'Needs attention soon',
  HIGH: 'Risk to people or property',
  CRITICAL: 'Life-threatening, act now',
};

@Component({
  selector: 'app-report-form',
  imports: [ReactiveFormsModule, RouterLink, IconComponent, PageHeaderComponent, CampusMapComponent, FieldErrorComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="mx-auto max-w-3xl">
      <app-page-header [title]="editId ? 'Edit report' : facilityOnly ? 'Hostel and facility problem' : 'Report an emergency'" [subtitle]="editId ? 'Changes are possible until the emergency desk acknowledges your report.' : (facilityOnly ? 'Water, toilets, electricity, beds and cleanliness. The facilities team will follow up.' : 'Tell us what is happening and where. Responders are alerted the moment you send this.')" />

      <div class="mb-6 flex items-start gap-3 rounded-lg border border-alert-200 bg-alert-50 p-4 text-sm text-alert-700">
        <app-icon name="phone" class="mt-0.5 size-5 shrink-0" />
        <p>If someone is in immediate danger, call for help first. <a routerLink="/contacts" class="font-semibold underline underline-offset-2">See emergency contacts</a>.</p>
      </div>

      @if (loading()) {
        <div class="space-y-4"><div class="skeleton h-40"></div><div class="skeleton h-72"></div></div>
      } @else {
        <form [formGroup]="form" (ngSubmit)="submit()" novalidate class="space-y-5">
          <!-- 1. Category -->
          <section class="card card-pad" aria-labelledby="s1">
            <h2 id="s1" class="mb-1 flex items-center gap-2 font-semibold"><span class="flex size-6 items-center justify-center rounded-full bg-brand-100 text-xs text-brand-800">1</span> What is the problem?</h2>
            <label class="label mt-4" for="cat">Problem type</label>
            <select id="cat" class="input" [value]="categoryId() ?? ''" (change)="onCategory($any($event.target).value)" [attr.aria-invalid]="submitted() && !categoryId()">
              <option value="" disabled>Select the problem…</option>
              @if (emergencyCategories().length) {
                <optgroup label="Emergencies">@for (c of emergencyCategories(); track c.id) { <option [value]="c.id">{{ label(c.name) }}</option> }</optgroup>
              }
              @if (facilityCategories().length) {
                <optgroup label="Hostel and facility problems">@for (c of facilityCategories(); track c.id) { <option [value]="c.id">{{ label(c.name) }}</option> }</optgroup>
              }
            </select>
            @if (isOther()) {
              <div class="mt-4">
                <label class="label" for="ctitle">Write your problem</label>
                <input id="ctitle" class="input" formControlName="title" maxlength="150" placeholder="e.g. Broken window in the lab" [attr.aria-invalid]="submitted() && ownTitleMissing()" />
                <p class="hint">A few words are enough. Add more detail in the description below.</p>
                @if (submitted() && ownTitleMissing()) { <p class="field-error" role="alert">Write what the problem is</p> }
              </div>
            } @else if (selectedCategory(); as sc) {
              @if (sc.description) { <p class="hint mt-1.5">{{ sc.description }}</p> }
            }
            @if (submitted() && !categoryId()) {
              <p class="field-error" role="alert">Choose a category</p>
            }
          </section>

          <!-- 2. Severity -->
          <section class="card card-pad" aria-labelledby="s2">
            <h2 id="s2" class="mb-1 flex items-center gap-2 font-semibold"><span class="flex size-6 items-center justify-center rounded-full bg-brand-100 text-xs text-brand-800">2</span> How serious is it?</h2>
            <div class="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4" role="radiogroup" aria-label="Severity">
              @for (s of severities; track s) {
                <button
                  type="button"
                  role="radio"
                  [attr.aria-checked]="severity() === s"
                  class="rounded-lg border p-3 text-left transition-colors"
                  [class]="severity() === s ? (s === 'CRITICAL' ? 'border-critical-500 bg-critical-50 ring-2 ring-critical-500/20' : 'border-brand-700 bg-brand-50 ring-2 ring-brand-700/20') : 'border-slate-200 hover:bg-slate-50'"
                  (click)="severity.set(s)"
                >
                  <span class="block text-sm font-semibold" [class.text-critical-700]="s === 'CRITICAL' && severity() === s">{{ severityLabel[s] }}</span>
                  <span class="mt-0.5 block text-xs text-slate-500">{{ severityHelp[s] }}</span>
                </button>
              }
            </div>
          </section>

          <!-- 3. Location -->
          <section class="card card-pad" aria-labelledby="s3">
            <h2 id="s3" class="mb-1 flex items-center gap-2 font-semibold"><span class="flex size-6 items-center justify-center rounded-full bg-brand-100 text-xs text-brand-800">3</span> Where is it happening?</h2>
            <div class="mt-4 flex flex-wrap gap-2">
              <button type="button" class="btn-secondary" [disabled]="locating()" [class.is-loading]="locating()" (click)="useMyLocation()">
                <app-icon name="locate" class="size-[18px]" /> {{ locating() ? 'Finding you…' : 'Use my current location' }}
              </button>
              @if (picked()) {
                <button type="button" class="btn-ghost" (click)="picked.set(null)">Clear pin</button>
              }
            </div>
            @if (geoError()) {
              <p class="mt-2 text-sm text-brand-800" role="status">{{ geoError() }}</p>
            }

            <div class="mt-4 h-80 sm:h-96">
              <app-campus-map [config]="config()" [pickable]="true" [selected]="picked()" [fitMarkers]="false" ariaLabel="Map: tap to mark the emergency location" [markers]="placeMarkers()" (markerClick)="onPlaceMarker($event)" (picked)="onPicked($event)" (addressFound)="onAddress($event)" />
            </div>
            <p class="hint">Search for a place or address, tap a college or block on the map, drop a pin, or drag it to adjust.</p>
            @if (nearHint()) {
              <p class="mt-1.5 text-sm font-medium text-brand-800" role="status">{{ nearHint() }}</p>
            }
            @if (nearbyChoices().length > 1) {
              <div class="mt-2 flex flex-wrap items-center gap-2 text-sm">
                <span class="text-slate-600">Not sure? Which one are you at?</span>
                @for (c of nearbyChoices(); track c.id) {
                  <button type="button" class="chip" [class.on]="form.controls.locationId.value === c.id" (click)="chooseNearby(c.id)">{{ c.name }}</button>
                }
              </div>
            }

            <div class="mt-4 grid gap-4 sm:grid-cols-2">
              <div>
                <label class="label" for="locationId">Nearest campus place</label>
                <select id="locationId" class="input" formControlName="locationId" (change)="onLocationChange()">
                  <option value="">Not listed / not sure</option>
                  @for (l of locations(); track l.id) {
                    <option [value]="l.id">{{ l.name }}</option>
                  }
                </select>
              </div>
              <div>
                <label class="label" for="locationDescription">Describe the spot</label>
                <input id="locationDescription" class="input" formControlName="locationDescription" maxlength="300" placeholder="e.g. 2nd floor corridor, near lift" />
              </div>
            </div>
            @if (submitted() && !hasLocation()) {
              <p class="field-error" role="alert">Mark the location with a pin, choose a campus place, or describe it.</p>
            }
          </section>

          <!-- 4. Details -->
          <section class="card card-pad" aria-labelledby="s4">
            <h2 id="s4" class="mb-1 flex items-center gap-2 font-semibold"><span class="flex size-6 items-center justify-center rounded-full bg-brand-100 text-xs text-brand-800">4</span> Add details</h2>
            <div class="mt-4 space-y-4">
              <div>
                <label class="label" for="description">What do you see?</label>
                <textarea id="description" class="input" formControlName="description" maxlength="4000" placeholder="Describe what happened, who is affected and any hazards (at least 10 characters)."></textarea>
                <app-field-error [control]="form.controls.description" [messages]="{ minlength: 'Please add a little more detail (at least 10 characters)' }" />
              </div>
              @if (!isOther()) {
              <div>
                <label class="label" for="title">Short summary <span class="font-normal text-slate-400">(optional)</span></label>
                <input id="title" class="input" formControlName="title" maxlength="150" placeholder="We'll write one for you if you skip this" />
                <app-field-error [control]="form.controls.title" />
              </div>
              }

              <div>
                <span class="label">Photos, videos or documents <span class="font-normal text-slate-400">(optional)</span></span>
                <label
                  class="flex cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border-2 border-dashed border-slate-300 px-4 py-6 text-center text-sm text-slate-600 transition-colors hover:border-brand-500 hover:bg-brand-50/40 focus-within:border-brand-600"
                  [class.border-brand-600]="dragging()"
                  (dragover)="$event.preventDefault(); dragging.set(true)"
                  (dragleave)="dragging.set(false)"
                  (drop)="onDrop($event)"
                >
                  <app-icon name="paperclip" class="size-6 text-slate-400" />
                  <span><span class="font-medium text-brand-700">Choose files</span> or drop them here</span>
                  <span class="text-xs text-slate-500">Up to {{ maxFiles }} files, 25 MB each. JPG, PNG, WebP, GIF, MP4, WebM, MOV, PDF.</span>
                  <input type="file" class="sr-only" multiple [accept]="accepted" (change)="onFiles($event)" />
                </label>
                <div class="mt-2 flex flex-wrap gap-2">
                  <label class="btn-secondary btn-sm cursor-pointer">
                    <app-icon name="image" class="size-4" /> Take a photo
                    <input type="file" class="sr-only" accept="image/*" capture="environment" (change)="onFiles($event)" />
                  </label>
                  <label class="btn-secondary btn-sm cursor-pointer">
                    <app-icon name="video" class="size-4" /> Record a video
                    <input type="file" class="sr-only" accept="video/*" capture="environment" (change)="onFiles($event)" />
                  </label>
                </div>
                @if (fileError()) {
                  <p class="field-error" role="alert">{{ fileError() }}</p>
                }
                @if (files().length) {
                  <ul class="mt-3 divide-y divide-line rounded-lg border border-line">
                    @for (f of files(); track f) {
                      <li class="flex items-center gap-3 px-3 py-2 text-sm">
                        <app-icon [name]="f.type.startsWith('image/') ? 'image' : f.type.startsWith('video/') ? 'video' : 'file'" class="size-5 text-slate-500" />
                        <span class="min-w-0 flex-1 truncate">{{ f.name }}</span>
                        <span class="text-xs text-slate-500">{{ bytes(f.size) }}</span>
                        <button type="button" class="rounded p-1 text-red-600 hover:bg-red-50 hover:text-red-700" [attr.aria-label]="'Remove ' + f.name" (click)="removeFile(f)"><app-icon name="x" class="size-4" /></button>
                      </li>
                    }
                  </ul>
                }
              </div>

              <label class="flex cursor-pointer items-start gap-3 rounded-lg bg-slate-50 p-3.5">
                <input type="checkbox" class="mt-0.5 size-4 accent-brand-700" formControlName="isAnonymous" />
                <span class="text-sm">
                  <span class="font-medium text-slate-800">Hide my name from responders</span>
                  <span class="mt-0.5 block text-slate-500">Officers on scene will not see who reported. The emergency desk can still see it so they can follow up if needed.</span>
                </span>
              </label>
            </div>
          </section>

          @if (error()) {
            <div class="flex gap-2 rounded-md border border-alert-200 bg-alert-50 p-3 text-sm text-alert-700" role="alert"><app-icon name="alert" class="mt-0.5 size-4" /> {{ error() }}</div>
          }

          <div class="sticky bottom-3 z-10 flex items-center justify-end gap-3 rounded-lg border border-line bg-white/95 p-3 backdrop-blur">
            <a [routerLink]="editId ? '/incidents/' + editId : '/home'" class="btn-ghost max-sm:!px-3">Cancel</a>
            <button type="submit" class="btn-primary btn-lg min-w-0 flex-1 max-sm:!px-4 sm:min-w-48 sm:flex-none" [disabled]="sending()" [class.is-loading]="sending()">
              <app-icon name="send" class="size-5" /> {{ sending() ? progress() : editId ? 'Save changes' : 'Send report' }}
            </button>
          </div>
        </form>
      }
    </div>
  `,
})
export class ReportFormComponent {
  private readonly fb = inject(FormBuilder).nonNullable;
  private readonly api = inject(ApiService);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);
  private readonly alerts = inject(AlertService);
  private readonly queue = inject(OfflineQueueService);
  private readonly route = inject(ActivatedRoute);
  protected readonly editId = this.route.snapshot.paramMap.get('id');

  protected readonly severities = SEVERITIES;
  protected readonly severityLabel = SEVERITY_LABEL;
  protected readonly severityHelp = SEVERITY_HELP;
  protected readonly maxFiles = MAX_FILES;
  protected readonly accepted = ACCEPTED.join(',');
  protected readonly bytes = formatBytes;
  protected readonly icon = categoryIcon;

  protected readonly loading = signal(true);
  protected readonly categories = signal<Category[]>([]);
  protected readonly locations = signal<CampusLocation[]>([]);
  protected readonly nearHint = signal('');
  /** Places that could be right when the GPS reading is rough. */
  protected readonly nearbyChoices = signal<{ id: string; name: string }[]>([]);
  private autoPlace = false;
  protected readonly placeMarkers = computed<MapMarker[]>(() =>
    this.locations().map((l) => ({ id: `loc:${l.id}`, lat: l.latitude, lng: l.longitude, label: l.name, color: l.type === 'COLLEGE' ? '#213f59' : '#6690b8' })),
  );
  protected readonly config = signal<CampusConfig | null>(null);

  protected readonly categoryId = signal<string | null>(null);
  protected readonly severity = signal<Severity>('HIGH');
  protected readonly picked = signal<{ lat: number; lng: number } | null>(null);
  protected readonly files = signal<File[]>([]);

  protected readonly submitted = signal(false);
  protected readonly sending = signal(false);
  protected readonly progress = signal('Sending…');
  protected readonly error = signal<string | null>(null);
  protected readonly locating = signal(false);
  protected readonly geoError = signal<string | null>(null);
  protected readonly fileError = signal<string | null>(null);
  protected readonly dragging = signal(false);

  protected readonly form = this.fb.group({
    description: ['', [Validators.required, Validators.minLength(10), Validators.maxLength(4000)]],
    title: ['', [Validators.minLength(3), Validators.maxLength(150)]],
    locationId: [''],
    locationDescription: [''],
    isAnonymous: [false],
  });

  private readonly locationText = signal('');
  protected readonly hasLocation = computed(() => !!this.picked() || !!this.form.controls.locationId.value || !!this.locationText().trim());

  constructor() {
    this.form.controls.locationDescription.valueChanges.subscribe((v) => this.locationText.set(v));
    void this.load();
  }

  private async load(): Promise<void> {
    try {
      const [categories, locations, config] = await Promise.all([this.api.categories(), this.api.locations(), this.api.campusConfig()]);
      this.categories.set(categories);
      this.locations.set(locations);
      this.config.set(config);
      const qrLocation = this.route.snapshot.queryParamMap.get('loc');
      if (!this.editId && qrLocation) {
        const place = locations.find((l) => l.id === qrLocation);
        if (place) {
          this.form.patchValue({ locationId: place.id });
          this.picked.set({ lat: place.latitude, lng: place.longitude });
          this.nearHint.set(`Location set from the QR code: ${place.name}`);
        }
      }
      if (this.editId) {
        const r = await this.api.emergency(this.editId);
        if (r.status !== 'REPORTED') {
          this.toast.error('Report locked', 'The desk is already handling this report, so it can no longer be edited.');
          await this.router.navigate(['/incidents', r.id]);
          return;
        }
        this.categoryId.set(r.category?.id ?? null);
        this.severity.set(r.severity);
        this.form.patchValue({
          description: r.description,
          title: r.title,
          locationId: r.location?.id ?? '',
          locationDescription: r.locationDescription ?? '',
          isAnonymous: r.isAnonymous,
        });
        this.locationText.set(r.locationDescription ?? '');
        if (r.latitude !== null && r.longitude !== null) this.picked.set({ lat: r.latitude, lng: r.longitude });
      }
    } catch (err) {
      this.toast.error('Could not load the form', errorMessage(err));
    } finally {
      this.loading.set(false);
    }
  }

  protected readonly facilityOnly = this.route.snapshot.queryParamMap.get('kind') === 'FACILITY';
  private static readonly isOtherName = (n: string) => /^other/i.test(n);
  /** "Other" options always come last in their group. */
  private static otherLast<T extends { name: string }>(list: T[]): T[] {
    const rank = (c: T) => (ReportFormComponent.isOtherName(c.name) ? 1 : 0);
    return [...list].sort((a, b) => rank(a) - rank(b));
  }
  protected readonly emergencyCategories = computed(() => ReportFormComponent.otherLast(this.facilityOnly ? [] : this.categories().filter((c) => c.kind !== 'FACILITY')));
  protected readonly facilityCategories = computed(() => ReportFormComponent.otherLast(this.categories().filter((c) => c.kind === 'FACILITY')));
  protected label(name: string): string {
    return ReportFormComponent.isOtherName(name) ? 'Other: my problem is not listed' : name;
  }
  /** The person chose "Other", so they must name the problem themselves. */
  protected readonly isOther = computed(() => ReportFormComponent.isOtherName(this.selectedCategory()?.name ?? ''));
  protected ownTitleMissing(): boolean {
    return this.isOther() && this.form.controls.title.value.trim().length < 3;
  }
  protected readonly selectedCategory = computed(() => this.categories().find((c) => c.id === this.categoryId()) ?? null);

  protected onCategory(id: string): void {
    const c = this.categories().find((x) => x.id === id);
    if (c) this.chooseCategory(c);
  }

  protected chooseCategory(c: Category): void {
    this.categoryId.set(c.id);
    this.severity.set(c.defaultSeverity);
  }

  /** Fill the description from the pin's street address, without overwriting what the user typed. */
  protected onAddress(address: string): void {
    const ctrl = this.form.controls.locationDescription;
    if (!ctrl.value.trim()) ctrl.setValue(address.slice(0, 300));
  }

  /** A pin was dropped or searched: fill in the nearest campus block or college when it is close. */
  protected onPicked(point: { lat: number; lng: number }): void {
    this.picked.set(point);
    const ctrl = this.form.controls.locationId;
    const near = nearestPlace(this.locations(), point);
    if (near && near.meters <= 250) {
      if (!ctrl.value || this.autoPlace) {
        ctrl.setValue(near.place.id);
        this.autoPlace = true;
      }
      this.nearHint.set(`You are near ${near.place.name}, about ${formatDistance(near.meters)} away.`);
    } else {
      if (this.autoPlace) ctrl.setValue('');
      this.autoPlace = false;
      this.nearHint.set(near ? `Nearest campus place: ${near.place.name}, ${formatDistance(near.meters)} away.` : '');
    }
  }

  protected chooseNearby(id: string): void {
    this.form.controls.locationId.setValue(id);
    this.autoPlace = false;
    this.onLocationChange();
  }

  /** Tapping a college or block marker chooses it as the place. */
  protected onPlaceMarker(id: string): void {
    if (!id.startsWith('loc:')) return;
    this.form.controls.locationId.setValue(id.slice(4));
    this.autoPlace = false;
    this.nearHint.set('');
    this.onLocationChange();
  }

  protected onLocationChange(): void {
    this.autoPlace = false;
    const loc = this.locations().find((l) => l.id === this.form.controls.locationId.value);
    if (loc) this.picked.set({ lat: loc.latitude, lng: loc.longitude });
  }

  protected useMyLocation(): void {
    this.geoError.set(null);
    if (!('geolocation' in navigator)) {
      this.geoError.set('Your browser cannot share its location. Tap the map instead.');
      return;
    }
    this.locating.set(true);
    this.nearbyChoices.set([]);
    bestPosition(15000, 20, (fix) => this.onPicked(fix))
      .then((fix) => {
        this.onPicked(fix);
        const choices = nearestPlaces(this.locations(), fix, 4).filter((n) => n.meters <= fix.accuracy + 60);
        if (fix.accuracy > 40 && choices.length > 1) {
          this.nearbyChoices.set(choices.map((c) => ({ id: c.place.id, name: c.place.name })));
        }
        this.nearHint.set(`${this.nearHint()} GPS accuracy ${accuracyText(fix.accuracy)}.`.trim());
      })
      .catch((err: GeolocationPositionError | Error) => {
        this.geoError.set(
          'code' in err && err.code === 1
            ? 'Location access was blocked. Tap the map or choose a campus place instead.'
            : 'We could not find your location. Move near a window or outdoors, or tap the map instead.',
        );
      })
      .finally(() => this.locating.set(false));
  }

  protected onFiles(event: Event): void {
    const input = event.target as HTMLInputElement;
    this.addFiles(Array.from(input.files ?? []));
    input.value = '';
  }

  protected onDrop(event: DragEvent): void {
    event.preventDefault();
    this.dragging.set(false);
    this.addFiles(Array.from(event.dataTransfer?.files ?? []));
  }

  protected removeFile(file: File): void {
    this.files.update((list) => list.filter((f) => f !== file));
    this.fileError.set(null);
  }

  private addFiles(incoming: File[]): void {
    const problems: string[] = [];
    const next = [...this.files()];
    for (const f of incoming) {
      if (!ACCEPTED.includes(f.type)) problems.push(`${f.name}: unsupported file type`);
      else if (f.size > MAX_BYTES) problems.push(`${f.name}: larger than 25 MB`);
      else if (next.length >= MAX_FILES) problems.push(`Only ${MAX_FILES} files can be attached`);
      else next.push(f);
    }
    this.files.set(next);
    this.fileError.set(problems.length ? [...new Set(problems)].join('. ') : null);
  }

  protected async submit(): Promise<void> {
    this.submitted.set(true);
    this.form.markAllAsTouched();
    if (this.sending()) return;
    const problems = [
      !this.categoryId() && 'Problem type',
      this.ownTitleMissing() && 'Your problem',
      !this.hasLocation() && 'Location',
      this.form.controls.description.invalid && 'What do you see?',
      !this.isOther() && this.form.controls.title.invalid && 'Short summary',
    ].filter(Boolean);
    if (problems.length || this.form.invalid) {
      this.toast.error('Please check these fields', problems.join(', '));
      // Wait for the messages to render, then bring the first one into view.
      setTimeout(() => document.querySelector('app-report-form .field-error')?.scrollIntoView({ behavior: 'smooth', block: 'center' }));
      return;
    }

    const v = this.form.getRawValue();
    const category = this.categories().find((c) => c.id === this.categoryId())!;
    const location = this.locations().find((l) => l.id === v.locationId);
    const point = this.picked();

    this.sending.set(true);
    this.error.set(null);
    this.progress.set('Sending…');
    try {
      if (this.editId) {
        await this.api.updateMyEmergency({
          id: this.editId,
          categoryId: category.id,
          title: v.title.trim() || category.name,
          description: v.description.trim(),
          severity: this.severity(),
          latitude: point?.lat ?? null,
          longitude: point?.lng ?? null,
          locationId: v.locationId || null,
          locationDescription: v.locationDescription.trim() || null,
          isAnonymous: v.isAnonymous,
        });
        this.toast.success('Report updated');
        await this.router.navigate(['/incidents', this.editId]);
        return;
      }
      const report = await this.queue.submit({
        categoryId: category.id,
        title: v.title.trim() || `${category.name}${location ? ` at ${location.name}` : ''}`,
        description: v.description.trim(),
        severity: this.severity(),
        latitude: point?.lat ?? null,
        longitude: point?.lng ?? null,
        locationId: v.locationId || null,
        locationDescription: v.locationDescription.trim() || null,
        isAnonymous: v.isAnonymous,
      });

      if (!report) {
        await this.router.navigate(['/home']);
        void this.alerts.info('Saved on your phone', 'You are offline. The report will be sent by itself when the connection returns. If someone is in danger, call the emergency contacts.');
        return;
      }

      // The report is already saved. A failed upload must never lose it.
      const failed: string[] = [];
      const files = this.files();
      for (const [i, file] of files.entries()) {
        this.progress.set(`Uploading ${i + 1} of ${files.length}…`);
        try {
          await this.api.uploadEvidence(report.id, file);
        } catch {
          failed.push(file.name);
        }
      }
      await this.router.navigate(['/incidents', report.id]);
      const note = failed.length ? ` ${failed.length} file(s) were not attached (${failed.join(', ')}). You can add them again from the report page.` : '';
      void this.alerts.success('Report sent', `Responders have been alerted. Your reference number is ${report.reference}. You can follow progress on this page.${note}`);
    } catch (err) {
      this.error.set(errorMessage(err, 'We could not send your report. Please check your connection and try again.'));
    } finally {
      this.sending.set(false);
    }
  }
}
