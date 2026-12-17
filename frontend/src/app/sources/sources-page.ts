import { DatePipe } from '@angular/common';
import { httpResource } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../auth.service';
import { Icon } from '../ui/icon';
import { Loading } from '../ui/loading';
import { EXAMPLE } from './example';
import { FileDrop } from './file-drop';
import { errorMessage, Source, SourcesApi } from './sources.api';

@Component({
  selector: 'app-sources-page',
  imports: [DatePipe, FileDrop, FormsModule, Icon, Loading, RouterLink],
  template: `
    @if (canRegister) {
      <form class="card" (ngSubmit)="register()">
        <h2>Register a source</h2>
        <fieldset class="kinds">
          <legend>What do you have?</legend>
          <label>
            <input type="radio" name="kind" value="SAMPLE" [(ngModel)]="kind" />
            <span>
              <strong>Sample data (CSV files)</strong>
              The engine learns the patterns from your rows.
            </span>
          </label>
          <label>
            <input type="radio" name="kind" value="SCHEMA_ONLY" [(ngModel)]="kind" />
            <span>
              <strong>A schema with rules, no data</strong>
              You describe the tables, and rows are made from the rules.
            </span>
          </label>
        </fieldset>
        <div class="two">
          <div>
            <label>Name <input name="name" required maxlength="100" [(ngModel)]="name" /></label>
            <label>
              Description (optional)
              <input name="description" maxlength="1000" [(ngModel)]="description" />
            </label>
          </div>
          <div>
            @if (kind() === 'SAMPLE') {
              <app-file-drop [(files)]="files" />
              <p class="hint">
                Use public or synthetic data only, never client data. The file name becomes the
                table name.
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
          </div>
        </div>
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
      <app-loading label="Loading sources…" />
    } @else if (sources.hasValue()) {
      @if (sources.value().length) {
        <div class="card flush">
          <h2>All sources</h2>
          <div class="scroll">
            <table class="records">
              <thead>
                <tr>
                  <th scope="col">Name</th>
                  <th scope="col">Type</th>
                  <th scope="col">Status</th>
                  <th scope="col">Registered by</th>
                  <th scope="col">Date</th>
                </tr>
              </thead>
              <tbody>
                @for (source of sources.value(); track source.id) {
                  <tr>
                    <td>
                      <a [routerLink]="['/sources', source.id]">{{ source.name }}</a>
                    </td>
                    <td data-label="Type">
                      {{ source.kind === 'SAMPLE' ? 'Sample data' : 'Schema only' }}
                    </td>
                    <td data-label="Status">
                      <span class="badge" [class]="source.status.toLowerCase()">{{
                        source.status.toLowerCase()
                      }}</span>
                    </td>
                    <td data-label="Registered by">{{ source.createdBy }}</td>
                    <td data-label="Date">{{ source.createdAt | date: 'd MMM y, HH:mm' }}</td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        </div>
      } @else {
        <div class="card empty">
          <app-icon name="sources" [size]="26" />
          <h2>No sources registered yet.</h2>
          <p>
            A source describes your tables and the links between them. Everything else starts here.
          </p>
        </div>
      }
    }
  `,
  styles: `
    .kinds {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 17rem), 1fr));
      gap: 0 var(--s4);
    }
    .kinds label {
      display: flex;
      gap: var(--s3);
      margin-bottom: var(--s2);
      padding: var(--s3) var(--s4);
      border: 1px solid var(--line-strong);
      border-radius: var(--r2);
      color: var(--ink-2);
      font-weight: 400;
      cursor: pointer;
    }
    .kinds label:hover {
      border-color: var(--blue);
    }
    .kinds label:has(:checked) {
      border-color: var(--blue);
      background: var(--blue-wash);
      box-shadow: inset 0 0 0 1px var(--blue);
    }
    .kinds strong {
      display: block;
      color: var(--ink);
      font-weight: 600;
    }
    .two {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 22rem), 1fr));
      gap: 0 var(--s5);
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
  protected readonly schemaText = signal(JSON.stringify(EXAMPLE, null, 2));
  protected readonly error = signal('');
  protected readonly busy = signal(false);
  protected readonly files = signal<File[]>([]);

  protected async register(): Promise<void> {
    this.error.set('');
    if (!this.name().trim()) return this.error.set('Enter a name for this source.');
    const sample = this.kind() === 'SAMPLE';
    if (sample && !this.files().length) return this.error.set('Choose at least one CSV file.');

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
        ? await this.api.registerSample(this.name(), this.description(), this.files())
        : await this.api.registerSchema(this.name(), this.description(), schema);
      await this.router.navigate(['/sources', source.id]);
    } catch (e) {
      this.error.set(errorMessage(e));
    } finally {
      this.busy.set(false);
    }
  }
}
