import { DestroyRef, inject } from '@angular/core';

/** Calls reload every two seconds while work is in progress, and stops when the page is left. */
export function pollWhile(active: () => boolean, reload: () => void): void {
  const timer = setInterval(() => active() && reload(), 2000);
  inject(DestroyRef).onDestroy(() => clearInterval(timer));
}
