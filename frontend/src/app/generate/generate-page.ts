import { DatePipe, DecimalPipe } from '@angular/common';
import { httpResource } from '@angular/common/http';
import { Component, computed, inject, linkedSignal, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../auth.service';
import { errorMessage, Source, SourceDetail } from '../sources/sources.api';
import { filterRows, ListTools, LONG_LIST, NO_FILTER } from '../ui/list-tools';
import { Loading } from '../ui/loading';
import { PageHeader } from '../ui/page-header';
import { RowLink } from '../ui/row-link';
import { StageObject } from '../studio/stage-object';
import { isActive, Job, JobsApi, totalRows } from './jobs.api';
import { pollWhile } from './poll';

const MAX_ROWS = 500_000;

@Component({
  selector: 'app-generate-page',
  imports: [
    DatePipe,
    DecimalPipe,
    FormsModule,
    ListTools,
    Loading,
    PageHeader,
    RouterLink,
    RowLink,
    StageObject,
  ],
  templateUrl: './generate-page.html',
  styles: `
    fieldset {
      margin: 0;
      overflow: hidden;
      border-radius: var(--r2);
      box-shadow: var(--raised);
    }
    fieldset label {
      margin: 0;
      overflow-wrap: anywhere;
      white-space: normal;
    }
    fieldset :is(td, th) {
      padding: 0.4rem var(--s4);
    }
    fieldset input {
      width: 9rem;
      text-align: right;
    }
    tfoot :is(td, th) {
      padding-block: 0.65rem;
      border: 0;
      background: linear-gradient(#f5f8ff, #e9eefb);
      font-size: 0.95rem;
      font-weight: 700;
    }
    .none {
      margin: 0;
      padding: var(--s5);
      color: var(--ink-2);
    }
    @media (max-width: 640px) {
      fieldset :is(td, th) {
        padding-inline: 0.6rem;
      }
      fieldset input {
        width: 6.5rem;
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
  protected readonly total = computed(() =>
    Object.values(this.counts()).reduce<number>((sum, count) => sum + (count ?? 0), 0),
  );
  protected readonly sampleTotal = computed(() =>
    this.tables().reduce((sum, table) => sum + (table.rowCount ?? 0), 0),
  );

  protected readonly longList = LONG_LIST;
  protected readonly filter = signal(NO_FILTER);
  protected readonly found = computed(() =>
    this.jobs.hasValue()
      ? filterRows(this.jobs.value(), this.filter(), (j) => `${j.sourceName} ${j.requestedBy}`)
      : [],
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
