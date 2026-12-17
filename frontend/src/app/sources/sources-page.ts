import { DatePipe } from '@angular/common';
import { httpResource } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../auth.service';
import { errorMessage, Source, SourcesApi } from './sources.api';

const EXAMPLE = JSON.stringify(
  {
    tables: [
      {
        name: 'household',
        columns: [
          { name: 'household_id', dataType: 'INTEGER', primaryKey: true },
          { name: 'state', dataType: 'TEXT', provider: 'IN_STATE' },
          { name: 'district', dataType: 'TEXT', provider: 'IN_DISTRICT' },
          { name: 'pin_code', dataType: 'TEXT', provider: 'IN_PINCODE' },
          { name: 'members', dataType: 'INTEGER', rules: { min: 1, max: 12 } },
        ],
      },
      {
        name: 'beneficiary',
        columns: [
          { name: 'beneficiary_id', dataType: 'INTEGER', primaryKey: true },
          { name: 'household_id', dataType: 'INTEGER' },
          { name: 'full_name', dataType: 'TEXT', personal: true, provider: 'IN_NAME' },
          { name: 'gender', dataType: 'CATEGORY', rules: { values: ['F', 'M', 'O'] } },
          {
            name: 'date_of_birth',
            dataType: 'DATE',
            rules: { min: '1945-01-01', max: '2008-12-31' },
          },
        ],
      },
      {
        name: 'payment',
        columns: [
          { name: 'payment_id', dataType: 'INTEGER', primaryKey: true },
          { name: 'beneficiary_id', dataType: 'INTEGER' },
          { name: 'amount', dataType: 'DECIMAL', rules: { min: 500, max: 5000 } },
          { name: 'paid_on', dataType: 'DATE', rules: { min: '2026-01-01', max: '2026-12-31' } },
        ],
      },
    ],
    relationships: [
      {
        childTable: 'beneficiary',
        childColumn: 'household_id',
        parentTable: 'household',
        parentColumn: 'household_id',
      },
      {
        childTable: 'payment',
        childColumn: 'beneficiary_id',
        parentTable: 'beneficiary',
        parentColumn: 'beneficiary_id',
      },
    ],
  },
  null,
  2,
);

@Component({
  selector: 'app-sources-page',
  imports: [DatePipe, FormsModule, RouterLink],
  template: `
    <h1>Sources</h1>

    @if (canRegister) {
      <form class="card" (ngSubmit)="register()">
        <h2>Register a source</h2>
        <fieldset>
          <legend>What do you have?</legend>
          <label class="inline">
            <input type="radio" name="kind" value="SAMPLE" [(ngModel)]="kind" /> Sample data (CSV
            files)
          </label>
          <label class="inline">
            <input type="radio" name="kind" value="SCHEMA_ONLY" [(ngModel)]="kind" /> A schema with
            rules, no data
          </label>
        </fieldset>
        <label>Name <input name="name" required maxlength="100" [(ngModel)]="name" /></label>
        <label>
          Description (optional)
          <input name="description" maxlength="1000" [(ngModel)]="description" />
        </label>
        @if (kind() === 'SAMPLE') {
          <label>
            CSV files, one per table
            <input type="file" multiple accept=".csv" (change)="choose($event)" />
          </label>
          <p class="muted">
            Use public or synthetic data only, never client data. The file name becomes the table
            name.
          </p>
        } @else {
          <label>
            Schema (JSON)
            <textarea
              name="schema"
              rows="14"
              spellcheck="false"
              [(ngModel)]="schemaText"
            ></textarea>
          </label>
        }
        @if (error()) {
          <p class="error" role="alert">{{ error() }}</p>
        }
        <button class="primary" [disabled]="busy()">
          {{ busy() ? 'Registering…' : 'Register source' }}
        </button>
      </form>
    }

    @if (sources.error()) {
      <p class="error" role="alert">
        Could not load sources. <button type="button" (click)="sources.reload()">Try again</button>
      </p>
    } @else if (sources.isLoading()) {
      <p class="muted">Loading sources…</p>
    } @else if (sources.hasValue()) {
      @if (sources.value().length) {
        <div class="scroll">
          <table>
            <thead>
              <tr>
                <th>Name</th>
                <th>Type</th>
                <th>Status</th>
                <th>Registered by</th>
                <th>Date</th>
              </tr>
            </thead>
            <tbody>
              @for (source of sources.value(); track source.id) {
                <tr>
                  <td>
                    <a [routerLink]="['/sources', source.id]">{{ source.name }}</a>
                  </td>
                  <td>{{ source.kind === 'SAMPLE' ? 'Sample data' : 'Schema only' }}</td>
                  <td>
                    <span class="badge" [class]="source.status.toLowerCase()">{{
                      source.status.toLowerCase()
                    }}</span>
                  </td>
                  <td>{{ source.createdBy }}</td>
                  <td>{{ source.createdAt | date: 'd MMM y, HH:mm' }}</td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      } @else {
        <p class="muted">No sources registered yet.</p>
      }
    }
  `,
})
export class SourcesPage {
  private readonly api = inject(SourcesApi);
  private readonly router = inject(Router);

  protected readonly canRegister = inject(AuthService).has('DATA_REQUESTER');
  protected readonly sources = httpResource<Source[]>(() => '/api/v1/sources');
  protected readonly kind = signal<Source['kind']>('SAMPLE');
  protected readonly name = signal('');
  protected readonly description = signal('');
  protected readonly schemaText = signal(EXAMPLE);
  protected readonly error = signal('');
  protected readonly busy = signal(false);
  private files: File[] = [];

  protected choose(event: Event): void {
    this.files = Array.from((event.target as HTMLInputElement).files ?? []);
  }

  protected async register(): Promise<void> {
    this.error.set('');
    if (!this.name().trim()) return this.error.set('Enter a name for this source.');
    const sample = this.kind() === 'SAMPLE';
    if (sample && !this.files.length) return this.error.set('Choose at least one CSV file.');

    let schema: unknown;
    if (!sample) {
      try {
        schema = JSON.parse(this.schemaText());
      } catch (e) {
        return this.error.set(`The schema is not valid JSON: ${(e as Error).message}`);
      }
    }
    this.busy.set(true);
    try {
      const { source } = sample
        ? await this.api.registerSample(this.name(), this.description(), this.files)
        : await this.api.registerSchema(this.name(), this.description(), schema);
      await this.router.navigate(['/sources', source.id]);
    } catch (e) {
      this.error.set(errorMessage(e));
    } finally {
      this.busy.set(false);
    }
  }
}
