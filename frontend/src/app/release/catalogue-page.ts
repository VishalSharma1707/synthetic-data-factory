import { DatePipe, DecimalPipe } from '@angular/common';
import { httpResource } from '@angular/common/http';
import { Component, computed, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Dataset } from './datasets.api';

@Component({
  selector: 'app-catalogue-page',
  imports: [DatePipe, DecimalPipe, FormsModule, RouterLink],
  template: `
    <h1>Catalogue</h1>
    <p>Synthetic datasets approved for use in testing, development and AI.</p>

    @if (datasets.error()) {
      <p class="error" role="alert">Could not load the catalogue.</p>
    } @else if (datasets.hasValue()) {
      @if (datasets.value().length) {
        <label>Search <input type="search" name="search" [(ngModel)]="search" /></label>
        @for (d of found(); track d.id) {
          <article class="card">
            <h2>
              <a [routerLink]="['/catalogue', d.jobId]">{{ d.name }}</a>
            </h2>
            <p>{{ d.description }}</p>
            <p class="muted">
              {{ d.checks.rows | number }} rows in {{ tables(d) }}. Generated from
              {{ d.mode === 'RULES' ? 'rules' : 'a model' }}. Approved by {{ d.decidedBy }} on
              {{ d.decidedAt | date: 'd MMM y' }}.
            </p>
          </article>
        } @empty {
          <p class="muted">No dataset matches “{{ search() }}”.</p>
        }
      } @else {
        <p class="muted">Nothing has been published yet.</p>
      }
    } @else {
      <p class="muted">Loading…</p>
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
