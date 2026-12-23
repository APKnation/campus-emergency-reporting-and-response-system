import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, inject, signal, viewChild } from '@angular/core';
import { Router } from '@angular/router';
import jsQR from 'jsqr';
import { AuthService } from '../../core/auth.service';
import { IconComponent } from '../../shared/icon.component';
import { PageHeaderComponent } from '../../shared/ui.components';
import { parseQr } from './qr-link';

/** Longest side, in pixels, of the picture handed to the decoder. Keeps slow phones responsive. */
const MAX_SIDE = 800;

@Component({
  selector: 'app-scan',
  imports: [IconComponent, PageHeaderComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header title="Scan QR code" subtitle="Point your camera at a campus QR code." />
    <section class="card card-pad mx-auto max-w-md space-y-4">
      <div class="relative aspect-square overflow-hidden rounded-xl bg-slate-900">
        <video #video class="size-full object-cover" playsinline muted aria-label="Camera preview"></video>
        @if (scanning()) {
          <div class="pointer-events-none absolute inset-[18%] rounded-xl border-2 border-white/90" aria-hidden="true"></div>
        }
      </div>

      @if (message()) {
        <p class="rounded-md border border-alert-200 bg-alert-50 p-3 text-sm text-alert-700" role="alert">{{ message() }}</p>
      }

      <div class="grid gap-3 sm:grid-cols-2">
        @if (!scanning()) {
          <button type="button" class="btn-primary" (click)="start()"><app-icon name="qr" class="size-5" /> Open camera</button>
        }
        <label class="btn-secondary">
          Scan from a photo
          <input type="file" accept="image/*" class="sr-only" (change)="fromPhoto($event)" />
        </label>
      </div>
    </section>
  `,
})
export class ScanComponent {
  private readonly router = inject(Router);
  private readonly auth = inject(AuthService);
  private readonly video = viewChild.required<ElementRef<HTMLVideoElement>>('video');
  private readonly canvas = document.createElement('canvas');

  protected readonly scanning = signal(false);
  protected readonly message = signal('');

  private stream: MediaStream | null = null;
  private timer?: ReturnType<typeof setTimeout>;
  private starting = false;
  private destroyed = false;

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.destroyed = true;
      this.stop();
    });
  }

  protected async start(): Promise<void> {
    if (this.starting || this.stream) return;
    this.message.set('');
    if (!navigator.mediaDevices?.getUserMedia) {
      this.message.set('The camera is not available here. Use "Scan from a photo" instead.');
      return;
    }
    this.starting = true;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
      // The user may have left the page while the permission prompt was open.
      if (this.destroyed) return stream.getTracks().forEach((t) => t.stop());
      this.stream = stream;
      const video = this.video().nativeElement;
      video.srcObject = stream;
      await video.play();
      this.scanning.set(true);
      this.tick();
    } catch {
      this.stop();
      this.message.set('Could not open the camera. Allow camera access, or use "Scan from a photo".');
    } finally {
      this.starting = false;
    }
  }

  private tick(): void {
    const video = this.video().nativeElement;
    const text = video.videoWidth ? this.decode(video, video.videoWidth, video.videoHeight) : null;
    if (text && this.open(text)) return;
    this.timer = setTimeout(() => this.tick(), 200);
  }

  protected async fromPhoto(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    try {
      const image = await createImageBitmap(file);
      const text = this.decode(image, image.width, image.height);
      image.close();
      if (!text) this.message.set('No QR code found in that photo. Try a closer, sharper one.');
      else this.open(text);
    } catch {
      this.message.set('That file could not be read as a picture.');
    }
  }

  private decode(source: CanvasImageSource, width: number, height: number): string | null {
    const scale = Math.min(1, MAX_SIDE / Math.max(width, height));
    this.canvas.width = Math.round(width * scale);
    this.canvas.height = Math.round(height * scale);
    const ctx = this.canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(source, 0, 0, this.canvas.width, this.canvas.height);
    const pixels = ctx.getImageData(0, 0, this.canvas.width, this.canvas.height);
    return jsQR(pixels.data, pixels.width, pixels.height)?.data || null;
  }

  /** Opens the page a code points to. Returns false when the code is not one of ours. */
  private open(text: string): boolean {
    const target = parseQr(text);
    if (!target) {
      this.message.set('This is not a Campus Emergency QR code.');
      return false;
    }
    this.stop();
    if (target.kind === 'contacts') void this.router.navigate(['/contacts']);
    // Administrators do not file reports, so they are shown the campus map.
    else if (this.auth.hasRole('ADMIN')) void this.router.navigate(['/map']);
    else void this.router.navigate(['/report/new'], { queryParams: { loc: target.id } });
    return true;
  }

  private stop(): void {
    clearTimeout(this.timer);
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    this.scanning.set(false);
  }
}
