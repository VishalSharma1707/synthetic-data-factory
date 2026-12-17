import { DatePipe, DecimalPipe, KeyValuePipe } from '@angular/common';
import { httpResource } from '@angular/common/http';
import { Component, computed, inject, input, linkedSignal, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AuthService } from '../auth.service';
import { ModelView } from '../model-view/model-view';
import { Icon } from '../ui/icon';
import { Loading } from '../ui/loading';
import {
  changedSettings,
  editColumn,
  linkOf,
  setLink,
  setPrimaryKey,
  Setting,
} from './schema-edit';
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
  imports: [DatePipe, DecimalPipe, FormsModule, Icon, KeyValuePipe, Loading, ModelView, RouterLink],
  template: `
    <p class="back"><a routerLink="/sources">All sources</a></p>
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
      @if (source.description) {
        <p>{{ source.description }}</p>
      }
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

      <section class="card flush">
        <h2>Data model</h2>
        <app-model-view [schema]="schema" />
      </section>

      @for (table of schema.tables; track table.name) {
        <section class="card flush">
          <div class="card-head">
            <h2>{{ table.name }}</h2>
            @if (table.rowCount !== null) {
              <span class="muted">{{ table.rowCount | number }} rows</span>
            }
          </div>
          <div class="scroll">
            <table>
              <thead>
                <tr class="groups">
                  <th scope="colgroup" colspan="2">What it is</th>
                  <th scope="colgroup" colspan="2">Key and link</th>
                  <th scope="colgroup" colspan="2">Values</th>
                </tr>
                <tr>
                  <th scope="col">Column</th>
                  <th scope="col">Type</th>
                  <th scope="col">Primary key</th>
                  <th scope="col">Links to</th>
                  <th scope="col">Personal</th>
                  <th scope="col">Filled by</th>
                </tr>
              </thead>
              <tbody>
                @for (c of table.columns; track c.name) {
                  @let changes = changed(table.name, c.name);
                  <tr>
                    <td class="name">
                      {{ c.name }}
                      @if (changes.length) {
                        <span class="edited">Changed</span>
                      }
                    </td>
                    @if (canEdit()) {
                      <td [class.new]="changes.includes('type')">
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
                      <td class="group" [class.new]="changes.includes('key')">
                        <input
                          type="radio"
                          [name]="'key-' + table.name"
                          [attr.aria-label]="c.name + ' is the primary key'"
                          [checked]="c.primaryKey"
                          (change)="draft.set(setPrimaryKey(schema, table.name, c.name))"
                        />
                      </td>
                      <td [class.new]="changes.includes('link')">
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
                      <td class="group" [class.new]="changes.includes('personal')">
                        <input
                          type="checkbox"
                          [attr.aria-label]="c.name + ' is personal data'"
                          [checked]="c.personal"
                          (change)="togglePersonal(table.name, c)"
                        />
                      </td>
                      <td [class.new]="changes.includes('provider')">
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
                      <td class="group">
                        @if (c.primaryKey) {
                          <span class="mark"><app-icon name="key" [size]="15" />Yes</span>
                        }
                      </td>
                      <td>
                        @if (linkOf(schema, table.name, c.name); as parent) {
                          <span class="mark"><app-icon name="link" [size]="15" />{{ parent }}</span>
                        }
                      </td>
                      <td class="group">
                        @if (c.personal) {
                          <span class="mark personal"><app-icon name="user" [size]="15" />Yes</span>
                        }
                      </td>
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
        <div class="actions save" [class.changed]="unsaved()">
          <button type="button" class="primary" [disabled]="busy() || !unsaved()" (click)="save()">
            Save changes
          </button>
          <button type="button" [disabled]="busy() || !unsaved()" (click)="draft.set(null)">
            Undo changes
          </button>
          @if (unsaved(); as count) {
            <span class="muted" role="status">
              You have unsaved changes in {{ count }} {{ count === 1 ? 'column' : 'columns' }}.
            </span>
          }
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
            <button type="button" class="danger" [disabled]="busy()" (click)="decide(false)">
              Reject
            </button>
          </div>
        </section>
      }
    } @else {
      <app-loading />
    }
  `,
  styles: `
    .name {
      font-weight: 600;
    }
    .groups th {
      padding-block: 0.4rem 0;
      box-shadow: none;
      color: var(--ink);
      font-weight: 700;
    }
    .groups th + th,
    thead tr:last-child th:nth-child(2n + 3),
    .group {
      border-left: 2px solid #d3dcf2;
    }
    /* A stripe here and a word beside the name, so that colour is not the only sign. */
    td.new {
      background: #f0e8ff;
      box-shadow: inset 0 -3px 0 var(--violet);
    }
    .edited {
      margin-left: var(--s2);
      padding: 0.05rem 0.45rem;
      border-radius: 99px;
      background: var(--violet);
      color: #fff;
      font-size: 0.72rem;
      font-weight: 650;
    }
    .mark {
      display: inline-flex;
      align-items: center;
      gap: 0.4rem;
    }
    .mark app-icon {
      color: var(--blue);
    }
    .personal app-icon {
      color: var(--violet);
    }
    .save {
      align-items: center;
      margin-bottom: var(--s5);
    }
    .save.changed {
      position: sticky;
      bottom: var(--s4);
      z-index: 2;
      padding: var(--s3) var(--s4);
      border-radius: var(--r3);
      background: linear-gradient(#fff, #eef2fd);
      box-shadow: var(--high);
    }
    @media (max-width: 640px) {
      .save.changed {
        bottom: 4.75rem;
      }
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
  /** The number of columns that differ from what is saved. */
  protected readonly unsaved = computed(
    () =>
      this.draft()?.tables.flatMap((t) =>
        t.columns.filter((c) => this.changed(t.name, c.name).length),
      ).length ?? 0,
  );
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

  protected changed(table: string, column: string): Setting[] {
    const draft = this.draft();
    if (!draft || !this.detail.hasValue()) return [];
    return changedSettings(this.detail.value().schema, draft, table, column);
  }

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
