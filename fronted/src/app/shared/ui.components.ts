import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  effect,
  inject,
  input,
  output,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { ToastService } from '../core/toast.service';
import { IconComponent } from './icon.component';

@Component({
  selector: 'app-page-header',
  imports: [],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <header class="mb-6 flex flex-wrap items-start justify-between gap-3">
      <div class="min-w-0">
        <h1 class="text-2xl font-bold tracking-tight text-brand-700 sm:text-3xl">{{ title() }}</h1>
        @if (subtitle()) {
          <p class="mt-1.5 max-w-2xl text-[15px] text-muted">{{ subtitle() }}</p>
        }
      </div>
      <div class="flex flex-wrap items-center gap-2"><ng-content /></div>
    </header>
  `,
})
export class PageHeaderComponent {
  readonly title = input.required<string>();
  readonly subtitle = input<string>();
}

@Component({
  selector: 'app-empty-state',
  imports: [IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="flex flex-col items-center px-6 py-12 text-center">
      <span class="mb-3 flex size-11 items-center justify-center rounded-full bg-slate-100 text-slate-500">
        <app-icon [name]="icon()" class="size-5" />
      </span>
      <p class="font-medium text-slate-800">{{ title() }}</p>
      @if (message()) {
        <p class="mt-1 max-w-sm text-sm text-slate-500">{{ message() }}</p>
      }
      <div class="mt-4"><ng-content /></div>
    </div>
  `,
})
export class EmptyStateComponent {
  readonly icon = input('info');
  readonly title = input.required<string>();
  readonly message = input<string>();
}

@Component({
  selector: 'app-skeleton-rows',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="space-y-3 p-5" role="status" aria-label="Loading">
      @for (_ of rows(); track $index) {
        <div class="skeleton h-12 w-full"></div>
      }
    </div>
  `,
})
export class SkeletonRowsComponent {
  readonly count = input(4);
  protected readonly rows = computed(() => Array.from({ length: this.count() }));
}

@Component({
  selector: 'app-pager',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (total() > limit()) {
      <nav class="flex items-center justify-between border-t border-line px-4 py-3 text-sm text-slate-600" aria-label="Pagination">
        <span>{{ offset() + 1 }}–{{ min(offset() + limit(), total()) }} of {{ total() }}</span>
        <span class="flex gap-2">
          <button type="button" class="btn-secondary btn-sm" [disabled]="offset() === 0" (click)="offsetChange.emit(max(0, offset() - limit()))">Previous</button>
          <button type="button" class="btn-secondary btn-sm" [disabled]="offset() + limit() >= total()" (click)="offsetChange.emit(offset() + limit())">Next</button>
        </span>
      </nav>
    }
  `,
})
export class PagerComponent {
  readonly total = input.required<number>();
  readonly limit = input.required<number>();
  readonly offset = input.required<number>();
  readonly offsetChange = output<number>();
  protected readonly min = Math.min;
  protected readonly max = Math.max;
}

/** Accessible modal dialog. Closes on Escape and backdrop click, and focuses itself when opened. */
@Component({
  selector: 'app-modal',
  imports: [IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (open()) {
      <div class="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4" (keydown.escape)="closed.emit()">
        <div class="absolute inset-0 animate-fade-in bg-slate-900/50" (click)="closed.emit()" aria-hidden="true"></div>
        <div
          #panel
          role="dialog"
          aria-modal="true"
          [attr.aria-label]="title()"
          tabindex="-1"
          class="relative flex max-h-[92vh] w-full animate-fade-up flex-col rounded-t-xl bg-white shadow-xl outline-none sm:rounded-xl"
          [class]="wide() ? 'sm:max-w-2xl' : 'sm:max-w-lg'"
        >
          <div class="flex items-center justify-between border-b border-line px-5 py-4">
            <h2 class="text-lg font-semibold text-slate-900">{{ title() }}</h2>
            <button type="button" class="btn-ghost btn-sm -mr-2 !px-2" aria-label="Close dialog" (click)="closed.emit()">
              <app-icon name="x" class="size-5" />
            </button>
          </div>
          <div class="overflow-y-auto p-5"><ng-content /></div>
        </div>
      </div>
    }
  `,
})
export class ModalComponent {
  readonly open = input.required<boolean>();
  readonly title = input.required<string>();
  readonly wide = input(false);
  readonly closed = output<void>();
  private readonly panel = viewChild<ElementRef<HTMLElement>>('panel');

  constructor() {
    effect(() => {
      const el = this.panel()?.nativeElement;
      if (el) queueMicrotask(() => el.focus());
    });
  }
}

@Component({
  selector: 'app-toasts',
  imports: [IconComponent, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="pointer-events-none fixed inset-x-0 top-0 z-[60] flex flex-col items-center gap-2 p-3 sm:items-end sm:p-4" aria-live="polite">
      @for (t of toast.toasts(); track t.id) {
        <div
          class="pointer-events-auto flex w-full max-w-sm animate-fade-up items-start gap-3 rounded-lg border bg-white p-3.5 shadow-lg"
          [class]="t.kind === 'alert' ? 'border-alert-200' : t.kind === 'error' ? 'border-alert-200' : 'border-line'"
          [attr.role]="t.kind === 'error' || t.kind === 'alert' ? 'alert' : 'status'"
        >
          <span
            class="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full"
            [class]="
              t.kind === 'success' ? 'bg-emerald-100 text-emerald-700' : t.kind === 'info' ? 'bg-brand-100 text-brand-700' : 'bg-alert-100 text-alert-600'
            "
          >
            <app-icon [name]="t.kind === 'success' ? 'check' : t.kind === 'info' ? 'bell' : 'alert'" class="size-4" />
          </span>
          <div class="min-w-0 flex-1">
            <p class="text-sm font-medium text-slate-900">{{ t.title }}</p>
            @if (t.message) {
              <p class="mt-0.5 text-sm break-words text-slate-600">{{ t.message }}</p>
            }
            @if (t.link) {
              <a [routerLink]="t.link" class="mt-1 inline-block text-sm font-medium text-brand-700 hover:underline" (click)="toast.dismiss(t.id)">View</a>
            }
          </div>
          <button type="button" class="-mr-1 rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700" aria-label="Dismiss" (click)="toast.dismiss(t.id)">
            <app-icon name="x" class="size-4" />
          </button>
        </div>
      }
    </div>
  `,
})
export class ToastsComponent {
  protected readonly toast = inject(ToastService);
}
