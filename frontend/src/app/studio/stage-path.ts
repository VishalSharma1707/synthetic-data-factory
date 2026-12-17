import { DecimalPipe } from '@angular/common';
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
import { RouterLink } from '@angular/router';
import { Tilt } from '../ui/tilt';
import { loadStudio } from './load';
import { StageObject } from './stage-object';
import { Stage } from './stages';

export interface PathStep {
  stage: Stage;
  name: string;
  /** Null while it loads or when it could not be loaded. */
  count: number | null;
  words: string;
  link: string;
}

/** The five stages on one 3D path, with the real count at each. On a phone, a plain list. */
@Component({
  selector: 'app-stage-path',
  imports: [DecimalPipe, RouterLink, StageObject, Tilt],
  template: `
    <canvas #canvas aria-hidden="true" [class.drawn]="drawn()" [hidden]="none()"></canvas>
    <ol>
      @for (step of steps(); track step.stage) {
        <li [class]="'stage-' + step.stage">
          <a [routerLink]="step.link" appTilt>
            <app-stage-object [subject]="step.stage" />
            <span class="name">{{ $index + 1 }}. {{ step.name }}</span>
            <span class="count">
              @if (step.count !== null) {
                {{ step.count | number }}
              } @else {
                <span aria-hidden="true">–</span><span class="sr-only">not loaded</span>
              }
            </span>
            <span class="words">{{ step.words }}</span>
          </a>
        </li>
      }
    </ol>
  `,
  styles: `
    :host {
      display: block;
    }
    canvas[hidden] {
      display: none;
    }
    canvas {
      display: block;
      width: 100%;
      height: 80px;
      opacity: 0;
      transition: opacity 0.3s;
    }
    canvas.drawn {
      opacity: 1;
    }
    ol {
      display: grid;
      grid-template-columns: repeat(5, minmax(0, 1fr));
      margin: 0;
      padding: 0;
      list-style: none;
    }
    li {
      padding: 0 0.4rem;
    }
    a {
      display: grid;
      grid-template-columns: auto minmax(0, 1fr);
      align-items: center;
      column-gap: 0.6rem;
      height: 100%;
      padding: 0.45rem 0.8rem 0.55rem;
      border-radius: var(--r2);
      background: var(--raised-face);
      box-shadow: var(--raised);
      color: var(--ink);
      text-decoration: none;
    }
    .name {
      grid-column: 1 / -1;
      color: var(--accent);
      font-weight: 700;
    }
    .count {
      font-size: 1.75rem;
      font-weight: 700;
      letter-spacing: -0.03em;
      line-height: 1.1;
    }
    .words {
      color: var(--ink-2);
      font-size: 0.78rem;
      line-height: 1.25;
    }
    app-stage-object {
      display: none;
    }
    @media (max-width: 1023px) {
      .words {
        grid-column: 1 / -1;
      }
      a {
        align-content: start;
        padding-inline: 0.6rem;
      }
    }
    @media (max-width: 640px) {
      canvas {
        display: none;
      }
      ol {
        grid-template-columns: minmax(0, 1fr);
        gap: 0.6rem;
      }
      li {
        padding: 0;
      }
      a {
        grid-template-columns: 52px auto minmax(0, 1fr);
        padding: 0.4rem 0.9rem;
      }
      app-stage-object {
        display: block;
        grid-row: 1 / 3;
        width: 52px;
        height: 42px;
      }
      .name {
        grid-column: 2 / -1;
      }
      .words {
        grid-column: auto;
      }
    }
  `,
})
export class StagePath {
  readonly steps = input.required<PathStep[]>();

  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly closing: (() => void)[] = [];
  private gone = false;
  protected readonly drawn = signal(false);
  /** Without WebGL there is no path, and no room is kept for it. */
  protected readonly none = signal(false);

  constructor() {
    afterNextRender(() => void this.start());
    inject(DestroyRef).onDestroy(() => {
      this.gone = true;
      this.closing.forEach((close) => close());
    });
  }

  private async start(): Promise<void> {
    const studio = await loadStudio();
    if (this.gone) return;
    if (!studio) return this.none.set(true);
    const canvas = this.canvas().nativeElement;
    const size = new ResizeObserver(() => {
      const { clientWidth, clientHeight } = canvas;
      if (!clientWidth) return;
      studio.path(canvas, clientWidth, clientHeight);
      this.drawn.set(true);
    });
    size.observe(this.host);
    this.closing.push(
      () => size.disconnect(),
      studio.onLoss(() => this.drawn.set(false)),
    );
  }
}
