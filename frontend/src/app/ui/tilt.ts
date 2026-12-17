import { Directive, ElementRef, inject } from '@angular/core';

const MOST = 4;

/** Degrees to lean towards the pointer, for a pointer at x, y in a box of this size. */
export function leanOf(x: number, y: number, width: number, height: number) {
  const share = (at: number, size: number) => Math.min(1, Math.max(-1, (at / size) * 2 - 1));
  return { across: share(x, width) * MOST, down: -share(y, height) * MOST || 0 };
}

/** Lets a card lean a little towards the mouse. Not for touch, nor when motion is unwelcome. */
@Directive({
  selector: '[appTilt]',
  host: {
    class: 'tilt',
    '(pointermove)': 'lean($event)',
    '(pointerleave)': 'rest()',
  },
})
export class Tilt {
  private readonly style = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement.style;
  private readonly welcome = globalThis.matchMedia?.(
    '(hover: hover) and (prefers-reduced-motion: no-preference)',
  );

  protected lean(event: PointerEvent): void {
    if (event.pointerType !== 'mouse' || !this.welcome?.matches) return;
    const box = (event.currentTarget as HTMLElement).getBoundingClientRect();
    const { across, down } = leanOf(
      event.clientX - box.left,
      event.clientY - box.top,
      box.width,
      box.height,
    );
    this.style.transform = `perspective(800px) rotateX(${down}deg) rotateY(${across}deg) translateY(-3px)`;
  }

  protected rest(): void {
    this.style.transform = '';
  }
}
