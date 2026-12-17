import { Component, input } from '@angular/core';
import { StageObject } from '../studio/stage-object';
import { Stage } from '../studio/stages';

/** The band on top of a section: what it is for, and the object of its stage. */
@Component({
  selector: 'app-page-header',
  imports: [StageObject],
  template: `
    <div>
      <p class="title">{{ heading() }}</p>
      <p class="more"><ng-content /></p>
    </div>
    <app-stage-object [subject]="stage()" [animated]="true" />
  `,
  styles: `
    :host {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--s5);
      height: 100px;
      margin-bottom: var(--s5);
      padding: 0 var(--s6);
      border-radius: var(--r3);
      background:
        radial-gradient(60% 160% at 88% 50%, #fff, transparent 70%),
        linear-gradient(100deg, #fff 20%, var(--accent-wash));
      box-shadow: var(--raised);
    }
    div {
      min-width: 0;
    }
    .title {
      margin: 0 0 var(--s1);
      color: var(--accent);
      font-size: 1.375rem;
      font-weight: 700;
      letter-spacing: -0.02em;
      line-height: 1.25;
    }
    .more {
      margin: 0;
      color: var(--ink-2);
    }
    app-stage-object {
      width: 150px;
      height: 88px;
    }
    @media (max-width: 800px) {
      app-stage-object {
        width: 116px;
        height: 78px;
      }
    }
    @media (max-width: 640px) {
      :host {
        height: auto;
        padding: var(--s4);
      }
      .title {
        font-size: 1.125rem;
      }
      app-stage-object {
        display: none;
      }
    }
  `,
  host: { '[class]': "'stage-' + stage()" },
})
export class PageHeader {
  readonly stage = input.required<Stage>();
  readonly heading = input.required<string>();
}
