import { DatePipe, DecimalPipe } from '@angular/common';
import { httpResource } from '@angular/common/http';
import { Component, computed } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Job, totalRows } from '../generate/jobs.api';
import { StageObject } from '../studio/stage-object';
import { Loading } from '../ui/loading';
import { PageHeader } from '../ui/page-header';
import { RowLink } from '../ui/row-link';

@Component({
  selector: 'app-reports-page',
  imports: [DatePipe, DecimalPipe, Loading, PageHeader, RouterLink, RowLink, StageObject],
  template: `
    <app-page-header stage="utility" heading="Is the new data useful, and is it safe?">
      How close generated data is to the real data, and how well it protects the people in it.
    </app-page-header>

    @if (jobs.error()) {
      <p class="error" role="alert">Could not load the reports.</p>
    } @else if (jobs.hasValue()) {
      @if (reported().length) {
        <div class="card flush">
          <div class="scroll long">
            <table class="records">
              <thead>
                <tr>
                  <th scope="col">Source</th>
                  <th scope="col" class="num">Rows</th>
                  <th scope="col">Requested</th>
                </tr>
              </thead>
              <tbody>
                @for (job of reported(); track job.id) {
                  <tr appRowLink>
                    <td>
                      <a [routerLink]="['/reports', job.datasetId]">{{ job.sourceName }}</a>
                    </td>
                    <td data-label="Rows" class="num">{{ rows(job) | number }}</td>
                    <td data-label="Requested">{{ job.requestedAt | date: 'd MMM y, HH:mm' }}</td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        </div>
      } @else {
        <div class="card empty stage-utility">
          <app-stage-object subject="utility" />
          <h2>No reports yet</h2>
          <p>
            Reports are made for data learned from a sample: they compare the generated rows with
            the real ones. Data made from rules alone needs no report, because no real data went
            into it.
          </p>
          <a class="button" routerLink="/generate">Generate data</a>
        </div>
      }
    } @else {
      <app-loading />
    }
  `,
})
export class ReportsPage {
  protected readonly jobs = httpResource<Job[]>(() => '/api/v1/jobs');
  protected readonly reported = computed(() =>
    this.jobs.hasValue()
      ? this.jobs
          .value()
          .filter((job) => job.mode === 'MODEL' && job.status === 'SUCCEEDED' && job.datasetId)
      : [],
  );
  protected readonly rows = totalRows;
}
