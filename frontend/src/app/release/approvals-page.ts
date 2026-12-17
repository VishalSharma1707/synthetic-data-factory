import { DatePipe, DecimalPipe } from '@angular/common';
import { httpResource } from '@angular/common/http';
import { Component, computed } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Source } from '../sources/sources.api';
import { Dataset } from './datasets.api';

@Component({
  selector: 'app-approvals-page',
  imports: [DatePipe, DecimalPipe, RouterLink],
  template: `
    <h1>Approvals</h1>

    <section class="card">
      <h2>Datasets waiting for a Privacy Officer</h2>
      @if (datasets.error()) {
        <p class="error" role="alert">Could not load datasets.</p>
      } @else if (datasets.hasValue()) {
        @if (datasets.value().length) {
          <div class="scroll">
            <table>
              <thead>
                <tr>
                  <th>Dataset</th>
                  <th>Rows</th>
                  <th>Requested by</th>
                  <th>Submitted</th>
                </tr>
              </thead>
              <tbody>
                @for (d of datasets.value(); track d.id) {
                  <tr>
                    <td>
                      <a [routerLink]="['/approvals', d.jobId]">{{ d.name }}</a>
                    </td>
                    <td>{{ d.checks.rows | number }}</td>
                    <td>{{ d.createdBy }}</td>
                    <td>{{ d.submittedAt | date: 'd MMM y, HH:mm' }}</td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        } @else {
          <p class="muted">No datasets are waiting.</p>
        }
      }
    </section>

    <section class="card">
      <h2>Sources waiting for a Data Owner</h2>
      @if (sources.error()) {
        <p class="error" role="alert">Could not load sources.</p>
      } @else if (sources.hasValue()) {
        @if (pending().length) {
          <ul class="links">
            @for (s of pending(); track s.id) {
              <li>
                <a [routerLink]="['/sources', s.id]">{{ s.name }}</a> from {{ s.createdBy }}
              </li>
            }
          </ul>
        } @else {
          <p class="muted">No sources are waiting.</p>
        }
      }
    </section>
  `,
})
export class ApprovalsPage {
  protected readonly datasets = httpResource<Dataset[]>(() => '/api/v1/datasets?status=SUBMITTED');
  protected readonly sources = httpResource<Source[]>(() => '/api/v1/sources');
  protected readonly pending = computed(() =>
    this.sources.hasValue() ? this.sources.value().filter((s) => s.status === 'PENDING') : [],
  );
}
