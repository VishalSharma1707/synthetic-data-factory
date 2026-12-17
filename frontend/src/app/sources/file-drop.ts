import { Component, model, signal } from '@angular/core';
import { StageObject } from '../studio/stage-object';
import { Icon } from '../ui/icon';

/** Choose CSV files with the keyboard or a click, or drop them here. */
@Component({
  selector: 'app-file-drop',
  imports: [Icon, StageObject],
  template: `
    <label
      [class.over]="over()"
      (dragover)="$event.preventDefault(); over.set(true)"
      (dragleave)="over.set(false)"
      (drop)="drop($event)"
    >
      CSV files, one per table
      <span class="area">
        <app-stage-object subject="register" />
        <span class="words">
          <app-icon name="upload" [size]="20" />
          Drop files here or <span class="browse">choose files</span>
        </span>
      </span>
      <input class="sr-only" type="file" multiple accept=".csv" (change)="choose($event)" />
    </label>
    @if (refused(); as names) {
      <p class="warning" role="alert">Only CSV files can be used. Left out: {{ names }}.</p>
    }
    @if (files().length) {
      <ul aria-label="Chosen files">
        @for (file of files(); track file) {
          <li>
            <app-icon name="file" [size]="18" />
            <span class="name">{{ file.name }}</span>
            <span class="muted">{{ size(file.size) }}</span>
            <button type="button" [attr.aria-label]="'Remove ' + file.name" (click)="remove(file)">
              <app-icon name="clear" [size]="14" />
            </button>
          </li>
        }
      </ul>
    }
  `,
  styles: `
    :host {
      display: block;
      margin-bottom: var(--s4);
    }
    label {
      position: relative;
      margin: 0;
    }
    .area {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: center;
      gap: 0 var(--s5);
      margin-top: 0.35rem;
      padding: var(--s3) var(--s4);
      border: 1.5px dashed var(--line-strong);
      border-radius: var(--r2);
      background: #f4f7ff;
      box-shadow: inset 0 3px 8px rgb(24 42 120 / 12%);
      color: var(--ink-2);
      font-weight: 400;
      text-align: center;
      cursor: pointer;
      transition:
        background-color 0.15s,
        border-color 0.15s;
    }
    app-stage-object {
      width: 100px;
      height: 66px;
    }
    app-icon {
      color: var(--blue);
    }
    .words app-icon {
      vertical-align: -4px;
    }
    .browse {
      color: var(--blue);
      font-weight: 600;
      text-decoration: underline;
      text-underline-offset: 0.2em;
    }
    label:hover .area,
    .over .area {
      border-color: var(--blue);
      background: var(--blue-wash);
    }
    .over .area {
      border-style: solid;
    }
    label:has(:focus-visible) .area {
      outline: 3px solid var(--blue);
      outline-offset: 2px;
    }
    .warning {
      margin: var(--s3) 0 0;
    }
    ul {
      display: grid;
      gap: var(--s2);
      margin: var(--s3) 0 0;
      padding: 0;
      list-style: none;
    }
    li {
      display: flex;
      align-items: center;
      gap: var(--s2);
      max-width: none;
      padding: 0.3rem 0.35rem 0.3rem 0.75rem;
      border-radius: var(--r2);
      background: var(--raised-face);
      box-shadow: var(--e1);
      font-size: 0.875rem;
    }
    .name {
      flex: 1;
      min-width: 0;
      font-weight: 600;
      overflow-wrap: anywhere;
    }
    button {
      width: 32px;
      min-height: 32px;
      padding: 0;
      border-color: transparent;
      background: none;
      box-shadow: none;
    }
    button app-icon {
      color: var(--ink-2);
    }
  `,
})
export class FileDrop {
  readonly files = model.required<File[]>();
  protected readonly over = signal(false);
  protected readonly refused = signal('');

  protected choose(event: Event): void {
    const field = event.target as HTMLInputElement;
    this.take(Array.from(field.files ?? []));
    // So that a removed file can be chosen again.
    field.value = '';
  }

  protected drop(event: DragEvent): void {
    event.preventDefault();
    this.over.set(false);
    this.take(Array.from(event.dataTransfer?.files ?? []));
  }

  /** A new choice replaces the old one. */
  private take(files: File[]): void {
    if (!files.length) return;
    const isCsv = (file: File) => file.name.toLowerCase().endsWith('.csv');
    const others = files.filter((file) => !isCsv(file));
    this.refused.set(others.map((file) => file.name).join(', '));
    if (others.length < files.length) this.files.set(files.filter(isCsv));
  }

  protected remove(file: File): void {
    this.files.update((files) => files.filter((other) => other !== file));
  }

  protected size(bytes: number): string {
    if (bytes < 1000) return `${bytes} bytes`;
    if (bytes < 1_000_000) return `${(bytes / 1000).toFixed(1)} kB`;
    return `${(bytes / 1_000_000).toFixed(1)} MB`;
  }
}
