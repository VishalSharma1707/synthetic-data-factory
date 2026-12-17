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
import { Icon, IconName } from '../ui/icon';
import { Loading } from '../ui/loading';
import { nextSteps } from './next-steps';

@Component({
  selector: 'app-home-page',
  imports: [DatePipe, DecimalPipe, Icon, Loading, ModelView, RouterLink],
  templateUrl: './home-page.html',
  styleUrl: './home-page.css',
})
export class HomePage {
  private readonly auth = inject(AuthService);

  protected readonly sources = httpResource<Source[]>(() => '/api/v1/sources');
  protected readonly jobs = httpResource<Job[]>(() => '/api/v1/jobs');
  protected readonly submitted = httpResource<Dataset[]>(() => '/api/v1/datasets?status=SUBMITTED');
  protected readonly published = httpResource<Dataset[]>(() => '/api/v1/datasets');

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
    return nextSteps(
      {
        username: this.auth.username,
        requester: this.auth.has('DATA_REQUESTER'),
        owner: this.auth.has('DATA_OWNER'),
        officer: this.auth.has('PRIVACY_OFFICER'),
      },
      {
        sources: sources.value(),
        jobs: jobs.value(),
        submitted: submitted.value(),
        published: published.value(),
      },
    );
  });

  /** A count is null while it loads or when it could not be loaded. */
  protected readonly counts = computed(() => {
    const { sources, jobs, submitted, published } = this;
    const count = <T>(list: { hasValue(): boolean; value(): T[] | undefined }) =>
      list.hasValue() ? list.value()! : null;
    const all = count(sources);
    const waiting = count(submitted);
    const pending = all?.filter((s) => s.status === 'PENDING').length;
    const items: {
      label: string;
      value: number | null;
      link: string;
      icon: IconName;
      more?: boolean;
    }[] = [
      { label: 'Sources', value: all && all.length, link: '/sources', icon: 'sources' },
      {
        label: 'Generated datasets',
        value: count(jobs)?.filter((job) => job.datasetId).length ?? null,
        link: '/generate',
        icon: 'generate',
        more: count(jobs)?.length === MAX_JOBS,
      },
      {
        label: 'Waiting for approval',
        value: waiting && pending !== undefined ? waiting.length + pending : null,
        link: '/approvals',
        icon: 'approvals',
      },
      {
        label: 'Published datasets',
        value: count(published)?.length ?? null,
        link: '/catalogue',
        icon: 'catalogue',
      },
    ];
    return items;
  });

  protected readonly recent = computed(() =>
    this.jobs.hasValue() ? this.jobs.value().slice(0, 5) : [],
  );
  protected readonly totalRows = totalRows;
  protected readonly shown = 3;

  protected readonly flow = [
    {
      name: 'Register',
      text: 'Bring sample files or a schema. A Data Owner approves it.',
      link: '/sources',
    },
    {
      name: 'Generate',
      text: 'Make new rows that follow the same patterns and rules.',
      link: '/generate',
    },
    { name: 'Utility', text: 'Read how close the new data is to the real data.', link: '/reports' },
    {
      name: 'Privacy',
      text: 'Read how well it protects the people in the real data.',
      link: '/reports',
    },
    {
      name: 'Publish',
      text: 'A Privacy Officer approves it for the catalogue.',
      link: '/approvals',
    },
  ];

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
