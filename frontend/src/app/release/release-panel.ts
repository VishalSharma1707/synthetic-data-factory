import { DatePipe } from '@angular/common';
import { HttpErrorResponse, httpResource } from '@angular/common/http';
import { Component, computed, inject, input, linkedSignal, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AuthService } from '../auth.service';
import { PrivacySummary, score, UtilitySummary } from '../reports/reports.api';
import { errorMessage } from '../sources/sources.api';
import { DatasetDetail, DatasetsApi, Report } from './datasets.api';

/** Release status of one dataset, with whatever the signed-in person may do next. */
@Component({
  selector: 'app-release-panel',
  imports: [DatePipe, FormsModule, RouterLink],
  template: `
    <section class="card">
      <h2>Release</h2>
      @if (detail.error()) {
        <p class="error" role="alert">Could not load the release status.</p>
      } @else if (detail.hasValue()) {
        @let d = detail.value().dataset;
        @if (d.description) {
          <p>
            <strong>{{ d.name }}</strong><br />{{ d.description }}
          </p>
        }
        @switch (d.status) {
          @case ('DRAFT') {
            <p>Not submitted for release. Nobody can download it yet.</p>
          }
          @case ('SUBMITTED') {
            <p>
              Submitted on {{ d.submittedAt | date: 'd MMM y, HH:mm' }}. Waiting for a Privacy
              Officer.
            </p>
          }
          @case ('PUBLISHED') {
            <p>
              Approved by {{ d.decidedBy }} on {{ d.decidedAt | date: 'd MMM y, HH:mm' }} and
              published in the catalogue. {{ d.decisionNote }}
            </p>
          }
          @case ('REJECTED') {
            <p class="error">
              Rejected by {{ d.decidedBy }} on {{ d.decidedAt | date: 'd MMM y, HH:mm' }}:
              {{ d.decisionNote }}
            </p>
          }
        }
        @if (d.mode === 'RULES') {
          <p class="muted">
            Made from rules alone, without any source data, so there is nothing to compare it with
            and nobody's data to protect. Utility and privacy reports do not apply.
          </p>
        }
        @for (report of d.reports; track report.kind) {
          <p>
            {{ report.kind === 'UTILITY' ? 'Utility' : 'Privacy' }} report:
            {{ report.passed ? 'passed' : 'did not pass' }}. {{ headline(report) }}
          </p>
        }
        @if (d.reports.length) {
          <p><a [routerLink]="['/reports', d.id]">See the full reports</a></p>
        }
        @if (d.status === 'DRAFT' || d.status === 'SUBMITTED') {
          @for (blocker of detail.value().blockers; track blocker) {
            <p class="warning">{{ blocker }}</p>
          }
        }

        @if (canSubmit()) {
          <form (ngSubmit)="submit()">
            <label>Dataset name <input name="name" maxlength="100" [(ngModel)]="name" /></label>
            <label>
              What is it for?
              <input name="description" maxlength="1000" [(ngModel)]="description" />
            </label>
            <button class="primary" [disabled]="busy()">Submit for release</button>
          </form>
        }
        @if (canDecide()) {
          <label>
            Note (required to reject)
            <input name="note" maxlength="1000" [(ngModel)]="note" />
          </label>
          <div class="actions">
            <button
              type="button"
              class="primary"
              [disabled]="busy() || detail.value().blockers.length > 0"
              (click)="decide(true)"
            >
              Approve and publish
            </button>
            <button type="button" [disabled]="busy()" (click)="decide(false)">Reject</button>
          </div>
        }
        @if (d.status === 'PUBLISHED') {
          <button type="button" class="primary" [disabled]="busy()" (click)="download()">
            {{ busy() ? 'Downloading…' : 'Download (zip of CSV files)' }}
          </button>
        }
        @if (error()) {
          <p class="error" role="alert">{{ error() }}</p>
        }
      }
    </section>
  `,
})
export class ReleasePanel {
  readonly datasetId = input.required<string>();

  private readonly api = inject(DatasetsApi);
  private readonly auth = inject(AuthService);

  protected readonly detail = httpResource<DatasetDetail>(
    () => `/api/v1/datasets/${this.datasetId()}`,
  );
  private readonly dataset = computed(() =>
    this.detail.hasValue() ? this.detail.value().dataset : null,
  );
  private readonly mine = computed(() => this.dataset()?.createdBy === this.auth.username);

  protected readonly canSubmit = computed(
    () =>
      this.dataset()?.status === 'DRAFT' &&
      this.mine() &&
      this.auth.has('DATA_REQUESTER') &&
      this.detail.value()?.blockers.length === 0,
  );
  protected readonly canDecide = computed(
    () =>
      this.dataset()?.status === 'SUBMITTED' && !this.mine() && this.auth.has('PRIVACY_OFFICER'),
  );
  protected readonly name = linkedSignal(() => this.dataset()?.name ?? '');
  protected readonly description = signal('');
  protected readonly note = signal('');
  protected readonly error = signal('');
  protected readonly busy = signal(false);

  /** The main numbers against their limits. Leaves out whatever was not measured. */
  protected headline({ kind, metrics }: Report): string {
    const summary = metrics['summary'] ?? metrics;
    const limit = (threshold: number | undefined, words: string) =>
      threshold == null ? '' : ` (the limit is ${words} ${score(threshold)})`;
    const parts: string[] = [];
    if (kind === 'UTILITY') {
      const { quality, threshold } = summary as Partial<UtilitySummary>;
      if (quality != null) parts.push(`Quality ${score(quality)}${limit(threshold, 'at least')}.`);
    } else {
      const { identifiableCopies, attackAuc, threshold } = summary as Partial<PrivacySummary>;
      if (identifiableCopies != null)
        parts.push(
          `Identifiable copies: ${identifiableCopies.toLocaleString('en')} (the limit is 0).`,
        );
      if (attackAuc != null)
        parts.push(`Attack score ${score(attackAuc)}${limit(threshold, 'at most')}.`);
    }
    return parts.join(' ');
  }

  protected submit(): Promise<void> {
    if (!this.name().trim() || !this.description().trim()) {
      this.error.set('Enter a name and say what the dataset is for.');
      return Promise.resolve();
    }
    return this.run(async () =>
      this.detail.set(await this.api.submit(this.datasetId(), this.name(), this.description())),
    );
  }

  protected decide(approve: boolean): Promise<void> {
    return this.run(async () =>
      this.detail.set(await this.api.decide(this.datasetId(), approve, this.note())),
    );
  }

  protected download(): Promise<void> {
    return this.run(() => this.api.download(this.dataset()!));
  }

  private async run(action: () => Promise<void>): Promise<void> {
    this.error.set('');
    this.busy.set(true);
    try {
      await action();
    } catch (e) {
      this.error.set(errorMessage(e));
      // Someone else acted first: show what they did.
      if (e instanceof HttpErrorResponse && e.status === 409) this.detail.reload();
    } finally {
      this.busy.set(false);
    }
  }
}
