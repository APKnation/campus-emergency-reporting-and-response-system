import { ChangeDetectionStrategy, Component, DestroyRef, effect, ElementRef, inject, input, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ApiService } from '../../core/api.service';
import { errorMessage } from '../../core/graphql.service';
import { IncidentMessage, ROLE_LABEL } from '../../core/models';
import { RealtimeService } from '../../core/realtime.service';
import { ToastService } from '../../core/toast.service';
import { TimeAgoPipe } from '../../shared/format';
import { IconComponent } from '../../shared/icon.component';

/** Conversation between the reporter and responders, plus internal notes and the resolution report. */
@Component({
  selector: 'app-incident-chat',
  imports: [FormsModule, IconComponent, TimeAgoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="card">
      <div class="flex items-center justify-between border-b border-line px-5 py-3.5">
        <h2 class="font-semibold">Conversation</h2>
        <span class="text-xs text-slate-500">{{ messages().length }} {{ messages().length === 1 ? 'message' : 'messages' }}</span>
      </div>

      <div #scroller class="max-h-[28rem] space-y-3 overflow-y-auto p-5" role="log" aria-live="polite" aria-label="Incident conversation">
        @for (m of messages(); track m.id) {
          @if (m.type === 'RESOLUTION') {
            <div class="rounded-lg border border-emerald-200 bg-emerald-50 p-3.5">
              <p class="flex items-center gap-1.5 text-sm font-semibold text-emerald-900"><app-icon name="check-circle" class="size-4" /> Resolution report</p>
              <p class="mt-1.5 text-sm whitespace-pre-wrap text-emerald-950">{{ m.body }}</p>
              <p class="mt-2 text-xs text-emerald-800">{{ name(m) }} · {{ m.createdAt | timeAgo }}</p>
            </div>
          } @else {
            <div class="flex" [class.justify-end]="mine(m)">
              <div
                class="max-w-[85%] rounded-lg px-3.5 py-2.5 text-sm"
                [class]="m.type === 'ACTION' ? 'border border-amber-200 bg-amber-50 text-amber-950' : mine(m) ? 'bg-brand-700 text-white' : 'bg-slate-100 text-slate-800'"
              >
                @if (m.type === 'ACTION') {
                  <p class="mb-0.5 flex items-center gap-1 text-[11px] font-semibold tracking-wide text-amber-800 uppercase"><app-icon name="lock" class="size-3" /> Internal note</p>
                }
                <p class="whitespace-pre-wrap">{{ m.body }}</p>
                <p class="mt-1 text-[11px]" [class]="mine(m) && m.type !== 'ACTION' ? 'text-brand-200' : 'text-slate-500'">{{ name(m) }} · {{ m.createdAt | timeAgo }}</p>
              </div>
            </div>
          }
        } @empty {
          <p class="py-6 text-center text-sm text-slate-500">No messages yet. Updates from responders will appear here.</p>
        }
      </div>

      @if (canPost()) {
        <form class="border-t border-line p-4" (ngSubmit)="send()">
          @if (responder()) {
            <div class="mb-2 flex gap-1.5" role="radiogroup" aria-label="Message type">
              <button type="button" role="radio" [attr.aria-checked]="kind() === 'UPDATE'" class="rounded-full px-3 py-1 text-xs font-medium" [class]="kind() === 'UPDATE' ? 'bg-brand-700 text-white' : 'bg-slate-100 text-slate-600'" (click)="kind.set('UPDATE')">Update for reporter</button>
              <button type="button" role="radio" [attr.aria-checked]="kind() === 'ACTION'" class="rounded-full px-3 py-1 text-xs font-medium" [class]="kind() === 'ACTION' ? 'bg-amber-600 text-white' : 'bg-slate-100 text-slate-600'" (click)="kind.set('ACTION')">Internal note</button>
            </div>
          }
          <div class="flex items-end gap-2">
            <textarea
              class="input !min-h-11 flex-1 resize-none py-2.5"
              rows="1"
              name="body"
              maxlength="2000"
              [(ngModel)]="draft"
              [placeholder]="responder() ? (kind() === 'ACTION' ? 'Record an action taken (responders only)…' : 'Send an update…') : 'Write a message to the responders…'"
              aria-label="Message"
              (keydown.enter)="onEnter($event)"
            ></textarea>
            <button type="submit" class="btn-primary !px-3.5" [disabled]="sending() || !draft.trim()" [class.is-loading]="sending()" aria-label="Send message"><app-icon name="send" class="size-5" /></button>
          </div>
        </form>
      }
    </div>
  `,
})
export class IncidentChatComponent {
  private readonly api = inject(ApiService);
  private readonly realtime = inject(RealtimeService);
  private readonly toast = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);

  readonly emergencyId = input.required<string>();
  readonly initial = input<IncidentMessage[]>([]);
  readonly myId = input.required<string>();
  readonly canPost = input(true);
  readonly responder = input(false);

  protected readonly messages = signal<IncidentMessage[]>([]);
  protected readonly sending = signal(false);
  protected readonly kind = signal<'UPDATE' | 'ACTION'>('UPDATE');
  protected draft = '';
  private readonly scroller = viewChild<ElementRef<HTMLElement>>('scroller');

  constructor() {
    effect(() => {
      this.messages.set(this.initial());
      queueMicrotask(() => this.scrollDown());
    });
    this.realtime.message$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((e) => {
      if (e.emergencyId === this.emergencyId()) void this.refresh();
    });
  }

  protected mine(m: IncidentMessage): boolean {
    return m.author?.id === this.myId();
  }

  protected name(m: IncidentMessage): string {
    if (!m.author) return 'Anonymous reporter';
    return this.mine(m) ? 'You' : `${m.author.fullName} · ${ROLE_LABEL[m.author.role]}`;
  }

  protected onEnter(event: Event): void {
    const e = event as KeyboardEvent;
    if (!e.shiftKey) {
      e.preventDefault();
      void this.send();
    }
  }

  protected async send(): Promise<void> {
    const body = this.draft.trim();
    if (!body || this.sending()) return;
    this.sending.set(true);
    try {
      await this.api.postMessage(this.emergencyId(), body, this.responder() ? this.kind() : 'MESSAGE');
      this.draft = '';
      await this.refresh();
    } catch (err) {
      this.toast.error('Message not sent', errorMessage(err));
    } finally {
      this.sending.set(false);
    }
  }

  private async refresh(): Promise<void> {
    try {
      this.messages.set(await this.api.incidentMessages(this.emergencyId()));
      queueMicrotask(() => this.scrollDown());
    } catch {
      /* the next event or page load will retry */
    }
  }

  private scrollDown(): void {
    const el = this.scroller()?.nativeElement;
    if (el) el.scrollTop = el.scrollHeight;
  }
}
