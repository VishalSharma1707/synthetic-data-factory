import { DatePipe, DecimalPipe } from '@angular/common';
import { httpResource } from '@angular/common/http';
import { Component, computed, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Icon } from '../ui/icon';
import { Loading } from '../ui/loading';
import { PageHeader } from '../ui/page-header';
import { Tilt } from '../ui/tilt';
import { StageObject } from '../studio/stage-object';
import { Dataset } from './datasets.api';

@Component({
  selector: 'app-catalogue-page',
  imports: [
    DatePipe,
    DecimalPipe,
    FormsModule,
    Icon,
    Loading,
    PageHeader,
    RouterLink,
    StageObject,
    Tilt,
  ],
  template: `
    <app-page-header stage="publish" heading="Ready to use">
      Synthetic datasets approved for use in testing, development and AI.
    </app-page-header>

    @if (datasets.error()) {
      <p class="error" role="alert">Could not load the catalogue.</p>
    } @else if (datasets.hasValue()) {
      @if (datasets.value().length) {
        <label class="search">
          Search
          <input type="search" name="search" [(ngModel)]="search" />
          <app-icon name="search" [size]="18" />
        </label>
        <div class="grid">
          @for (d of found(); track d.id) {
            <article class="card" appTilt>
              <h2>
                <a [routerLink]="['/catalogue', d.jobId]">{{ d.name }}</a>
              </h2>
              <p>{{ d.description }}</p>
              <dl>
                <div>
                  <dt>Rows</dt>
                  <dd>{{ d.checks.rows | number }}</dd>
                </div>
                <div>
                  <dt>Tables</dt>
                  <dd>{{ tables(d) }}</dd>
                </div>
                <div>
                  <dt>Generated from</dt>
                  <dd>{{ d.mode === 'RULES' ? 'Rules' : 'A model' }}</dd>
                </div>
                <div>
                  <dt>Approved by</dt>
                  <dd>{{ d.decidedBy }} on {{ d.decidedAt | date: 'd MMM y' }}</dd>
                </div>
              </dl>
            </article>
          } @empty {
            <div class="card empty">
              <app-icon name="search" [size]="26" />
              <p>No dataset matches “{{ search() }}”.</p>
            </div>
          }
        </div>
      } @else {
        <div class="card empty">
          <app-stage-object class="stage-publish" subject="publish" />
          <h2>Nothing has been published yet.</h2>
          <p>A dataset appears here once a Privacy Officer approves it.</p>
        </div>
      }
    } @else {
      <app-loading />
    }
  `,
  styles: `
    .search {
      position: relative;
      max-width: 26rem;
    }
    .search input {
      padding-left: 2.5rem;
    }
    .search app-icon {
      position: absolute;
      bottom: 11px;
      left: 0.8rem;
      color: var(--ink-2);
      pointer-events: none;
    }
    .grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(min(100%, 21rem), 1fr));
      gap: var(--s4);
    }
    .grid > .empty {
      grid-column: 1 / -1;
    }
    article {
      position: relative;
      display: flex;
      flex-direction: column;
      margin: 0;
    }
    h2 {
      margin-bottom: var(--s2);
    }
    h2 a {
      color: inherit;
      text-decoration: none;
    }
    h2 a::after {
      content: '';
      position: absolute;
      inset: 0;
      border-radius: var(--r3);
    }
    article:hover h2 a {
      color: var(--blue);
    }
    dl {
      margin: auto 0 0;
      padding-top: var(--s3);
      border-top: 1px solid var(--line);
      font-size: 0.875rem;
    }
    dl div {
      display: grid;
      grid-template-columns: 8rem minmax(0, 1fr);
      padding: 0.15rem 0;
    }
    dt {
      color: var(--ink-2);
    }
    dd {
      margin: 0;
      overflow-wrap: anywhere;
    }
  `,
})
export class CataloguePage {
  protected readonly datasets = httpResource<Dataset[]>(() => '/api/v1/datasets');
  protected readonly search = signal('');
  protected readonly found = computed(() => {
    const words = this.search().toLowerCase().split(/\s+/);
    if (!this.datasets.hasValue()) return [];
    return this.datasets.value().filter((d) => {
      const text = `${d.name} ${d.description} ${this.tables(d)}`.toLowerCase();
      return words.every((word) => text.includes(word));
    });
  });

  protected tables(dataset: Dataset): string {
    return Object.keys(dataset.rowCounts).sort().join(', ');
  }
}
