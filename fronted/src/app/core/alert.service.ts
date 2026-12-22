import { Injectable } from '@angular/core';

type Tone = 'default' | 'danger' | 'sos';

export interface ConfirmOptions {
  title: string;
  text?: string;
  confirmText?: string;
  cancelText?: string;
  /** danger: a permanent action. sos: the emergency colour, used for SOS only. */
  tone?: Tone;
}

export interface PromptOptions extends ConfirmOptions {
  placeholder?: string;
  minLength?: number;
  maxLength?: number;
}

type Swal = (options: Record<string, unknown>) => Promise<unknown>;

/**
 * One place for pop-up messages (SweetAlert). Looks and wording stay consistent,
 * and the pop-up is kept compact so it fits phones as well as desktops (see styles.css, .swal-*).
 */
@Injectable({ providedIn: 'root' })
export class AlertService {
  private swalPromise?: Promise<Swal>;

  private swal(): Promise<Swal> {
    // Loaded on first use, so it does not weigh down the first page.
    this.swalPromise ??= import('sweetalert').then((m) => ((m as unknown as { default?: Swal }).default ?? (m as unknown as Swal)));
    return this.swalPromise;
  }

  private buttons(o: ConfirmOptions, cancel = true) {
    const confirmClass = o.tone === 'sos' ? 'swal-btn-sos' : o.tone === 'danger' ? 'swal-btn-danger' : 'swal-btn-primary';
    return {
      ...(cancel ? { cancel: { text: o.cancelText ?? 'Cancel', value: null, visible: true, className: 'swal-btn-cancel' } } : {}),
      confirm: { text: o.confirmText ?? (cancel ? 'Yes, continue' : 'OK'), value: true, visible: true, className: confirmClass },
    };
  }

  /** Ask before something that is hard to undo. Resolves true only when the person agrees. */
  async confirm(o: ConfirmOptions): Promise<boolean> {
    const swal = await this.swal();
    const answer = await swal({
      title: o.title,
      text: o.text,
      icon: 'warning',
      className: o.tone === 'sos' ? 'swal-sos' : '',
      buttons: this.buttons(o),
      closeOnClickOutside: false,
    });
    return answer === true;
  }

  /** Ask for a short written reason. Resolves with the text, or null if cancelled. */
  async prompt(o: PromptOptions): Promise<string | null> {
    const swal = await this.swal();
    const field = document.createElement('textarea');
    field.className = 'swal-field';
    field.rows = 3;
    field.placeholder = o.placeholder ?? '';
    field.maxLength = o.maxLength ?? 500;
    const min = o.minLength ?? 1;
    let text = o.text;
    for (;;) {
      const answer = await swal({ title: o.title, text, content: field, buttons: this.buttons(o), closeOnClickOutside: false });
      if (answer !== true) return null;
      const value = field.value.trim();
      if (value.length >= min) return value;
      text = `Please write at least ${min} characters so it is clear.`;
    }
  }

  success(title: string, text?: string, button = 'OK', timer?: number): Promise<unknown> {
    return this.notice('success', title, text, button, timer);
  }

  info(title: string, text?: string, button = 'OK'): Promise<unknown> {
    return this.notice('info', title, text, button);
  }

  error(title: string, text?: string, button = 'Close'): Promise<unknown> {
    return this.notice('error', title, text, button);
  }

  private async notice(icon: string, title: string, text: string | undefined, button: string, timer?: number): Promise<unknown> {
    const swal = await this.swal();
    return swal({ title, text, icon, ...(timer ? { timer } : {}), buttons: this.buttons({ title, confirmText: button }, false) });
  }
}
