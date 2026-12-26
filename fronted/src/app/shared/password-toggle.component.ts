import { ChangeDetectionStrategy, Component, input, signal } from '@angular/core';
import { IconComponent } from './icon.component';

/** Eye button inside a password box. Put the input and this in a `relative` wrapper. */
@Component({
  selector: 'app-password-toggle',
  imports: [IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'absolute inset-y-0 right-0 flex' },
  template: `
    <button type="button" class="flex w-11 items-center justify-center text-slate-500 hover:text-slate-800" [attr.aria-label]="shown() ? 'Hide password' : 'Show password'" (click)="toggle()">
      <app-icon [name]="shown() ? 'eye-off' : 'eye'" class="size-[18px]" />
    </button>
  `,
})
export class PasswordToggleComponent {
  readonly field = input.required<HTMLInputElement>();
  protected readonly shown = signal(false);

  protected toggle(): void {
    this.shown.set(!this.shown());
    this.field().type = this.shown() ? 'text' : 'password';
  }
}
