import { Component, input } from '@angular/core';

/** Stands in for a screen that is not built yet. Replace per route as each one lands. */
@Component({
  selector: 'app-placeholder',
  template: `<h1>{{ heading() }}</h1>
    <p>{{ summary() }}</p>
    <p class="muted">Not built yet.</p>`,
})
export class Placeholder {
  readonly heading = input.required<string>();
  readonly summary = input.required<string>();
}
