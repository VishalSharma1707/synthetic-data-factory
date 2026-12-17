import { DecimalPipe } from '@angular/common';
import { httpResource } from '@angular/common/http';
import { Component, computed, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { DatasetDetail } from '../release/datasets.api';
import { StageObject } from '../studio/stage-object';
import { Loading } from '../ui/loading';
import { LimitMeter } from './limit-meter';
import { PairHeatmap } from './pair-heatmap';
import { FullReport, PrivacyReport, score, UtilityReport } from './reports.api';
import { ShareChart, ShareLegend } from './share-chart';

@Component({
  selector: 'app-report-page',
  imports: [
    DecimalPipe,
    LimitMeter,
    Loading,
    PairHeatmap,
    RouterLink,
    ShareChart,
    ShareLegend,
    StageObject,
  ],
  template: `
    <p class="back"><a routerLink="/reports">All reports</a></p>
    <h1>{{ dataset()?.name ?? 'Reports' }}</h1>
    @if (dataset(); as d) {
      <p class="muted">
        Source: {{ d.sourceName }}.
        <a [routerLink]="['/generate', d.jobId]">See the generated data</a>
      </p>
    }

    @if (reports.error()) {
      <p class="error" role="alert">Could not load the reports.</p>
    } @else if (reports.hasValue()) {
      @if (!reports.value().length) {
        <div class="card empty">
          <app-stage-object class="stage-utility" subject="utility" />
          <h2>No reports for this dataset</h2>
          <p>
            Reports are made for data learned from a sample. Data made from rules alone needs none,
            because no real data went into it.
          </p>
        </div>
      } @else {
        <div class="pair">
          <section
            class="verdict stage-utility"
            [class.good]="utility()?.passed"
            [class.bad]="utility()?.passed === false"
          >
            <h2>Utility: how useful is it?</h2>
            @if (utility(); as r) {
              @let s = r.metrics.summary;
              <p class="word">{{ r.passed ? '✓ Passed' : '✕ Did not pass' }}</p>
              <p class="big">
                <strong>{{ score(s.quality) }}</strong> overall quality
              </p>
              <p>
                Overall quality is {{ score(s.quality) }}. The limit is at least
                {{ score(s.threshold) }}.
              </p>
            } @else {
              <p>There is no utility report for this dataset.</p>
            }
          </section>

          <section
            class="verdict stage-privacy"
            [class.good]="privacy()?.passed"
            [class.bad]="privacy()?.passed === false"
          >
            <h2>Privacy: how safe is it?</h2>
            @if (privacy(); as r) {
              @let s = r.metrics.summary;
              <p class="word">{{ r.passed ? '✓ Passed' : '✕ Did not pass' }}</p>
              <p class="big">
                <strong>{{ s.identifiableCopies | number }}</strong> identifiable copies, attack
                score {{ score(s.attackAuc) }}
              </p>
              <p>
                The limits are no identifiable copies and an attack score of at most
                {{ score(s.threshold) }}.
              </p>
            } @else {
              <p>There is no privacy report for this dataset.</p>
            }
          </section>
        </div>

        <div class="pair">
          @if (utility(); as r) {
            @let s = r.metrics.summary;
            <section class="card stage-utility">
              <h2>What the utility result rests on</h2>
              <app-limit-meter
                name="Overall quality"
                best="high"
                [value]="s.quality"
                [limit]="s.threshold"
                [from]="0"
                [to]="1"
              />
              <dl class="facts">
                <div>
                  <dt>Overall quality</dt>
                  <dd>{{ score(s.quality) }}</dd>
                </div>
                <div>
                  <dt>Single columns</dt>
                  <dd>{{ score(s.columnShapes) }}</dd>
                </div>
                <div>
                  <dt>Relations between columns</dt>
                  <dd>{{ score(s.columnPairs) }}</dd>
                </div>
                <div>
                  <dt>Links between tables</dt>
                  <dd>{{ score(s.links) }}</dd>
                </div>
                @if (s.familySizes != null) {
                  <div>
                    <dt>Rows per linked parent</dt>
                    <dd>{{ score(s.familySizes) }}</dd>
                  </div>
                }
              </dl>
              <p class="muted">
                Scores run from 0 to 1. 1.000 means the same pattern as the real data.
              </p>
            </section>
          }

          @if (privacy(); as r) {
            @let s = r.metrics.summary;
            <section class="card stage-privacy">
              <h2>What the privacy result rests on</h2>
              @if (s.attackAuc !== null) {
                <app-limit-meter
                  name="Attack score"
                  best="low"
                  [value]="s.attackAuc"
                  [limit]="s.threshold"
                  [from]="0.5"
                  [to]="1"
                />
              }
              <dl class="facts">
                <div>
                  <dt>Identifiable copies</dt>
                  <dd>{{ s.identifiableCopies | number }}</dd>
                </div>
                <div>
                  <dt>Attack score</dt>
                  <dd>{{ score(s.attackAuc) }}</dd>
                </div>
                <div>
                  <dt>Share closer to training rows</dt>
                  <dd>{{ score(s.closerToTraining) }}</dd>
                </div>
              </dl>
              <ul>
                <li>
                  <strong>Identifiable copies</strong> are synthetic rows that repeat a combination
                  found in fewer than 5 source rows, so they could point to someone.
                </li>
                <li>
                  <strong>Attack score</strong> is how well an attacker can tell whether a real row
                  was used for training. 0.50 is a coin flip, the limit is
                  {{ s.threshold | number: '1.2-3' }}.
                </li>
                <li>
                  <strong>Share closer to training rows</strong> is the part of the synthetic rows
                  that lie nearer to a training row than to a real row held back from training. 0.50
                  is ideal.
                </li>
              </ul>
            </section>
          }
        </div>

        @if (utility()) {
          <h2 class="part stage-utility">Utility in detail</h2>
          <section class="card">
            <h3>Models trained on real and on synthetic data</h3>
            @if (models().length) {
              <p>
                Both models were tested on real rows held back from training: the closer the
                synthetic score is to the real score, the better the synthetic data can stand in for
                the real data.
              </p>
              <div class="scroll">
                <table>
                  <thead>
                    <tr>
                      <th scope="col">Table</th>
                      <th scope="col">Predicts</th>
                      <th scope="col">Measure</th>
                      <th scope="col" class="num">Trained on real</th>
                      <th scope="col" class="num">Trained on synthetic</th>
                    </tr>
                  </thead>
                  <tbody>
                    @for (m of models(); track $index) {
                      <tr>
                        <td>{{ m.table }}</td>
                        <td>{{ m.target }}</td>
                        <td>{{ m.metric === 'AUC' ? 'AUC' : 'R²' }}</td>
                        <td class="num">{{ score(m.real) }}</td>
                        <td class="num">{{ score(m.synthetic) }}</td>
                      </tr>
                    }
                  </tbody>
                </table>
              </div>
              <p class="muted">
                1.000 is a perfect prediction. Guessing scores 0.500 in AUC and 0.000 in R².
              </p>
            } @else {
              <p>No models were compared for this dataset.</p>
            }
          </section>

          @for (t of tables(); track t.name) {
            <section class="card">
              <h3>{{ t.name }}</h3>
              @if (t.pairs.length) {
                <h4>Relations between columns</h4>
                <p>
                  How well the relation between two columns was kept. 1.000 is exactly as in the
                  real data. Darker cells were kept less well.
                </p>
                <app-pair-heatmap [table]="t.name" [pairs]="t.pairs" />
              }
              @if (t.columns.length) {
                <h4>Values in each column</h4>
                <p>
                  Share of rows with each value, lowest score first. “Hidden” means fewer than 5
                  source rows have the value.
                </p>
                <app-share-legend realName="Source rows" />
                <div class="multiples">
                  @for (c of shown(t); track c.column) {
                    <article>
                      <h5>
                        {{ c.column }} <span class="muted">score {{ score(c.score) }}</span>
                      </h5>
                      <app-share-chart
                        [name]="t.name + ', ' + c.column"
                        realName="Source rows"
                        [bars]="c.shares"
                      />
                    </article>
                  }
                </div>
                @if (t.columns.length > first) {
                  <button
                    type="button"
                    [attr.aria-expanded]="open().has(t.name)"
                    (click)="toggle(t.name)"
                  >
                    {{
                      open().has(t.name)
                        ? 'Show only the lowest ' + first
                        : 'Show all ' + t.columns.length + ' columns'
                    }}
                  </button>
                }
              }
            </section>
          }
        }

        @if (privacy()) {
          <h2 class="part stage-privacy">Privacy in detail</h2>
          <section class="card">
            <h3>Each table</h3>
            <div class="scroll">
              <table>
                <thead>
                  <tr>
                    <th scope="col">Table</th>
                    <th scope="col" class="num">Rows</th>
                    <th scope="col" class="num">Identifiable copies</th>
                    <th scope="col" class="num">Common matches</th>
                    <th scope="col" class="num">Attack score</th>
                    <th scope="col" class="num">Closer to training</th>
                  </tr>
                </thead>
                <tbody>
                  @for (t of privateTables(); track t.table) {
                    <tr>
                      <td>{{ t.table }}</td>
                      <td class="num">{{ t.rows | number }}</td>
                      <td class="num">{{ t.identifiableCopies | number }}</td>
                      <td class="num">{{ t.commonMatches | number }}</td>
                      <td class="num">{{ score(t.attackAuc) }}</td>
                      <td class="num">{{ score(t.closerToTraining) }}</td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
            <p class="muted">
              Common matches are harmless: they are combinations shared by 5 or more source rows, so
              they point to nobody in particular.
            </p>
            @for (t of privateTables(); track t.table) {
              @if (!t.measured) {
                <p class="warning">
                  {{ t.table }}: the attack score and distances were not measured. {{ t.reason }}
                </p>
              }
            }
          </section>

          @if (distances().length) {
            <section class="card">
              <h3>Distance to the nearest training row</h3>
              <p>
                The real rows held back show how close real rows normally are to the training rows.
                Safe synthetic rows follow the same pattern. Many more synthetic rows at the
                shortest distances would suggest copying.
              </p>
              <app-share-legend realName="Real rows held back" />
              <div class="multiples">
                @for (t of distances(); track t.table) {
                  <article>
                    <h5>{{ t.table }}</h5>
                    <p class="median">
                      Median distance: {{ score(t.medianDistance) }} synthetic,
                      {{ score(t.medianDistanceHoldout) }} held back.
                    </p>
                    <app-share-chart
                      [name]="t.table + ', distance to the nearest training row'"
                      realName="Real rows held back"
                      [bars]="t.shares"
                    />
                  </article>
                }
              </div>
            </section>
          }
        }
      }
    } @else {
      <app-loading />
    }
  `,
  styles: `
    h3 {
      margin: 0 0 0.75rem;
      overflow-wrap: anywhere;
    }
    h4 {
      margin: 1.5rem 0 0.25rem;
      font-size: 0.95rem;
    }
    h5 {
      margin: 0 0 0.25rem;
      font-size: 0.95rem;
      overflow-wrap: anywhere;
    }
    h5 .muted {
      font-weight: 400;
    }
    .part {
      padding-left: 0.8rem;
      border-left: 5px solid var(--accent);
      border-radius: 3px;
      margin-top: 2rem;
      font-size: 1.35rem;
    }
    .pair {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 26rem), 1fr));
      gap: 0 var(--s5);
    }
    .verdict {
      margin-bottom: var(--s5);
      padding: var(--s5);
      border-radius: var(--r3);
      background: var(--raised-face);
      box-shadow: var(--high);
    }
    .verdict h2 {
      margin: 0;
      font-size: 1.125rem;
    }
    .verdict p {
      margin: 0;
    }
    .verdict .word {
      margin: 0.1rem 0;
      font-size: clamp(2rem, 4.2vw, 3.25rem);
      font-weight: 800;
      letter-spacing: -0.03em;
      line-height: 1.15;
    }
    .verdict .big {
      margin-bottom: var(--s3);
      font-size: 1.125rem;
    }
    .verdict .big strong {
      font-size: 1.75rem;
    }
    .verdict:is(.good, .bad) {
      color: #fff;
      box-shadow:
        inset 0 1px 0 rgb(255 255 255 / 35%),
        0 24px 40px -18px rgb(24 42 120 / 55%);
    }
    .verdict.good {
      background: linear-gradient(150deg, #1c7d47, #0d5230);
    }
    .verdict.bad {
      background: linear-gradient(150deg, #bb2433, #7f0d1a);
    }
    section > .scroll {
      margin: 0 calc(-1 * var(--s5)) var(--s4);
    }
    ul {
      padding-left: 1.25rem;
    }
    li {
      margin-bottom: 0.35rem;
    }
    .multiples {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(min(100%, 19rem), 1fr));
      gap: 2rem;
      margin-bottom: 1rem;
    }
    article {
      min-width: 0;
    }
    @media (max-width: 640px) {
      section > .scroll {
        margin-inline: calc(-1 * var(--s4));
      }
    }
    .median {
      margin: 0 0 0.25rem;
      font-size: 0.85rem;
    }
  `,
})
export class ReportPage {
  /** The dataset. */
  readonly id = input.required<string>();

  protected readonly reports = httpResource<FullReport[]>(
    () => `/api/v1/datasets/${this.id()}/reports`,
  );
  private readonly detail = httpResource<DatasetDetail>(() => `/api/v1/datasets/${this.id()}`);
  protected readonly dataset = computed(() =>
    this.detail.hasValue() ? this.detail.value().dataset : null,
  );

  private readonly all = computed(() => (this.reports.hasValue() ? this.reports.value() : []));
  protected readonly utility = computed(() =>
    this.all().find((r): r is UtilityReport => r.kind === 'UTILITY'),
  );
  protected readonly privacy = computed(() =>
    this.all().find((r): r is PrivacyReport => r.kind === 'PRIVACY'),
  );

  protected readonly models = computed(() => this.utility()?.metrics.models ?? []);
  protected readonly tables = computed(() => {
    const columns = this.utility()?.metrics.columns ?? [];
    const pairs = this.utility()?.metrics.pairs ?? [];
    const names = new Set([...columns, ...pairs].map((item) => item.table));
    return [...names].map((name) => ({
      name,
      pairs: pairs.filter((pair) => pair.table === name),
      columns: columns
        .filter((column) => column.table === name)
        .sort((a, b) => a.score - b.score)
        .map(({ column, score, bars }) => ({
          column,
          score,
          shares: bars.map(({ label, source, synthetic }) => ({ label, real: source, synthetic })),
        })),
    }));
  });

  protected readonly privateTables = computed(() => this.privacy()?.metrics.tables ?? []);
  protected readonly distances = computed(() =>
    this.privateTables()
      .filter((table) => table.measured && table.bars.length)
      .map((table) => ({
        ...table,
        shares: table.bars.map(({ label, holdout, synthetic }) => ({
          label,
          real: holdout,
          synthetic,
        })),
      })),
  );

  protected readonly score = score;
  protected readonly first = 6;
  /** Tables whose columns are all shown. */
  protected readonly open = signal<ReadonlySet<string>>(new Set());

  protected shown<T>(table: { name: string; columns: T[] }): T[] {
    return this.open().has(table.name) ? table.columns : table.columns.slice(0, this.first);
  }

  protected toggle(table: string): void {
    const open = new Set(this.open());
    if (!open.delete(table)) open.add(table);
    this.open.set(open);
  }
}
