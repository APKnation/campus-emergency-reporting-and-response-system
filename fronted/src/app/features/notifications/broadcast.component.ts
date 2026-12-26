import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { AlertService } from '../../core/alert.service';
import { ApiService } from '../../core/api.service';
import { errorMessage } from '../../core/graphql.service';
import { CampusLocation, SEVERITIES, SEVERITY_LABEL, Severity } from '../../core/models';
import { ToastService } from '../../core/toast.service';
import { IconComponent } from '../../shared/icon.component';
import { FieldErrorComponent } from '../../shared/field-error.component';
import { PageHeaderComponent } from '../../shared/ui.components';
import { FormFeedbackDirective } from '../../shared/form-feedback.directive';

@Component({
  selector: 'app-broadcast',
  imports: [ReactiveFormsModule, FormFeedbackDirective, IconComponent, PageHeaderComponent, FieldErrorComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header title="Broadcast announcement" subtitle="Send a message to every signed-in user instantly. Use for evacuations, closures and safety alerts." />
    <form class="card card-pad grid grid-cols-1 content-start gap-4 lg:grid-cols-2 lg:gap-x-8" [formGroup]="form" (ngSubmit)="send()" novalidate>
      <div>
        <label class="label" for="title">Title</label>
        <input id="title" class="input" formControlName="title" maxlength="120" />
        <app-field-error [control]="form.controls.title" />
      </div>
      <div class="flex flex-col lg:col-start-2 lg:row-span-3 lg:row-start-1">
        <label class="label" for="body">Message</label>
        <textarea id="body" class="input !min-h-32 lg:flex-1" formControlName="body" maxlength="1000"></textarea>
        <app-field-error [control]="form.controls.body" />
      </div>
      <div>
        <label class="label" for="location">Location</label>
        <select id="location" class="input" formControlName="location">
          <option value="">Whole campus</option>
          @for (l of locations(); track l.id) { <option [value]="l.name">{{ l.name }}</option> }
        </select>
      </div>
      <fieldset>
        <legend class="label">Severity</legend>
        <div class="flex flex-wrap gap-2">
          @for (s of severities; track s) {
            <label class="cursor-pointer"><input type="radio" class="peer sr-only" formControlName="severity" [value]="s" /><span class="btn-secondary peer-checked:border-brand-700 peer-checked:bg-brand-50 peer-checked:text-brand-800 peer-focus-visible:outline-2 peer-focus-visible:outline-brand-600">{{ labels[s] }}</span></label>
          }
        </div>
      </fieldset>
      <div class="flex justify-end border-t border-line pt-4 lg:col-span-2">
        <button type="submit" class="btn-primary" [disabled]="sending()" [class.is-loading]="sending()"><app-icon name="megaphone" class="size-4" /> {{ sending() ? 'Sending…' : 'Send to everyone' }}</button>
      </div>
    </form>
  `,
})
export class BroadcastComponent {
  private readonly api = inject(ApiService);
  private readonly toast = inject(ToastService);
  private readonly alerts = inject(AlertService);
  protected readonly severities = SEVERITIES;
  protected readonly labels = SEVERITY_LABEL;
  protected readonly sending = signal(false);
  protected readonly form = inject(FormBuilder).nonNullable.group({
    title: ['', [Validators.required, Validators.minLength(3), Validators.maxLength(120)]],
    body: ['', [Validators.required, Validators.minLength(5), Validators.maxLength(1000)]],
    severity: ['MEDIUM' as Severity],
    location: [''],
  });
  protected readonly locations = signal<CampusLocation[]>([]);

  constructor() {
    // The list is optional: without it the announcement still goes to the whole campus.
    this.api.locations().then((l) => this.locations.set(l)).catch(() => undefined);
  }

  protected async send(): Promise<void> {
    if (this.form.invalid) return this.form.markAllAsTouched();
    const ok = await this.alerts.confirm({
      title: 'Send to everyone?',
      text: 'This alert goes to every signed-in user on campus right away and cannot be recalled.',
      confirmText: 'Send alert',
    });
    if (!ok) return;
    this.sending.set(true);
    try {
      await this.api.broadcast(this.form.getRawValue());
      await this.alerts.success('Alert sent', 'Everyone who is signed in has been notified.');
      this.form.reset({ title: '', body: '', severity: 'MEDIUM', location: '' });
    } catch (err) {
      this.toast.error('Could not send', errorMessage(err));
    } finally {
      this.sending.set(false);
    }
  }
}
