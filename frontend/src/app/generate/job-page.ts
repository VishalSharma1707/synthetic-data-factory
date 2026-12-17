import { DatePipe, DecimalPipe, KeyValuePipe } from '@angular/common';
import { httpResource } from '@angular/common/http';
import { Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Icon } from '../ui/icon';
import { Loading } from '../ui/loading';
import { isActive, isNumeric, Job, Preview } from './jobs.api';
import { ReleasePanel } from '../release/release-panel';
import { StageObject } from '../studio/stage-object';
import { pollWhile } from './poll';

@Component({
  selector: 'app-job-page',
  imports: [
    DatePipe,
    DecimalPipe,
    Icon,
    KeyValuePipe,
    Loading,
    ReleasePanel,
    RouterLink,
    StageObject,
  ],
  template: `
    <p class="back">
      <a [routerLink]="'/' + (section() ?? 'generate')">{{ back() }}</a>
    </p>
    @if (job.error()) {
      <p class="error" role="alert">Could not load this job.</p>
    } @else if (job.hasValue()) {
      @let j = job.value();
      <h1>
        {{ j.sourceName }}
        <span class="badge" [class]="j.status.toLowerCase()" role="status">{{
          j.status.toLowerCase()
        }}</span>
      </h1>
      <p class="muted">
        Requested by {{ j.requestedBy }} on {{ j.requestedAt | date: 'd MMM y, HH:mm' }}.
        {{ j.mode === 'MODEL' ? 'Learned from sample data' : 'Generated from rules' }}, seed
        {{ j.seed }}.
        @if (seconds() !== null) {
          Took {{ seconds() | number: '1.0-1' }} seconds.
        }
      </p>

      @if (j.error) {
        <p class="error" role="alert">{{ j.error }}</p>
      }
      @if (active()) {
        <section class="card working stage-generate">
          <app-stage-object subject="assemble" [animated]="true" />
          <div>
            <h2>{{ j.status === 'QUEUED' ? 'Waiting to start' : 'Making the new rows' }}</h2>
            <p>
              {{
                j.status === 'QUEUED'
                  ? 'Another job may be running first.'
                  : 'Large tables take longer.'
              }}
              This page updates by itself. You can leave it: the work goes on.
            </p>
          </div>
        </section>
      }
      @if (j.checks; as checks) {
        <section class="card">
          <h2 class="passed"><app-icon name="tick" [size]="18" />Checks passed</h2>
          <p class="muted">Every row was checked again after it was generated.</p>
          <dl class="facts">
            <div>
              <dt>Rows</dt>
              <dd>{{ checks.rows | number }}</dd>
            </div>
            <div>
              <dt>Keys without repeats</dt>
              <dd>{{ checks.keys }} of {{ checks.keys }}</dd>
            </div>
            <div>
              <dt>Links without orphans</dt>
              <dd>{{ checks.links }} of {{ checks.links }}</dd>
            </div>
            @if (checks.rules) {
              <div>
                <dt>Rules met</dt>
                <dd>{{ checks.rules }} of {{ checks.rules }}</dd>
              </div>
            }
          </dl>
        </section>
      } @else {
        <section class="card">
          <h2>Rows requested</h2>
          <dl class="facts">
            @for (count of j.rowCounts | keyvalue; track count.key) {
              <div>
                <dt>{{ count.key }}</dt>
                <dd>{{ count.value | number }}</dd>
              </div>
            }
          </dl>
        </section>
      }

      @if (j.datasetId; as datasetId) {
        <app-release-panel [datasetId]="datasetId" />
      }

      @if (preview.hasValue()) {
        @for (table of preview.value(); track table.table) {
          <section class="card flush">
            <div class="card-head">
              <h2>{{ table.table }}</h2>
              <span class="muted"
                >First {{ table.rows.length }} of {{ j.rowCounts[table.table] | number }} rows</span
              >
            </div>
            <div class="scroll">
              <table>
                <thead>
                  <tr>
                    @for (column of table.columns; track $index) {
                      <th scope="col" [class.num]="isNumeric(table, $index)">{{ column }}</th>
                    }
                  </tr>
                </thead>
                <tbody>
                  @for (row of table.rows; track $index) {
                    <tr>
                      @for (value of row; track $index) {
                        <td [class.num]="isNumeric(table, $index)">{{ value }}</td>
                      }
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          </section>
        }
      } @else if (preview.error()) {
        <p class="error" role="alert">Could not load the preview.</p>
      } @else if (preview.isLoading()) {
        <app-loading label="Loading the preview…" />
      }
    } @else {
      <app-loading />
    }
  `,
  styles: `
    .working {
      display: grid;
      grid-template-columns: 290px minmax(0, 1fr);
      align-items: center;
      gap: var(--s5);
      padding-block: var(--s3);
      background: linear-gradient(100deg, var(--accent-wash), #fff);
    }
    .working app-stage-object {
      height: 112px;
    }
    .working h2 {
      color: var(--accent);
      font-size: 1.375rem;
    }
    @media (max-width: 800px) {
      .working {
        grid-template-columns: minmax(0, 1fr);
        gap: var(--s2);
        padding-bottom: var(--s5);
      }
      .working app-stage-object {
        height: 84px;
      }
    }
    .passed {
      display: flex;
      align-items: center;
      gap: var(--s2);
      margin-bottom: var(--s1);
    }
    .passed app-icon {
      padding: 4px;
      border-radius: 50%;
      background: var(--good-wash);
      color: var(--good);
    }
  `,
})
export class JobPage {
  readonly id = input.required<string>();
  /** The menu section the user came from. */
  readonly section = input<'generate' | 'approvals' | 'catalogue'>('generate');

  protected readonly back = computed(
    () =>
      ({ generate: 'All generated data', approvals: 'All approvals', catalogue: 'Catalogue' })[
        this.section() ?? 'generate'
      ],
  );

  protected readonly job = httpResource<Job>(() => `/api/v1/jobs/${this.id()}`);
  private readonly ready = computed(
    () => this.job.hasValue() && this.job.value().datasetId !== null,
  );
  protected readonly preview = httpResource<Preview[]>(() =>
    this.ready() ? `/api/v1/jobs/${this.id()}/preview` : undefined,
  );
  protected readonly isNumeric = isNumeric;
  protected readonly active = computed(() => this.job.hasValue() && isActive(this.job.value()));
  protected readonly seconds = computed(() => {
    const job = this.job.hasValue() ? this.job.value() : null;
    if (!job?.startedAt || !job.finishedAt) return null;
    return (Date.parse(job.finishedAt) - Date.parse(job.startedAt)) / 1000;
  });

  constructor() {
    pollWhile(
      () => this.active(),
      () => this.job.reload(),
    );
  }
}
