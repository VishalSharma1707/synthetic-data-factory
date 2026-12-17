import {
  afterNextRender,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { Schema } from '../sources/sources.api';
import { Icon } from '../ui/icon';
import type { ModelScene } from './scene';

const TURNS: Record<string, [angle: number, tilt: number]> = {
  ArrowLeft: [-0.12, 0],
  ArrowRight: [0.12, 0],
  ArrowUp: [0, 0.08],
  ArrowDown: [0, -0.08],
};

/** A source's tables and links in 3D. The links are always there as text too. */
@Component({
  selector: 'app-model-view',
  imports: [Icon],
  templateUrl: './model-view.html',
  styleUrl: './model-view.css',
  host: { '[class.bare]': 'bare()' },
})
export class ModelView {
  readonly schema = input.required<Schema>();
  /** Without a frame, and with the text list only for screen readers. For a dark panel. */
  readonly bare = input(false);

  private readonly stage = viewChild.required<ElementRef<HTMLElement>>('stage');
  private scene?: ModelScene;
  private gone = false;

  protected readonly state = signal<'loading' | 'ready' | 'failed'>('loading');
  protected readonly hovered = signal<number | null>(null);
  protected readonly selected = signal<number | null>(null);
  protected readonly label = computed(() => {
    const { tables, relationships } = this.schema();
    const count = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
    return (
      `3D view of ${count(tables.length, 'table')} and ${count(relationships.length, 'link')}. ` +
      'Arrow keys turn it, plus and minus zoom, Escape shows everything. ' +
      'The links are also listed as text.'
    );
  });
  /** A model with many tables gets a taller picture. */
  protected readonly height = computed(() => {
    const tables = this.schema().tables.length;
    return tables > 9 ? 620 : tables > 4 ? 520 : this.bare() ? 360 : 420;
  });

  constructor() {
    afterNextRender(() => void this.start());
    effect(() => {
      const schema = this.schema();
      if (this.state() === 'ready') this.scene?.show(schema);
    });
    inject(DestroyRef).onDestroy(() => {
      this.gone = true;
      this.scene?.dispose();
    });
  }

  protected pick(table: number | null): void {
    this.selected.set(table);
    this.scene?.select(table);
  }

  protected point(table: number | null): void {
    this.hovered.set(table);
    this.scene?.highlight(table);
  }

  protected zoom(factor: number): void {
    this.scene?.zoomBy(factor);
  }

  protected press(event: KeyboardEvent): void {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const turn = TURNS[event.key];
    if (turn) this.scene?.turnBy(...turn);
    else if (event.key === '+' || event.key === '=') this.zoom(0.85);
    else if (event.key === '-') this.zoom(1.18);
    else if (event.key === 'Escape') this.pick(null);
    else return;
    event.preventDefault();
  }

  private async start(): Promise<void> {
    if (!hasWebGl()) return this.state.set('failed');
    try {
      const [{ ModelScene }] = await Promise.all([
        import('./scene'),
        // The labels are drawn once, so the typeface must be there first.
        document.fonts.load("700 20px 'Public Sans Variable'"),
      ]);
      if (this.gone) return;
      this.scene = new ModelScene(this.stage().nativeElement, {
        hover: (table) => this.hovered.set(table),
        select: (table) => this.pick(table),
        lost: () => this.fail(),
      });
      this.state.set('ready');
    } catch (error) {
      console.error(error);
      this.fail();
    }
  }

  private fail(): void {
    this.scene?.dispose();
    this.scene = undefined;
    this.state.set('failed');
  }
}

function hasWebGl(): boolean {
  const context = document.createElement('canvas').getContext('webgl2');
  context?.getExtension('WEBGL_lose_context')?.loseContext();
  return !!context;
}
