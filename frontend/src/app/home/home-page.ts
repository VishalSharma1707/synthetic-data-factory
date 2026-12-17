import { DatePipe, DecimalPipe } from '@angular/common';
import { httpResource } from '@angular/common/http';
import { Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '../auth.service';
import { isActive, Job, MAX_JOBS, totalRows } from '../generate/jobs.api';
import { pollWhile } from '../generate/poll';
import { ModelView } from '../model-view/model-view';
import { Dataset } from '../release/datasets.api';
import { EXAMPLE_SCHEMA } from '../sources/example';
import { Source, SourceDetail } from '../sources/sources.api';
import { StageObject } from '../studio/stage-object';
import { PathStep, StagePath } from '../studio/stage-path';
import { Icon } from '../ui/icon';
import { Loading } from '../ui/loading';
import { RowLink } from '../ui/row-link';
import { greeting, roleWords } from './greeting';
import { nextSteps, Person } from './next-steps';

@Component({
  selector: 'app-home-page',
  imports: [
    DatePipe,
    DecimalPipe,
    Icon,
    Loading,
    ModelView,
    RouterLink,
    RowLink,
    StageObject,
    StagePath,
  ],
  templateUrl: './home-page.html',
  styleUrl: './home-page.css',
})
export class HomePage {
  private readonly auth = inject(AuthService);

  protected readonly sources = httpResource<Source[]>(() => '/api/v1/sources');
  protected readonly jobs = httpResource<Job[]>(() => '/api/v1/jobs');
  protected readonly submitted = httpResource<Dataset[]>(() => '/api/v1/datasets?status=SUBMITTED');
  protected readonly published = httpResource<Dataset[]>(() => '/api/v1/datasets');

  private readonly person: Person = {
    username: this.auth.username,
    requester: this.auth.has('DATA_REQUESTER'),
    owner: this.auth.has('DATA_OWNER'),
    officer: this.auth.has('PRIVACY_OFFICER'),
  };
  protected readonly hello = `${greeting(new Date().getHours())}, ${this.person.username}`;
  protected readonly role = roleWords(this.person);

  private readonly latest = computed(() => {
    if (!this.sources.hasValue()) return undefined;
    const all = this.sources.value();
    return all.reduce<Source | undefined>(
      (a, b) => (a && a.createdAt >= b.createdAt ? a : b),
      undefined,
    );
  });
  private readonly detail = httpResource<SourceDetail>(() =>
    this.latest() ? `/api/v1/sources/${this.latest()!.id}` : undefined,
  );
  /** The newest source. The example stands in when there is none, or when it cannot be loaded. */
  protected readonly model = computed(() => {
    if (this.detail.hasValue()) {
      const { source, schema } = this.detail.value();
      if (schema.tables.length) return { source, schema };
    }
    if (this.sources.isLoading() || this.detail.isLoading()) return null;
    return { source: null, schema: EXAMPLE_SCHEMA };
  });

  protected readonly failed = computed(() =>
    [this.sources, this.jobs, this.submitted, this.published].some((list) => list.error()),
  );
  protected readonly steps = computed(() => {
    const { sources, jobs, submitted, published } = this;
    if (!sources.hasValue() || !jobs.hasValue() || !submitted.hasValue() || !published.hasValue())
      return null;
    return nextSteps(this.person, {
      sources: sources.value(),
      jobs: jobs.value(),
      submitted: submitted.value(),
      published: published.value(),
    });
  });

  protected readonly path = computed((): PathStep[] => {
    const sources = this.sources.hasValue() ? this.sources.value() : null;
    const jobs = this.jobs.hasValue() ? this.jobs.value() : null;
    const submitted = this.submitted.hasValue() ? this.submitted.value() : null;
    const published = this.published.hasValue() ? this.published.value() : null;
    const made = jobs?.filter((job) => job.datasetId);
    // The server lists the latest jobs only, so in a full list the true number is higher.
    const more = jobs && jobs.length >= MAX_JOBS ? 'or more ' : '';
    const pending = sources?.filter((s) => s.status === 'PENDING').length;
    return [
      {
        stage: 'register',
        name: 'Register',
        count: sources && sources.length,
        words: pending ? `sources, ${pending} waiting for a Data Owner` : 'sources',
        link: '/sources',
      },
      {
        stage: 'generate',
        name: 'Generate',
        count: made?.length ?? null,
        words: `${more}datasets generated`,
        link: '/generate',
      },
      {
        stage: 'utility',
        name: 'Utility',
        count: made?.filter((job) => job.mode === 'MODEL').length ?? null,
        words: `${more}learned from a sample, with reports`,
        link: '/reports',
      },
      {
        stage: 'privacy',
        name: 'Privacy',
        count: submitted && submitted.length,
        words: 'waiting for a Privacy Officer',
        link: '/approvals',
      },
      {
        stage: 'publish',
        name: 'Publish',
        count: published && published.length,
        words: 'in the catalogue',
        link: '/catalogue',
      },
    ];
  });

  protected readonly recent = computed(() =>
    this.jobs.hasValue() ? this.jobs.value().slice(0, 5) : [],
  );
  protected readonly totalRows = totalRows;
  /** Actions shown under the first one. */
  protected readonly others = 2;

  constructor() {
    pollWhile(
      () => this.jobs.hasValue() && this.jobs.value().some(isActive),
      () => this.jobs.reload(),
    );
  }

  protected reload(): void {
    for (const list of [this.sources, this.jobs, this.submitted, this.published])
      if (list.error()) list.reload();
  }
}
