import { ChangeDetectionStrategy, Component, OnDestroy, effect, inject, input, output, signal } from '@angular/core';
import { ApiService } from '../../core/api.service';
import { errorMessage } from '../../core/graphql.service';
import { Evidence } from '../../core/models';
import { ToastService } from '../../core/toast.service';
import { formatBytes } from '../../shared/format';
import { IconComponent } from '../../shared/icon.component';

/**
 * Evidence thumbnails. Files are protected by the API, so they are fetched
 * with the user's token and shown through temporary object URLs.
 */
@Component({
  selector: 'app-evidence-gallery',
  imports: [IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="card">
      <div class="flex items-center justify-between border-b border-line px-5 py-3.5">
        <h2 class="font-semibold">Evidence</h2>
        @if (canUpload()) {
          <label class="btn-secondary btn-sm cursor-pointer" [class.opacity-50]="uploading()" [class.is-loading]="uploading()">
            <app-icon name="paperclip" class="size-4" /> {{ uploading() ? 'Uploading…' : 'Add file' }}
            <input type="file" class="sr-only" [disabled]="uploading()" accept="image/*,video/mp4,video/webm,video/quicktime,application/pdf" (change)="onPick($event)" />
          </label>
        }
      </div>
      @if (items().length) {
        <ul class="grid grid-cols-2 gap-3 p-4 sm:grid-cols-3">
          @for (e of items(); track e.id) {
            <li class="overflow-hidden rounded-lg border border-line">
              @if (urls()[e.id]; as url) {
                @if (e.mimeType.startsWith('image/')) {
                  <a [href]="url" target="_blank" rel="noopener" class="block aspect-video bg-slate-100"><img [src]="url" [alt]="e.originalName" class="size-full object-cover" loading="lazy" /></a>
                } @else if (e.mimeType.startsWith('video/')) {
                  <video [src]="url" controls preload="metadata" class="aspect-video w-full bg-black"></video>
                } @else {
                  <a [href]="url" [download]="e.originalName" class="flex aspect-video items-center justify-center bg-slate-50 text-slate-500 hover:bg-slate-100"><app-icon name="file" class="size-8" /></a>
                }
              } @else {
                <div class="skeleton aspect-video"></div>
              }
              <p class="truncate px-2.5 pt-1.5 text-xs font-medium text-slate-700" [title]="e.originalName">{{ e.originalName }}</p>
              <p class="px-2.5 pb-1.5 text-[11px] text-slate-500">{{ bytes(e.size) }}</p>
            </li>
          }
        </ul>
      } @else {
        <p class="px-5 py-6 text-center text-sm text-slate-500">No photos or files attached.</p>
      }
    </div>
  `,
})
export class EvidenceGalleryComponent implements OnDestroy {
  private readonly api = inject(ApiService);
  private readonly toast = inject(ToastService);

  readonly emergencyId = input.required<string>();
  readonly items = input<Evidence[]>([]);
  readonly canUpload = input(false);
  readonly uploaded = output<void>();

  protected readonly urls = signal<Record<string, string>>({});
  protected readonly uploading = signal(false);
  protected readonly bytes = formatBytes;
  private readonly requested = new Set<string>();

  constructor() {
    effect(() => {
      for (const e of this.items()) {
        if (this.requested.has(e.id)) continue;
        this.requested.add(e.id);
        this.api
          .evidenceBlob(e.id)
          .then((blob) => this.urls.update((u) => ({ ...u, [e.id]: URL.createObjectURL(blob) })))
          .catch(() => this.requested.delete(e.id));
      }
    });
  }

  ngOnDestroy(): void {
    Object.values(this.urls()).forEach((u) => URL.revokeObjectURL(u));
  }

  protected async onPick(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    if (file.size > 25 * 1024 * 1024) {
      this.toast.error('File too large', 'Files can be at most 25 MB.');
      return;
    }
    this.uploading.set(true);
    try {
      await this.api.uploadEvidence(this.emergencyId(), file);
      this.toast.success('File attached', file.name);
      this.uploaded.emit();
    } catch (err) {
      const message = (err as { error?: { message?: string } })?.error?.message;
      this.toast.error('Upload failed', message ?? errorMessage(err, 'The file could not be uploaded.'));
    } finally {
      this.uploading.set(false);
    }
  }
}
