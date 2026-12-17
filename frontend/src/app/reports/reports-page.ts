import { DatePipe, DecimalPipe } from '@angular/common';
import { httpResource } from '@angular/common/http';
import { Component, computed } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Job, totalRows } from '../generate/jobs.api';

@Component({
  selector: 'app-reports-page',
  imports: [DatePipe, DecimalPipe, RouterLink],
  template: `
    <h1>Reports</h1>
    <p>How close generated data is to the real data, and how well it protects the people in it.</p>

    @if (jobs.error()) {
      <p class="error" role="alert">Could not load the reports.</p>
    } @else if (jobs.hasValue()) {
      @if (reported().length) {
        <div class="card scroll">
          <table>
            <thead>
              <tr>
                <th scope="col">Source</th>
                <th scope="col">Rows</th>
                <th scope="col">Requested</th>
              </tr>
            </thead>
            <tbody>
              @for (job of reported(); track job.id) {
                <tr>
                  <td>
                    <a [routerLink]="['/reports', job.datasetId]">{{ job.sourceName }}</a>
                  </td>
                  <td>{{ rows(job) | number }}</td>
                  <td>{{ job.requestedAt | date: 'd MMM y, HH:mm' }}</td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      } @else {
        <div class="card">
          <h2>No reports yet</h2>
          <p>
            Reports are made for data learned from a sample: they compare the generated rows with
            the real ones. Data made from rules alone needs no report, because no real data went
            into it.
          </p>
          <a routerLink="/generate">Generate data</a>
        </div>
      }
    } @else {
      <p class="muted">Loading…</p>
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
