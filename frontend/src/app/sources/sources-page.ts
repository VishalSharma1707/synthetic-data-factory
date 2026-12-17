import { DatePipe } from '@angular/common';
import { httpResource } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../auth.service';
import { Icon } from '../ui/icon';
import { filterRows, ListTools, LONG_LIST, NO_FILTER } from '../ui/list-tools';
import { Loading } from '../ui/loading';
import { PageHeader } from '../ui/page-header';
import { RowLink } from '../ui/row-link';
import { StageObject } from '../studio/stage-object';
import { EXAMPLE } from './example';
import { FileDrop } from './file-drop';
import { countTables } from './schema-edit';
import { errorMessage, Source, SourcesApi } from './sources.api';

@Component({
  selector: 'app-sources-page',
  imports: [
    DatePipe,
    FileDrop,
    FormsModule,
    Icon,
    ListTools,
    Loading,
    PageHeader,
    RouterLink,
    RowLink,
    StageObject,
  ],
  templateUrl: './sources-page.html',
  styles: `
    .kinds {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 16rem), 1fr));
      gap: var(--s4);
    }
    .kinds label {
      display: grid;
      grid-template-columns: auto minmax(0, 1fr) auto;
      gap: var(--s3);
      margin: 0;
      padding: var(--s4);
      border-radius: var(--r2);
      background: var(--raised-face);
      box-shadow: var(--raised);
      color: var(--ink-2);
      font-weight: 400;
      cursor: pointer;
    }
    .kinds label:hover {
      box-shadow: var(--high);
    }
    .kinds label:has(:checked) {
      background: linear-gradient(#f3f7ff, var(--accent-wash));
      box-shadow:
        inset 0 0 0 2px var(--accent),
        inset 0 3px 8px rgb(24 42 120 / 14%);
    }
    .kinds label:has(:focus-visible) {
      outline: 3px solid var(--blue);
      outline-offset: 3px;
    }
    .kinds strong {
      display: block;
      margin-bottom: 0.15rem;
      color: var(--ink);
      font-size: 1rem;
      font-weight: 650;
    }
    .kinds app-icon {
      color: var(--accent);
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
  /** What would be registered, for the summary. */
  protected readonly contents = computed(() => {
    if (this.kind() === 'SAMPLE') return this.files().length || 'No files yet';
    return countTables(this.schemaText()) ?? 'The schema is not valid JSON yet';
  });

  protected readonly longList = LONG_LIST;
  protected readonly filter = signal(NO_FILTER);
  protected readonly found = computed(() =>
    this.sources.hasValue()
      ? filterRows(this.sources.value(), this.filter(), (s) => `${s.name} ${s.createdBy}`)
      : [],
  );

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
