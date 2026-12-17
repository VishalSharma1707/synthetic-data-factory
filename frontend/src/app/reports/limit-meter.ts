import { Component, computed, input } from '@angular/core';
import { score } from './reports.api';

/** One score on its scale, with the allowed side of the limit shaded. */
@Component({
  selector: 'app-limit-meter',
  template: `
    <div role="img" [attr.aria-label]="label()">
      <div class="name">
        <span [style.left.%]="middle()">limit {{ score(limit()) }}</span>
      </div>
      <div class="track">
        <span
          class="allowed"
          [style.left.%]="best() === 'high' ? at(limit()) : 0"
          [style.right.%]="best() === 'high' ? 0 : 100 - at(limit())"
        ></span>
        <i class="limit" [style.left.%]="at(limit())"></i>
        <i class="value" [style.left.%]="at(value())"></i>
      </div>
      <div class="scale">
        <span>{{ score(from()) }}</span>
        <span>{{ score(to()) }}</span>
      </div>
    </div>
  `,
  styles: `
    :host {
      display: block;
      margin: var(--s3) 0 var(--s5);
      color: var(--ink-2);
      font-size: var(--small);
      font-variant-numeric: tabular-nums;
    }
    .track {
      position: relative;
      height: 8px;
      border-radius: 4px;
      background: #e4e8f3;
    }
    .allowed {
      position: absolute;
      inset-block: 0;
      border-radius: 4px;
      background: #b3c4ff;
    }
    .limit {
      position: absolute;
      top: -5px;
      bottom: -5px;
      border-left: 2px solid var(--ink-2);
    }
    .value {
      position: absolute;
      top: 50%;
      width: 18px;
      height: 18px;
      border: 2px solid #fff;
      border-radius: 50%;
      background: var(--blue);
      box-shadow: var(--e2);
      transform: translate(-50%, -50%);
    }
    .scale {
      display: flex;
      justify-content: space-between;
      margin-top: 0.6rem;
    }
    .name {
      position: relative;
      height: 1.6rem;
    }
    .name span {
      position: absolute;
      transform: translateX(-50%);
    }
  `,
})
export class LimitMeter {
  readonly name = input.required<string>();
  readonly value = input.required<number>();
  readonly limit = input.required<number>();
  readonly from = input.required<number>();
  readonly to = input.required<number>();
  /** Which scores are the good ones. */
  readonly best = input.required<'high' | 'low'>();

  protected readonly score = score;
  protected readonly label = computed(() => {
    const side = this.best() === 'high' ? 'at least' : 'at most';
    return `${this.name()} ${score(this.value())} on its scale. The limit is ${side} ${score(this.limit())}.`;
  });

  /** Where the words go: near the limit, but never over the edge. */
  protected readonly middle = computed(() => Math.min(88, Math.max(12, this.at(this.limit()))));

  /** Scores beyond the scale sit at its end. */
  protected at(value: number): number {
    const share = (value - this.from()) / (this.to() - this.from());
    return Math.min(1, Math.max(0, share)) * 100;
  }
}
