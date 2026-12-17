import { Component, input } from '@angular/core';

const ICONS = {
  home: 'M3.5 10.5 12 3.5l8.5 7M5.5 9v11h13V9M9.5 20v-6h5v6',
  sources:
    'M4 6c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3Zm0 0v6c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6',
  generate: 'm12 2.8 8 4.6v9.2l-8 4.6-8-4.6V7.4l8-4.6ZM4.3 7.5 12 12l7.7-4.5M12 12v9',
  reports: 'M4 3.5V20h16.5M8.5 16v-4M13 16V7M17.5 16v-6.5',
  approvals:
    'M12 3 4.5 5.8v5.4c0 4.7 3.1 8 7.5 9.8 4.4-1.8 7.5-5.1 7.5-9.8V5.8L12 3Zm-3.5 9 2.5 2.5 4.5-5',
  catalogue: 'M4 4h7v7H4V4Zm9 0h7v7h-7V4ZM4 13h7v7H4v-7Zm9 0h7v7h-7v-7Z',
  signout: 'M14 4H5v16h9M10 12h10.5M17 8.5l3.5 3.5-3.5 3.5',
  user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7.5 8.5c.6-3.6 3.6-5.5 7.5-5.5s6.9 1.9 7.5 5.5',
  upload: 'M12 16V4.5M7.5 9 12 4.5 16.5 9M4 15.5V20h16v-4.5',
  file: 'M6 3h8l4.5 4.5V21H6V3Zm8 0v4.5h4.5',
  key: 'M8.5 16a4.5 4.5 0 1 1 4.2-6.2H21v3.4h-2.2v2.6h-3.3v-2.6h-2.8A4.5 4.5 0 0 1 8.5 16Zm0-4.5v.1',
  link: 'M10 13.8a4 4 0 0 0 5.8.2l3-3a4 4 0 0 0-5.7-5.7L12 6.4M14 10.2a4 4 0 0 0-5.8-.2l-3 3a4 4 0 0 0 5.7 5.7l1.1-1.1',
  arrow: 'M5 12h14M13 6l6 6-6 6',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  reset: 'M4.5 12a7.5 7.5 0 1 0 2.3-5.4M6.5 3v4h4',
  search: 'M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13Zm4.8-1.7L20.5 20.5',
  download: 'M12 4v11.5M7.5 11l4.5 4.5 4.5-4.5M4 16v4h16v-4',
  clear: 'm6 6 12 12M18 6 6 18',
  tick: 'm5 12.5 4.5 4.5L19 7',
} as const;

export type IconName = keyof typeof ICONS;

/** A decorative line icon. Whatever it stands for is always written beside it. */
@Component({
  selector: 'app-icon',
  template: `<svg
    viewBox="0 0 24 24"
    [attr.width]="size()"
    [attr.height]="size()"
    aria-hidden="true"
    fill="none"
    stroke="currentColor"
    stroke-width="1.7"
    stroke-linecap="round"
    stroke-linejoin="round"
  >
    <path [attr.d]="path[name()]" />
  </svg>`,
  styles: `
    :host {
      display: inline-flex;
      flex: none;
    }
  `,
})
export class Icon {
  readonly name = input.required<IconName>();
  readonly size = input(20);
  protected readonly path = ICONS;
}
