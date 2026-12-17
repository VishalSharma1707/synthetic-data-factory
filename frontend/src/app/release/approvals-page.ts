import { DatePipe, DecimalPipe } from '@angular/common';
import { httpResource } from '@angular/common/http';
import { Component, computed } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Source } from '../sources/sources.api';
import { StageObject } from '../studio/stage-object';
import { Loading } from '../ui/loading';
import { PageHeader } from '../ui/page-header';
import { RowLink } from '../ui/row-link';
import { Dataset } from './datasets.api';

@Component({
  selector: 'app-approvals-page',
  imports: [DatePipe, DecimalPipe, Loading, PageHeader, RouterLink, RowLink, StageObject],
  template: `
    <app-page-header stage="privacy" heading="Somebody else always decides">
      A Data Owner approves sources, and a Privacy Officer approves datasets. Nobody approves their
      own work.
    </app-page-header>

    <section class="card flush">
      <h2>Datasets waiting for a Privacy Officer</h2>
      @if (datasets.error()) {
        <p class="error in" role="alert">Could not load datasets.</p>
      } @else if (datasets.hasValue()) {
        @if (datasets.value().length) {
          <div class="scroll">
            <table class="records">
              <thead>
                <tr>
                  <th scope="col">Dataset</th>
                  <th scope="col" class="num">Rows</th>
                  <th scope="col">Requested by</th>
                  <th scope="col">Submitted</th>
                </tr>
              </thead>
              <tbody>
                @for (d of datasets.value(); track d.id) {
                  <tr appRowLink>
                    <td>
                      <a [routerLink]="['/approvals', d.jobId]">{{ d.name }}</a>
                    </td>
                    <td data-label="Rows" class="num">{{ d.checks.rows | number }}</td>
                    <td data-label="Requested by">{{ d.createdBy }}</td>
                    <td data-label="Submitted">{{ d.submittedAt | date: 'd MMM y, HH:mm' }}</td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        } @else {
          <div class="empty">
            <app-stage-object class="stage-privacy" subject="privacy" />
            <p>No datasets are waiting.</p>
          </div>
        }
      } @else {
        <app-loading class="plain" label="Loading datasets…" />
      }
    </section>

    <section class="card flush">
      <h2>Sources waiting for a Data Owner</h2>
      @if (sources.error()) {
        <p class="error in" role="alert">Could not load sources.</p>
      } @else if (sources.hasValue()) {
        @if (pending().length) {
          <div class="scroll">
            <table class="records">
              <thead>
                <tr>
                  <th scope="col">Source</th>
                  <th scope="col">Registered by</th>
                  <th scope="col">Registered</th>
                </tr>
              </thead>
              <tbody>
                @for (s of pending(); track s.id) {
                  <tr appRowLink>
                    <td>
                      <a [routerLink]="['/sources', s.id]">{{ s.name }}</a>
                    </td>
                    <td data-label="Registered by">{{ s.createdBy }}</td>
                    <td data-label="Registered">{{ s.createdAt | date: 'd MMM y, HH:mm' }}</td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        } @else {
          <div class="empty">
            <app-stage-object class="stage-register" subject="register" />
            <p>No sources are waiting.</p>
          </div>
        }
      } @else {
        <app-loading class="plain" label="Loading sources…" />
      }
    </section>
  `,
  styles: `
    .in {
      margin: 0 var(--s4) var(--s4);
    }
    .plain {
      margin: 0;
      background: none;
      box-shadow: none;
    }
    .empty {
      border-top: 1px solid var(--line);
    }
  `,
})
export class ApprovalsPage {
  protected readonly datasets = httpResource<Dataset[]>(() => '/api/v1/datasets?status=SUBMITTED');
  protected readonly sources = httpResource<Source[]>(() => '/api/v1/sources');
  protected readonly pending = computed(() =>
    this.sources.hasValue() ? this.sources.value().filter((s) => s.status === 'PENDING') : [],
  );
}
