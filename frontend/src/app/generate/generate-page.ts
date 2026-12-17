import { DatePipe, DecimalPipe } from '@angular/common';
import { httpResource } from '@angular/common/http';
import { Component, computed, inject, linkedSignal, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../auth.service';
import { errorMessage, Source, SourceDetail } from '../sources/sources.api';
import { isActive, Job, JobsApi, totalRows } from './jobs.api';
import { pollWhile } from './poll';

const MAX_ROWS = 500_000;

@Component({
  selector: 'app-generate-page',
  imports: [DatePipe, DecimalPipe, FormsModule, RouterLink],
  template: `
    <h1>Generate</h1>

    @if (canRequest) {
      <form class="card" (ngSubmit)="submit()">
        <h2>Generate data</h2>
        @if (usable().length) {
          <label>
            Approved source
            <select name="source" [(ngModel)]="sourceId">
              <option value="">Choose a source</option>
              @for (source of usable(); track source.id) {
                <option [value]="source.id">
                  {{ source.name }} ({{ source.kind === 'SAMPLE' ? 'sample data' : 'schema only' }})
                </option>
              }
            </select>
          </label>
          @if (chosen(); as source) {
            <p class="muted">
              @if (source.kind === 'SAMPLE') {
                The engine learns patterns from the sample and makes new rows, with personal columns
                filled with made-up values.
              } @else {
                Rows are made from the rules alone.
              }
            </p>
          }
          @if (detail.error()) {
            <p class="error" role="alert">
              Could not load this source.
              <button type="button" (click)="detail.reload()">Try again</button>
            </p>
          }
          @if (tables().length) {
            <fieldset>
              <legend>Rows per table</legend>
              @for (table of tables(); track table.name) {
                <label>
                  {{ table.name }}
                  <input
                    type="number"
                    min="1"
                    [max]="maxRows"
                    [name]="'rows-' + table.name"
                    [ngModel]="counts()[table.name]"
                    (ngModelChange)="setCount(table.name, $event)"
                  />
                </label>
              }
            </fieldset>
            <label>
              Seed (optional: use the same one to get the same data again)
              <input type="number" name="seed" min="1" max="2147483647" [(ngModel)]="seed" />
            </label>
          }
          @if (error()) {
            <p class="error" role="alert">{{ error() }}</p>
          }
          <button class="primary" [disabled]="busy() || !tables().length">Generate data</button>
        } @else if (sources.hasValue()) {
          <p class="muted">
            There is no approved source yet. Register one under
            <a routerLink="/sources">Sources</a>, then ask a Data Owner to approve it.
          </p>
        }
      </form>
    }

    @if (jobs.error()) {
      <p class="error" role="alert">
        Could not load jobs. <button type="button" (click)="jobs.reload()">Try again</button>
      </p>
    } @else if (jobs.hasValue()) {
      @if (jobs.value().length) {
        <div class="scroll">
          <table>
            <thead>
              <tr>
                <th>Source</th>
                <th>Made from</th>
                <th>Rows</th>
                <th>Status</th>
                <th>Requested by</th>
                <th>Date</th>
              </tr>
            </thead>
            <tbody>
              @for (job of jobs.value(); track job.id) {
                <tr>
                  <td>
                    <a [routerLink]="['/generate', job.id]">{{ job.sourceName }}</a>
                  </td>
                  <td>{{ job.mode === 'MODEL' ? 'Sample' : 'Rules' }}</td>
                  <td>{{ totalRows(job) | number }}</td>
                  <td>
                    <span class="badge" [class]="job.status.toLowerCase()">{{
                      job.status.toLowerCase()
                    }}</span>
                  </td>
                  <td>{{ job.requestedBy }}</td>
                  <td>{{ job.requestedAt | date: 'd MMM y, HH:mm' }}</td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      } @else {
        <p class="muted">Nothing generated yet.</p>
      }
    }
  `,
})
export class GeneratePage {
  private readonly api = inject(JobsApi);
  private readonly router = inject(Router);

  protected readonly totalRows = totalRows;
  protected readonly maxRows = MAX_ROWS;
  protected readonly canRequest = inject(AuthService).has('DATA_REQUESTER');
  protected readonly sources = httpResource<Source[]>(() => '/api/v1/sources');
  protected readonly jobs = httpResource<Job[]>(() => '/api/v1/jobs');
  protected readonly usable = computed(() =>
    this.sources.hasValue() ? this.sources.value().filter((s) => s.status === 'APPROVED') : [],
  );
  protected readonly sourceId = signal('');
  protected readonly chosen = computed(() => this.usable().find((s) => s.id === this.sourceId()));
  protected readonly detail = httpResource<SourceDetail>(() =>
    this.sourceId() ? `/api/v1/sources/${this.sourceId()}` : undefined,
  );
  protected readonly tables = computed(() =>
    this.detail.hasValue() ? this.detail.value().schema.tables : [],
  );
  protected readonly counts = linkedSignal<Record<string, number | null>>(() =>
    Object.fromEntries(this.tables().map((t) => [t.name, Math.min(t.rowCount || 1000, MAX_ROWS)])),
  );
  protected readonly seed = signal<number | null>(null);
  protected readonly error = signal('');
  protected readonly busy = signal(false);

  constructor() {
    pollWhile(
      () => this.jobs.hasValue() && this.jobs.value().some(isActive),
      () => this.jobs.reload(),
    );
  }

  protected setCount(table: string, count: number | null): void {
    this.counts.update((counts) => ({ ...counts, [table]: count }));
  }

  protected async submit(): Promise<void> {
    this.error.set('');
    const empty = this.tables().find((table) => !this.counts()[table.name]);
    if (empty) return this.error.set(`Enter the number of rows for ${empty.name}.`);
    this.busy.set(true);
    try {
      const job = await this.api.request(
        this.sourceId(),
        this.counts() as Record<string, number>,
        this.seed(),
      );
      await this.router.navigate(['/generate', job.id]);
    } catch (e) {
      this.error.set(errorMessage(e));
    } finally {
      this.busy.set(false);
    }
  }
}
