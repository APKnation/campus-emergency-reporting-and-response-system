import { AfterContentChecked, Directive, ElementRef, inject } from '@angular/core';

/** Copies each column heading onto its cells, so a table can stack as labelled cards on phones (see styles.css). */
@Directive({ selector: 'table.table' })
export class CardTableDirective implements AfterContentChecked {
  private readonly table = inject<ElementRef<HTMLTableElement>>(ElementRef).nativeElement;

  ngAfterContentChecked(): void {
    const headings = Array.from(this.table.querySelectorAll('thead th'), (th) => (th.querySelector('.sr-only') ? '' : (th.textContent?.trim() ?? '')));
    for (const row of Array.from(this.table.querySelectorAll('tbody tr'))) {
      Array.from(row.children).forEach((cell, i) => cell.setAttribute('data-label', headings[i] ?? ''));
    }
  }
}
