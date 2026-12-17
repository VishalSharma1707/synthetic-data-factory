import { DatePipe, DecimalPipe, KeyValuePipe } from '@angular/common';
import { httpResource } from '@angular/common/http';
import { Component, computed, inject, input, linkedSignal, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AuthService } from '../auth.service';
import { editColumn, linkOf, setLink, setPrimaryKey } from './schema-edit';
import {
  Column,
  DATA_TYPES,
  errorMessage,
  Provider,
  PROVIDERS,
  Schema,
  SourceDetail,
  SourcesApi,
} from './sources.api';

@Component({
  selector: 'app-source-detail',
  imports: [DatePipe, DecimalPipe, FormsModule, KeyValuePipe, RouterLink],
  template: `
    <p><a routerLink="/sources">All sources</a></p>
    @if (detail.error()) {
      <p class="error" role="alert">Could not load this source.</p>
    } @else if (detail.hasValue() && schema(); as schema) {
      @let source = detail.value().source;
      <h1>
        {{ source.name }}
        <span class="badge" [class]="source.status.toLowerCase()">{{
          source.status.toLowerCase()
        }}</span>
      </h1>
      <p>{{ source.description }}</p>
      <p class="muted">
        Registered by {{ source.createdBy }} on {{ source.createdAt | date: 'd MMM y, HH:mm' }}.
        @if (source.decidedBy) {
          {{ source.status === 'APPROVED' ? 'Approved' : 'Rejected' }} by {{ source.decidedBy }} on
          {{ source.decidedAt | date: 'd MMM y, HH:mm' }}.
          @if (source.decisionNote) {
            Note: {{ source.decisionNote }}
          }
        }
      </p>

      @for (warning of source.warnings; track warning) {
        <p class="warning">{{ warning }}</p>
      }

      <section class="card">
        <h2>Links between tables</h2>
        @if (schema.relationships.length) {
          <ul class="links">
            @for (r of schema.relationships; track r.childTable + '.' + r.childColumn) {
              <li>
                {{ r.childTable }}.{{ r.childColumn }} → {{ r.parentTable }}.{{ r.parentColumn }}
              </li>
            }
          </ul>
        } @else {
          <p class="muted">No links.</p>
        }
      </section>

      @for (table of schema.tables; track table.name) {
        <section class="card">
          <h2>
            {{ table.name }}
            @if (table.rowCount !== null) {
              <span class="muted">({{ table.rowCount | number }} rows)</span>
            }
          </h2>
          <div class="scroll">
            <table>
              <thead>
                <tr>
                  <th>Column</th>
                  <th>Type</th>
                  <th>Primary key</th>
                  <th>Links to</th>
                  <th>Personal</th>
                  <th>Filled by</th>
                </tr>
              </thead>
              <tbody>
                @for (c of table.columns; track c.name) {
                  <tr>
                    <td>{{ c.name }}</td>
                    @if (canEdit()) {
                      <td>
                        <select
                          [attr.aria-label]="'Type of ' + c.name"
                          [ngModel]="c.dataType"
                          (ngModelChange)="edit(table.name, c.name, { dataType: $event })"
                        >
                          @for (type of types; track type) {
                            <option [value]="type">{{ type.toLowerCase() }}</option>
                          }
                        </select>
                      </td>
                      <td>
                        <input
                          type="radio"
                          [name]="'key-' + table.name"
                          [attr.aria-label]="c.name + ' is the primary key'"
                          [checked]="c.primaryKey"
                          (change)="draft.set(setPrimaryKey(schema, table.name, c.name))"
                        />
                      </td>
                      <td>
                        <select
                          [attr.aria-label]="c.name + ' links to'"
                          [ngModel]="linkOf(schema, table.name, c.name)"
                          (ngModelChange)="draft.set(setLink(schema, table.name, c.name, $event))"
                        >
                          <option value="">nothing</option>
                          @for (parent of schema.tables; track parent.name) {
                            @if (
                              hasOtherKey(parent.columns, parent.name === table.name ? c.name : '')
                            ) {
                              <option [value]="parent.name">{{ parent.name }}</option>
                            }
                          }
                        </select>
                      </td>
                      <td>
                        <input
                          type="checkbox"
                          [attr.aria-label]="c.name + ' is personal data'"
                          [checked]="c.personal"
                          (change)="togglePersonal(table.name, c)"
                        />
                      </td>
                      <td>
                        @if (c.personal) {
                          <select
                            [attr.aria-label]="c.name + ' is filled by'"
                            [ngModel]="c.provider"
                            (ngModelChange)="edit(table.name, c.name, { provider: $event })"
                          >
                            @for (p of providers | keyvalue; track p.key) {
                              <option [value]="p.key">{{ p.value }}</option>
                            }
                          </select>
                        } @else {
                          {{ filledBy(schema, table.name, c) }}
                        }
                      </td>
                    } @else {
                      <td>{{ c.dataType.toLowerCase() }}</td>
                      <td>{{ c.primaryKey ? 'Yes' : '' }}</td>
                      <td>{{ linkOf(schema, table.name, c.name) }}</td>
                      <td>{{ c.personal ? 'Yes' : '' }}</td>
                      <td>{{ filledBy(schema, table.name, c) }}</td>
                    }
                  </tr>
                }
              </tbody>
            </table>
          </div>
        </section>
      }

      @if (error()) {
        <p class="error" role="alert">{{ error() }}</p>
      }
      @if (canEdit()) {
        <div class="actions">
          <button type="button" class="primary" [disabled]="busy() || !changed()" (click)="save()">
            Save changes
          </button>
          <button type="button" [disabled]="busy() || !changed()" (click)="draft.set(null)">
            Undo changes
          </button>
        </div>
      }
      @if (canDecide()) {
        <section class="card">
          <h2>Decide on this source</h2>
          <label>
            Note (required to reject)
            <input name="note" maxlength="1000" [(ngModel)]="note" />
          </label>
          <div class="actions">
            <button type="button" class="primary" [disabled]="busy()" (click)="decide(true)">
              Approve
            </button>
            <button type="button" [disabled]="busy()" (click)="decide(false)">Reject</button>
          </div>
        </section>
      }
    } @else {
      <p class="muted">Loading…</p>
    }
  `,
})
export class SourceDetailPage {
  readonly id = input.required<string>();

  private readonly api = inject(SourcesApi);
  private readonly auth = inject(AuthService);

  protected readonly types = DATA_TYPES;
  protected readonly providers = PROVIDERS;
  protected readonly setPrimaryKey = setPrimaryKey;
  protected readonly setLink = setLink;
  protected readonly linkOf = linkOf;

  protected readonly detail = httpResource<SourceDetail>(() => `/api/v1/sources/${this.id()}`);
  /** Unsaved edits; null when there are none. Reset whenever the saved source changes. */
  protected readonly draft = linkedSignal<SourceDetail | undefined, Schema | null>({
    source: () => (this.detail.hasValue() ? this.detail.value() : undefined),
    computation: () => null,
  });
  protected readonly changed = computed(() => this.draft() !== null);
  protected readonly schema = computed(
    () => this.draft() ?? (this.detail.hasValue() ? this.detail.value().schema : null),
  );
  private readonly pending = computed(
    () => this.detail.hasValue() && this.detail.value().source.status === 'PENDING',
  );
  private readonly mine = computed(
    () => this.detail.hasValue() && this.detail.value().source.createdBy === this.auth.username,
  );
  protected readonly canEdit = computed(
    () => this.pending() && this.mine() && this.auth.has('DATA_REQUESTER'),
  );
  protected readonly canDecide = computed(
    () => this.pending() && !this.mine() && this.auth.has('DATA_OWNER'),
  );
  protected readonly note = signal('');
  protected readonly error = signal('');
  protected readonly busy = signal(false);

  protected edit(table: string, column: string, change: Partial<Column>): void {
    this.draft.set(editColumn(this.schema()!, table, column, change));
  }

  protected togglePersonal(table: string, column: Column): void {
    const provider: Provider | null = column.personal ? null : 'MASK';
    this.edit(table, column.name, { personal: !column.personal, provider });
  }

  protected hasOtherKey(columns: Column[], self: string): boolean {
    return columns.some((c) => c.primaryKey && c.name !== self);
  }

  protected filledBy(schema: Schema, table: string, column: Column): string {
    if (column.primaryKey) return 'New key';
    if (linkOf(schema, table, column.name)) return 'Key from linked table';
    if (column.provider) return PROVIDERS[column.provider];
    return this.detail.value()?.source.kind === 'SAMPLE' ? 'Learned from sample' : 'Rules';
  }

  protected save(): Promise<void> {
    return this.run(() => this.api.updateSchema(this.id(), this.schema()!));
  }

  protected decide(approve: boolean): Promise<void> {
    return this.run(() => this.api.decide(this.id(), approve, this.note()));
  }

  private async run(action: () => Promise<SourceDetail>): Promise<void> {
    this.error.set('');
    this.busy.set(true);
    try {
      this.detail.set(await action());
    } catch (e) {
      this.error.set(errorMessage(e));
    } finally {
      this.busy.set(false);
    }
  }
}
