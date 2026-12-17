import { Component, computed, input, model } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Icon } from './icon';

/** Lists longer than this get a search box and a status filter. */
export const LONG_LIST = 8;

export interface ListFilter {
  search: string;
  status: string;
}
export const NO_FILTER: ListFilter = { search: '', status: '' };

/** Keeps the rows that have every word of the search and the chosen status. */
export function filterRows<T extends { status: string }>(
  rows: T[],
  { search, status }: ListFilter,
  text: (row: T) => string,
): T[] {
  const words = search.toLowerCase().split(/\s+/);
  return rows.filter(
    (row) =>
      (!status || row.status === status) &&
      words.every((word) => text(row).toLowerCase().includes(word)),
  );
}

@Component({
  selector: 'app-list-tools',
  imports: [FormsModule, Icon],
  template: `
    <label class="find">
      <span class="sr-only">Search this list</span>
      <app-icon name="search" [size]="17" />
      <input
        type="search"
        placeholder="Search"
        [ngModel]="filter().search"
        (ngModelChange)="filter.set({ search: $event, status: filter().status })"
      />
    </label>
    <label>
      <span class="sr-only">Status</span>
      <select
        [ngModel]="filter().status"
        (ngModelChange)="filter.set({ search: filter().search, status: $event })"
      >
        <option value="">Any status</option>
        @for (status of statuses(); track status) {
          <option [value]="status">{{ status[0] + status.slice(1).toLowerCase() }}</option>
        }
      </select>
    </label>
    <span class="muted" role="status">{{ shown() }} of {{ rows().length }}</span>
  `,
  styles: `
    :host {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--s2) var(--s3);
      font-size: var(--small);
    }
    label {
      position: relative;
      margin: 0;
    }
    app-icon {
      position: absolute;
      top: 10px;
      left: 0.7rem;
      color: var(--ink-2);
    }
    .find input {
      width: 14rem;
      margin: 0;
      padding-left: 2.2rem;
    }
    select {
      margin: 0;
    }
    input,
    select {
      min-height: 38px;
      font-size: 0.875rem;
    }
  `,
})
export class ListTools {
  readonly rows = input.required<{ status: string }[]>();
  readonly shown = input.required<number>();
  readonly filter = model.required<ListFilter>();
  protected readonly statuses = computed(() => [...new Set(this.rows().map((r) => r.status))]);
}
