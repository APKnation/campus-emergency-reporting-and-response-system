import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IconComponent } from '../../shared/icon.component';
import { PageHeaderComponent } from '../../shared/ui.components';

interface Tip {
  icon: string;
  title: string;
  points: string[];
}

/** Short, practical guidance for students and staff. */
@Component({
  selector: 'app-safety',
  imports: [RouterLink, IconComponent, PageHeaderComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header title="Safety tips" subtitle="What to do before and while you wait for help to arrive." />

    <div class="mb-6 flex flex-wrap items-center gap-3 rounded-xl border border-brand-200 bg-brand-50 p-4 text-sm">
      <app-icon name="info" class="size-5 shrink-0 text-brand-700" />
      <p class="min-w-0 flex-1 basis-56">In immediate danger, press <strong>SOS</strong> on the Home page or call the emergency numbers below.</p>
      <a routerLink="/contacts" class="btn-primary btn-sm">Emergency contacts</a>
    </div>

    <div class="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
      @for (t of tips; track t.title) {
        <section class="card card-pad">
          <h2 class="flex items-center gap-3 text-lg">
            <span class="flex size-10 items-center justify-center rounded-full bg-brand-50 text-brand-700"><app-icon [name]="t.icon" class="size-5" /></span>
            {{ t.title }}
          </h2>
          <ul class="mt-4 list-disc space-y-2 pl-5 text-[15px] text-slate-700">
            @for (p of t.points; track p) { <li>{{ p }}</li> }
          </ul>
        </section>
      }
    </div>
  `,
})
export class SafetyComponent {
  protected readonly tips: Tip[] = [
    {
      icon: 'fire',
      title: 'Fire',
      points: [
        'Raise the alarm, then leave the building by the nearest safe exit.',
        'Do not use lifts. Stay low if there is smoke.',
        'Close doors behind you and gather at the assembly point.',
        'Report it in the app so responders know the exact location.',
      ],
    },
    {
      icon: 'medical',
      title: 'Medical emergency',
      points: [
        'Stay calm and keep the person comfortable. Do not move them if they may be injured.',
        'Send the report with the exact place and what happened.',
        'Tell responders about allergies, medicines or conditions if you know them.',
        'The University Hospital and the dispensaries are shown on the campus map.',
      ],
    },
    {
      icon: 'shield',
      title: 'Security and harassment',
      points: [
        'Move to a lit, busy place and call for help early.',
        'Do not confront a suspicious person. Note what they look like and where they went.',
        'You can hide your name from responders when you report.',
        'Walk in groups at night and share your trip with a friend.',
      ],
    },
    {
      icon: 'droplet',
      title: 'Water, toilets and electricity',
      points: [
        'Report burst pipes, no water, dirty water, leaking toilets or power cuts under Hostel and facility problem.',
        'Do not drink water that is dirty or smells. Use boiled or bottled water until it is checked.',
        'Stay away from exposed wires and wet sockets.',
        'Add a photo and your block and room so the team can find the fault quickly.',
      ],
    },
    {
      icon: 'bed',
      title: 'Your room',
      points: [
        'Report broken beds, doors, windows or a missing mattress as soon as you notice them.',
        'Lock your door and keep valuables out of sight.',
        'Keep corridors and exits clear of bags and boxes.',
      ],
    },
    {
      icon: 'pin',
      title: 'Using this app',
      points: [
        'Press SOS for danger right now. It sends your GPS position at once.',
        'When reporting, pick the hostel or building so responders go to the right place.',
        'Without internet, your report is saved on your phone and sent when you reconnect.',
        'Follow every update under My reports.',
      ],
    },
  ];
}
