import { Directive } from '@angular/core';

/** Makes a click anywhere in a table row follow the link in it. The link itself stays the way in for keyboards. */
@Directive({ selector: 'tr[appRowLink]', host: { class: 'opens', '(click)': 'follow($event)' } })
export class RowLink {
  protected follow(event: MouseEvent): void {
    const target = event.target as HTMLElement;
    // Leave real controls alone, and let people select text.
    if (target.closest('a, button, input, select') || getSelection()?.toString()) return;
    const { ctrlKey, metaKey, shiftKey } = event;
    const click = new MouseEvent('click', {
      bubbles: true,
      cancelable: true,
      ctrlKey,
      metaKey,
      shiftKey,
    });
    (event.currentTarget as HTMLElement).querySelector('a')?.dispatchEvent(click);
  }
}
