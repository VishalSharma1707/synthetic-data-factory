import { Component, computed, input } from '@angular/core';

export interface ShareBar {
  label: string;
  /** Null when the share is hidden to protect a small group. */
  real: number | null;
  synthetic: number;
}

const SCALE_ENDS = [0.01, 0.02, 0.05, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.8, 1];

const percent = (share: number | null) =>
  share === null ? 'hidden' : `${+(share * 100).toFixed(1)}%`;

/** Says which bar is which, by position as well as colour. */
@Component({
  selector: 'app-share-legend',
  template: `
    <span><i class="real"></i>{{ realName() }} (upper bar)</span>
    <span><i class="synthetic"></i>Synthetic rows (lower bar)</span>
  `,
  styles: `
    :host {
      display: flex;
      flex-wrap: wrap;
      gap: 0.25rem 1.5rem;
      margin-bottom: 1rem;
      font-size: 0.9rem;
    }
    i {
      display: inline-block;
      width: 12px;
      height: 12px;
      margin-right: 0.4rem;
      border-radius: 3px;
    }
    .real {
      background: var(--real);
    }
    .synthetic {
      background: var(--synthetic);
    }
  `,
})
export class ShareLegend {
  readonly realName = input.required<string>();
}

/** Two bars per value: the share of real rows above the share of synthetic rows. */
@Component({
  selector: 'app-share-chart',
  template: `
    <p class="muted">{{ summary() }}</p>
    <div role="img" [attr.aria-label]="name() + '. ' + summary()">
      @for (bar of bars(); track $index) {
        <div class="row">
          <span class="label">{{ bar.label }}</span>
          <span class="bars">
            @if (bar.real === null) {
              <small>hidden</small>
            } @else {
              <i class="real" [style.width.%]="(bar.real / end()) * 100"></i>
            }
            <i class="synthetic" [style.width.%]="(bar.synthetic / end()) * 100"></i>
          </span>
          <span class="tip">
            {{ bar.label }}<br />
            <i class="real"></i><strong>{{ percent(bar.real) }}</strong> {{ realName() }}<br />
            <i class="synthetic"></i><strong>{{ percent(bar.synthetic) }}</strong> Synthetic rows
          </span>
        </div>
      }
      <div class="axis">
        <span>0%</span>
        <span>{{ percent(end() / 2) }}</span>
        <span>{{ percent(end()) }}</span>
      </div>
    </div>
    <details>
      <summary [attr.aria-label]="'Show as a table: ' + name()">Show as a table</summary>
      <div class="scroll">
        <table>
          <thead>
            <tr>
              <th scope="col">Value</th>
              <th scope="col">{{ realName() }}</th>
              <th scope="col">Synthetic rows</th>
            </tr>
          </thead>
          <tbody>
            @for (bar of bars(); track $index) {
              <tr>
                <td>{{ bar.label }}</td>
                <td>{{ percent(bar.real) }}</td>
                <td>{{ percent(bar.synthetic) }}</td>
              </tr>
            }
          </tbody>
        </table>
      </div>
    </details>
  `,
  styles: `
    :host {
      display: block;
      font-size: 0.85rem;
    }
    p {
      margin: 0 0 0.5rem;
    }
    .row {
      position: relative;
      display: grid;
      grid-template-columns: 7rem 1fr;
      gap: 0.5rem;
      align-items: center;
      height: 24px;
    }
    .row:hover {
      background: var(--surface-2);
    }
    .label {
      overflow: hidden;
      text-align: right;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .bars {
      display: flex;
      flex-direction: column;
      justify-content: center;
      gap: 2px;
      height: 100%;
      box-sizing: border-box;
      background: linear-gradient(#e7e7e7, #e7e7e7) 50% 0 / 1px 100% no-repeat;
      border-left: 1px solid #c2c2c2;
      border-right: 1px solid #e7e7e7;
    }
    .bars i {
      height: 7px;
      border-radius: 0 4px 4px 0;
    }
    small {
      padding-left: 4px;
      font-size: 0.7rem;
      line-height: 10px;
      color: var(--ink-2);
    }
    .real {
      background: var(--real);
    }
    .synthetic {
      background: var(--synthetic);
    }
    .axis {
      display: flex;
      justify-content: space-between;
      margin-left: 7.5rem;
      color: var(--ink-2);
      font-variant-numeric: tabular-nums;
    }
    .tip {
      display: none;
      position: absolute;
      right: 0;
      bottom: 100%;
      z-index: 1;
      max-width: 100%;
      box-sizing: border-box;
      padding: 0.5rem 0.75rem;
      border: 1px solid var(--line);
      border-radius: 6px;
      background: var(--surface);
      box-shadow: var(--e2);
      overflow-wrap: anywhere;
      pointer-events: none;
    }
    .row:hover .tip {
      display: block;
    }
    .tip i {
      display: inline-block;
      width: 12px;
      height: 3px;
      margin-right: 0.4rem;
      vertical-align: middle;
    }
    details {
      margin-top: 0.5rem;
    }
    summary {
      cursor: pointer;
    }
    th,
    td {
      padding: 0.25rem 0.5rem;
    }
  `,
})
export class ShareChart {
  readonly name = input.required<string>();
  readonly realName = input.required<string>();
  readonly bars = input.required<ShareBar[]>();

  protected readonly percent = percent;

  protected readonly end = computed(() => {
    const most = Math.max(0, ...this.bars().flatMap((bar) => [bar.real ?? 0, bar.synthetic]));
    return SCALE_ENDS.find((end) => end >= most) ?? most;
  });

  protected readonly summary = computed(() => {
    const gap = (bar: ShareBar) => Math.abs(bar.real! - bar.synthetic);
    const known = this.bars().filter((bar) => bar.real !== null);
    if (!known.length) return 'There are no shares to compare.';
    const widest = known.reduce((a, b) => (gap(b) > gap(a) ? b : a));
    return `Largest difference: ${widest.label}, ${percent(widest.real)} real and ${percent(widest.synthetic)} synthetic.`;
  });
}
