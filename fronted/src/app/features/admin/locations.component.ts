import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { AlertService } from '../../core/alert.service';
import { ApiService } from '../../core/api.service';
import { errorMessage } from '../../core/graphql.service';
import { CampusConfig, CampusLocation, LOCATION_TYPES, LOCATION_TYPE_LABEL, LocationType } from '../../core/models';
import { ToastService } from '../../core/toast.service';
import { CampusMapComponent } from '../../shared/campus-map.component';
import { FieldErrorComponent } from '../../shared/field-error.component';
import { IconComponent } from '../../shared/icon.component';
import { EmptyStateComponent, ModalComponent, PageHeaderComponent } from '../../shared/ui.components';
import { FormFeedbackDirective } from '../../shared/form-feedback.directive';

@Component({
  selector: 'app-locations-admin',
  imports: [ReactiveFormsModule, FormFeedbackDirective, IconComponent, PageHeaderComponent, EmptyStateComponent, ModalComponent, FieldErrorComponent, CampusMapComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header title="Campus locations" subtitle="Named places reporters can choose, such as buildings and gates.">
      <button type="button" class="btn-primary" (click)="open()"><app-icon name="plus" class="size-4" /> Add location</button>
    </app-page-header>
    <section class="card">
      @if (loading()) { <div class="space-y-2 p-4"><div class="skeleton h-12"></div><div class="skeleton h-12"></div></div> }
      @else if (error()) { <app-empty-state icon="alert" title="Could not load locations" [message]="error()!" /> }
      @else if (!items().length) { <app-empty-state icon="pin" title="No locations yet" /> }
      @else {
        <ul class="divide-y divide-line">
          @for (l of items(); track l.id) {
            <li class="flex items-center gap-3 px-4 py-3" [class.opacity-60]="!l.isActive">
              <span class="flex size-10 items-center justify-center rounded-lg bg-brand-50 text-brand-700"><app-icon name="pin" class="size-5" /></span>
              <div class="min-w-0 flex-1"><p class="font-medium">{{ l.name }}</p><p class="text-sm text-slate-500">{{ types[l.type] }} · {{ l.latitude.toFixed(4) }}, {{ l.longitude.toFixed(4) }}</p></div>
              <button type="button" class="btn-ghost btn-sm" (click)="qr.set(l)" [attr.aria-label]="'QR code for ' + l.name"><app-icon name="pin" class="size-4" /> QR</button>
              <button type="button" class="btn-ghost btn-sm" (click)="open(l)" [attr.aria-label]="'Edit ' + l.name"><app-icon name="edit" class="size-4" /></button> <button type="button" class="btn-ghost btn-sm btn-ghost-danger" (click)="askDelete(l)" [attr.aria-label]="'Delete ' + l.name"><app-icon name="trash" class="size-4" /></button>
            </li>
          }
        </ul>
      }
    </section>
    <app-modal [open]="!!qr()" [title]="'QR code: ' + (qr()?.name ?? '')" (closed)="qr.set(null)">
      @if (qr(); as l) {
        <div class="text-center">
          <img [src]="qrImage(l)" width="280" height="280" class="mx-auto rounded-md border border-line" [alt]="'QR code that opens the report form at ' + l.name" />
          <p class="mt-3 text-sm text-muted">Print and stick this at {{ l.name }}. Scanning it opens the report form with this place already selected.</p>
          <p class="mt-1 text-xs break-all text-muted">{{ qrLink(l) }}</p>
          <div class="mt-4 flex justify-center gap-2"><button type="button" class="btn-secondary" (click)="qr.set(null)">Close</button><button type="button" class="btn-primary" (click)="printQr(l)">Print</button></div>
        </div>
      }
    </app-modal>
    <app-modal [open]="dialog()" [title]="editing() ? 'Edit location' : 'Add location'" [wide]="true" (closed)="dialog.set(false)">
      <form [formGroup]="form" (ngSubmit)="save()" class="space-y-3.5" novalidate>
        <div class="grid gap-3 sm:grid-cols-2">
          <div><label class="label" for="ln">Name</label><input id="ln" class="input" formControlName="name" /><app-field-error [control]="form.controls.name" /></div>
          <div><label class="label" for="lt">Type</label><select id="lt" class="input" formControlName="type">@for (t of typeKeys; track t) { <option [value]="t">{{ types[t] }}</option> }</select></div>
        </div>
        <div><label class="label" for="ld">Description</label><input id="ld" class="input" formControlName="description" /><app-field-error [control]="form.controls.description" /></div>
        <div>
          <p class="label">Position <span class="font-normal text-slate-500">· click the map to set</span></p>
          <div class="h-56 overflow-hidden rounded-md border border-line">
            @if (dialog()) { <app-campus-map [config]="config()" [pickable]="true" [selected]="selected()" [fitMarkers]="false" ariaLabel="Map: click to set the location" (picked)="pick($event)" /> }
          </div>
          <app-field-error [control]="form.controls.latitude" [messages]="{ required: 'Choose a position on the map' }" />
        </div>
        <label class="flex items-center gap-2 text-sm"><input type="checkbox" class="size-4 accent-brand-700" formControlName="isActive" /> Available to reporters</label>
        <div class="flex justify-end gap-2 pt-2"><button type="button" class="btn-secondary" (click)="dialog.set(false)">Cancel</button><button type="submit" class="btn-primary" [disabled]="saving()" [class.is-loading]="saving()">{{ saving() ? 'Saving…' : 'Save' }}</button></div>
      </form>
    </app-modal>
  `,
})
export class LocationsAdminComponent {
  private readonly api = inject(ApiService);
  private readonly toast = inject(ToastService);
  private readonly alerts = inject(AlertService);
  protected readonly types = LOCATION_TYPE_LABEL;
  protected readonly typeKeys = LOCATION_TYPES;
  protected readonly items = signal<CampusLocation[]>([]);
  protected readonly config = signal<CampusConfig | null>(null);
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly dialog = signal(false);
  protected readonly qr = signal<CampusLocation | null>(null);

  protected qrLink(l: CampusLocation): string {
    return `${location.origin}/report/new?loc=${l.id}`;
  }

  protected qrImage(l: CampusLocation): string {
    return `https://api.qrserver.com/v1/create-qr-code/?size=300x300&margin=8&data=${encodeURIComponent(this.qrLink(l))}`;
  }

  protected printQr(l: CampusLocation): void {
    const w = window.open('', '_blank', 'width=480,height=640');
    if (!w) return;
    const esc = (t: string) => t.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
    w.document.write(`<title>QR ${esc(l.name)}</title><body style="font-family:Poppins,Arial,sans-serif;text-align:center;padding:32px"><h1 style="margin:0 0 4px">Report an emergency</h1><p style="margin:0 0 16px">${esc(l.name)}</p><img src="${this.qrImage(l)}" width="320" height="320" onload="print()"><p style="font-size:13px">Scan with your phone camera</p></body>`);
    w.document.close();
  }
  protected readonly saving = signal(false);
  protected readonly editing = signal<CampusLocation | null>(null);
  protected readonly form = inject(FormBuilder).group({
    name: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(80)]],
    type: ['LECTURE_HALL' as LocationType, Validators.required],
    description: ['', [Validators.maxLength(300)]],
    latitude: [null as number | null, Validators.required],
    longitude: [null as number | null, Validators.required],
    isActive: [true],
  });
  private readonly pos = signal<{ lat: number; lng: number } | null>(null);
  protected readonly selected = computed(() => this.pos());

  constructor() {
    void this.api.campusConfig().then((c) => this.config.set(c)).catch(() => undefined);
    void this.load();
  }

  private async load(): Promise<void> {
    try {
      this.items.set(await this.api.adminLocations());
      this.error.set(null);
    } catch (e) {
      this.error.set(errorMessage(e, 'Locations could not be loaded.'));
    } finally {
      this.loading.set(false);
    }
  }

  protected open(l?: CampusLocation): void {
    this.editing.set(l ?? null);
    this.form.reset({ name: l?.name ?? '', type: l?.type ?? 'LECTURE_HALL', description: l?.description ?? '', latitude: l?.latitude ?? null, longitude: l?.longitude ?? null, isActive: l?.isActive ?? true });
    this.pos.set(l ? { lat: l.latitude, lng: l.longitude } : null);
    this.dialog.set(true);
  }

  protected pick(p: { lat: number; lng: number }): void {
    this.pos.set(p);
    this.form.patchValue({ latitude: p.lat, longitude: p.lng });
  }

  protected async save(): Promise<void> {
    if (this.form.invalid) return this.form.markAllAsTouched();
    this.saving.set(true);
    try {
      const v = this.form.getRawValue();
      await this.api.saveLocation({
        id: this.editing()?.id,
        name: (v.name ?? '').trim(),
        type: v.type!,
        description: v.description?.trim() || null,
        latitude: v.latitude!,
        longitude: v.longitude!,
        isActive: !!v.isActive,
      });
      this.toast.success('Location saved');
      this.dialog.set(false);
      await this.load();
    } catch (e) {
      this.toast.error('Could not save location', errorMessage(e));
    } finally {
      this.saving.set(false);
    }
  }

  protected async askDelete(l: CampusLocation): Promise<void> {
    const ok = await this.alerts.confirm({
      title: `Delete ${l.name}?`,
      text: 'Reporters can no longer choose this place, and its QR code stops working. This cannot be undone.',
      confirmText: 'Delete location',
      tone: 'danger',
    });
    if (!ok) return;
    try {
      await this.api.deleteLocation(l.id);
      this.toast.success('Location deleted');
      await this.load();
    } catch (e) {
      this.toast.error('Could not delete', errorMessage(e));
    }
  }
}
