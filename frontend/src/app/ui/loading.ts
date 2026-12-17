import { Component, input } from '@angular/core';

/** Grey placeholder lines; screen readers get the words. */
@Component({
  selector: 'app-loading',
  template: `
    <p class="sr-only" role="status">{{ label() }}</p>
    @for (row of [1, 2, 3, 4]; track row) {
      <div aria-hidden="true"></div>
    }
  `,
  styles: `
    :host {
      display: grid;
      gap: 1rem;
      padding: 1.5rem;
      margin-bottom: 1.5rem;
      border: 1px solid var(--line);
      border-radius: var(--r3);
      background: var(--surface);
    }
    div {
      width: 92%;
      height: 14px;
      border-radius: 7px;
      background: linear-gradient(90deg, #e8ecf6 25%, #f5f7fc 45%, #e8ecf6 65%) 0 0 / 300% 100%;
      animation: pass 1.6s linear infinite;
    }
    div:nth-of-type(1) {
      width: 34%;
      height: 18px;
    }
    div:nth-of-type(3) {
      width: 78%;
    }
    div:nth-of-type(4) {
      width: 61%;
    }
    @keyframes pass {
      from {
        background-position: 100% 0;
      }
      to {
        background-position: 0 0;
      }
    }
  `,
})
export class Loading {
  readonly label = input('Loading…');
}
