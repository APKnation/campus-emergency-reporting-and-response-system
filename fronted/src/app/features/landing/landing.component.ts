import { afterNextRender, ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IconComponent } from '../../shared/icon.component';

/** Public front page: explains what the system does and what a new person should do first. */
@Component({
  selector: 'app-landing',
  imports: [RouterLink, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './landing.component.css',
  templateUrl: './landing.component.html',
})
export class LandingComponent {
  protected readonly year = new Date().getFullYear();
  /** The toggle menu on phones and tablets. */
  protected readonly menuOpen = signal(false);

  protected readonly sections = [
    { id: 'start', label: 'How to start' },
    { id: 'report', label: 'What to report' },
    { id: 'features', label: 'Features' },
    { id: 'info', label: 'Good to know' },
  ];

  protected readonly steps = [
    { title: 'Create your account', text: 'Press "Create an account", fill in your details and choose a password. Next time, just sign in.' },
    { title: 'Press "Report"', text: 'Choose the type of problem and describe what you see in your own words.' },
    { title: 'Show where it is', text: 'Use your location, tap the map, or pick a campus place.' },
    { title: 'Send and follow', text: 'Send the report, then open "My reports" to see what is happening to it.' },
  ];

  protected readonly kinds = [
    { icon: 'alert', title: 'Emergencies', text: 'Something that puts people or property in danger right now.', examples: ['Fire or smoke', 'Someone injured or very sick', 'Theft, violence or a threat'] },
    { icon: 'wrench', title: 'Hostel and facility problems', text: 'Something broken or missing that needs repair.', examples: ['Water or electricity faults', 'Broken doors, windows or toilets', 'Damaged rooms and buildings'] },
  ];

  protected readonly statuses = [
    { name: 'Reported', icon: 'send', text: 'Your report reaches the response desk with its details and location. You can still edit it at this stage.' },
    { name: 'Acknowledged', icon: 'eye', text: 'The desk has seen your report and is reviewing what is needed. From here it can no longer be edited.' },
    { name: 'Assigned', icon: 'users', text: 'A security officer or response team is given the job, and you are notified that help is arranged.' },
    { name: 'In progress', icon: 'activity', text: 'Responders are working on it. Open your report to follow updates and answer any questions.' },
    { name: 'Resolved', icon: 'check', text: 'The problem has been dealt with. You get a notification, and the report stays under "My reports".' },
  ];

  protected readonly features = [
    { icon: 'activity', title: 'Follow progress', text: 'See each step of your report, from reported to resolved.' },
    { icon: 'map', title: 'Campus map', text: 'Point to the exact spot so help goes to the right place.' },
    { icon: 'file', title: 'Add photos and files', text: 'Attach up to 10 files to show what you saw.' },
    { icon: 'eye', title: 'Hide your name', text: 'You can choose to hide your name from responders.' },
    { icon: 'bell', title: 'Alerts and updates', text: 'Get notifications about your reports and campus announcements.' },
    { icon: 'shield', title: 'Safety tips', text: 'Read what to do before help arrives.' },
  ];

  protected readonly audiences = [
    { icon: 'users', title: 'Students, lecturers and staff', points: ['Report a problem from your phone or computer', 'Follow your reports and reply to questions', 'Find emergency numbers and safety tips'] },
    { icon: 'shield', title: 'Security officers', points: ['See the incidents assigned to you', 'Update progress from where you are', 'Send alerts to warn people on campus'] },
  ];

  protected readonly readiness = [
    { icon: 'phone', title: 'Add your phone number', text: 'Responders can call you to confirm where you are and what is happening.' },
    { icon: 'pin', title: 'Allow location access', text: 'SOS can then send your position at once, without you typing an address.' },
    { icon: 'history', title: 'Save the emergency numbers', text: 'Keep them in your phone. They are also open here without signing in.' },
    { icon: 'shield', title: 'Read the safety tips', text: 'Know the first steps for a fire, an injury or a threat before help arrives.' },
  ];

  protected readonly info = [
    { icon: 'user', title: 'Accounts', text: 'You need one to send and follow reports. Emergency contact numbers are open to everyone without signing in.' },
    { icon: 'history', title: 'Forgotten password', text: 'Open the sign-in page, press "Forgot password" and follow the instructions sent to your email.' },
    { icon: 'bell', title: 'Weak or lost internet', text: 'The text and location of your report are kept on your device and sent when the connection returns. Photos and files are not kept, so add them again if needed.' },
    { icon: 'eye', title: 'Your name', text: 'To hide your name from responders, tick "Hide my name from responders" before you send the report.' },
  ];

  constructor() {
    // A shared link such as /#features opens at that section.
    afterNextRender(() => document.getElementById(location.hash.slice(1))?.scrollIntoView());
  }

  /** Scrolls to a section. A plain anchor is taken over by the router, which jumps back to the top. */
  protected go(id: string, event: MouseEvent): void {
    if (event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    this.menuOpen.set(false);
    const smooth = !matchMedia('(prefers-reduced-motion: reduce)').matches;
    document.getElementById(id)?.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto' });
  }
}
