import {
  afterNextRender,
  Component,
  DestroyRef,
  ElementRef,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { Icon, IconName } from '../ui/icon';
import { loadStudio } from './load';
import { Loop } from './loop';
import { Subject } from './stages';

const ICONS: Record<Subject, IconName> = {
  register: 'sources',
  generate: 'generate',
  assemble: 'generate',
  utility: 'reports',
  privacy: 'approvals',
  publish: 'catalogue',
};

/** A decorative 3D object. Until it is drawn, or without WebGL, the icon of its stage. */
@Component({
  selector: 'app-stage-object',
  imports: [Icon],
  template: `
    @if (!drawn()) {
      <app-icon [name]="icons[subject()]" [size]="30" />
    }
    <canvas #canvas [class.drawn]="drawn()"></canvas>
  `,
  styles: `
    :host {
      position: relative;
      display: block;
      flex: none;
      color: var(--accent, var(--blue));
    }
    app-icon {
      position: absolute;
      inset: 0;
      align-items: center;
      justify-content: center;
    }
    canvas {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      opacity: 0;
      transition: opacity 0.3s;
    }
    canvas.drawn {
      opacity: 1;
    }
  `,
  host: { 'aria-hidden': 'true' },
})
export class StageObject {
  readonly subject = input.required<Subject>();
  /** For at most one object on a page. */
  readonly animated = input(false);

  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly closing: (() => void)[] = [];
  private gone = false;
  protected readonly icons = ICONS;
  protected readonly drawn = signal(false);

  constructor() {
    afterNextRender(() => void this.start());
    inject(DestroyRef).onDestroy(() => {
      this.gone = true;
      this.closing.forEach((close) => close());
    });
  }

  private async start(): Promise<void> {
    const studio = await loadStudio();
    if (!studio || this.gone) return;
    const canvas = this.canvas().nativeElement;
    let time = 0;
    const draw = (at?: number) => {
      const { clientWidth, clientHeight } = this.host;
      if (!clientWidth || !clientHeight) return;
      studio.picture(this.subject(), canvas, clientWidth, clientHeight, at);
      this.drawn.set(true);
    };
    if (this.animated()) {
      const loop = new Loop(this.host, (step, still) => draw(still ? undefined : (time += step)));
      this.closing.push(() => loop.dispose());
    }
    const size = new ResizeObserver(() => draw(time || undefined));
    size.observe(this.host);
    const stop = studio.onLoss(() => this.drawn.set(false));
    this.closing.push(stop, () => size.disconnect());
  }
}
