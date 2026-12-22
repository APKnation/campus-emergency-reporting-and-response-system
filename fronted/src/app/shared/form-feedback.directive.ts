import { Directive, ElementRef, inject } from '@angular/core';
import { FormGroupDirective } from '@angular/forms';
import { ToastService } from '../core/toast.service';

/** Names for invalid controls that have no visible input of their own. */
const HIDDEN: Record<string, string> = { latitude: 'Map position', longitude: 'Map position' };

/** On submit of an invalid form, says which fields are wrong and moves to the first one. */
@Directive({
  selector: 'form[formGroup]',
  host: { '(submit)': 'report()' },
})
export class FormFeedbackDirective {
  private readonly group = inject(FormGroupDirective);
  private readonly host = inject<ElementRef<HTMLFormElement>>(ElementRef);
  private readonly toast = inject(ToastService);

  protected report(): void {
    const form = this.group.form;
    if (!form.invalid) return;
    form.markAllAsTouched();

    const root = this.host.nativeElement;
    const names = new Set<string>();
    let first: HTMLElement | null = null;
    for (const [name, control] of Object.entries(form.controls)) {
      if (!control.invalid) continue;
      const field = root.querySelector<HTMLElement>(`[formcontrolname="${name}"]`);
      const label = field?.id ? root.querySelector(`label[for="${field.id}"]`) : null;
      // The first text node is the label itself, without notes such as "(optional)".
      names.add(label?.firstChild?.textContent?.trim() || HIDDEN[name] || name);
      first ??= field;
    }
    first?.focus();
    this.toast.error('Please check these fields', [...names].join(', '));
  }
}
