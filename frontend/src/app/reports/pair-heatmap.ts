import { Component, computed, input } from '@angular/core';
import { PairReport, score } from './reports.api';

/** From best to worst, so that the relations worth a look are the dark ones. */
const STEPS = [
  { from: 0.95, label: '0.950 or more' },
  { from: 0.9, label: '0.900 to 0.949' },
  { from: 0.8, label: '0.800 to 0.899' },
  { from: 0.6, label: '0.600 to 0.799' },
  { from: -Infinity, label: 'under 0.600' },
];

const key = (a: string, b: string) => JSON.stringify([a, b]);

@Component({
  selector: 'app-pair-heatmap',
  template: `
    <div class="legend">
      @for (step of steps; track step.label) {
        <span><i [class]="'s' + $index"></i>{{ step.label }}</span>
      }
    </div>
    <div
      class="scroll"
      role="region"
      tabindex="0"
      [attr.aria-label]="'Relations between columns of ' + table()"
    >
      <table>
        <thead>
          <tr>
            <td></td>
            @for (column of grid().columns; track column) {
              <th scope="col" [title]="column">
                <span>{{ column }}</span>
              </th>
            }
          </tr>
        </thead>
        <tbody>
          @for (row of grid().rows; track row.name) {
            <tr>
              <th scope="row" [title]="row.name">{{ row.name }}</th>
              @for (cell of row.cells; track $index) {
                <td [class]="cell?.step" [title]="cell?.title ?? ''">{{ cell?.text }}</td>
              }
            </tr>
          }
        </tbody>
      </table>
    </div>
  `,
  styles: `
    .legend {
      display: flex;
      flex-wrap: wrap;
      gap: 0.25rem 1.25rem;
      margin-bottom: 0.75rem;
      font-size: 0.85rem;
    }
    i {
      display: inline-block;
      width: 12px;
      height: 12px;
      margin-right: 0.4rem;
      border-radius: 3px;
    }
    table {
      width: auto;
      border-collapse: separate;
      border-spacing: 2px;
      font-size: 0.8rem;
      font-variant-numeric: tabular-nums;
    }
    th,
    td {
      border: 0;
      padding: 0.35rem;
    }
    td {
      min-width: 2.5rem;
      border-radius: 3px;
      text-align: center;
    }
    td[class]:hover {
      outline: 2px solid var(--ink);
    }
    th {
      max-width: 10rem;
      overflow: hidden;
      text-overflow: ellipsis;
      color: inherit;
      font-weight: 400;
    }
    tbody th,
    thead td {
      position: sticky;
      left: 0;
      background: var(--surface);
      text-align: right;
    }
    thead th {
      vertical-align: bottom;
    }
    thead span {
      display: block;
      max-height: 9rem;
      margin: 0 auto;
      overflow: hidden;
      text-overflow: ellipsis;
      writing-mode: vertical-rl;
      transform: rotate(180deg);
    }
    .s0 {
      background: #e6ecff;
    }
    .s1 {
      background: #b3c4ff;
    }
    .s2 {
      background: #7f9bff;
    }
    .s3 {
      background: #1f47f0;
      color: #fff;
    }
    .s4 {
      background: #001a80;
      color: #fff;
    }
  `,
})
export class PairHeatmap {
  readonly table = input.required<string>();
  readonly pairs = input.required<PairReport[]>();

  protected readonly steps = STEPS;

  /** Each pair once: the lower half of the square. */
  protected readonly grid = computed(() => {
    const scores = new Map<string, number>();
    const names = new Set<string>();
    for (const pair of this.pairs()) {
      names.add(pair.a).add(pair.b);
      scores.set(key(pair.a, pair.b), pair.score);
      scores.set(key(pair.b, pair.a), pair.score);
    }
    const all = [...names];
    const columns = all.slice(0, -1);
    const rows = all.slice(1).map((name, i) => ({
      name,
      cells: columns.map((column, j) => {
        const value = j <= i ? scores.get(key(name, column)) : undefined;
        if (value === undefined) return null;
        const text = score(value);
        return {
          text,
          title: `${name} and ${column}: ${text}`,
          // From the rounded number, so that shade and text always agree.
          step: 's' + STEPS.findIndex((step) => +text >= step.from),
        };
      }),
    }));
    return { columns, rows };
  });
}
