import { httpResource } from '@angular/common/http';
import { Component, inject } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AuthService, Role } from './auth.service';

interface Me {
  username: string;
  roles: Role[];
}

@Component({
  selector: 'app-root',
  imports: [RouterLink, RouterLinkActive, RouterOutlet],
  template: `
    <header>
      <strong>Synthetic Data Factory</strong>
      <nav aria-label="Main">
        @for (link of links; track link.path) {
          <a [routerLink]="link.path" routerLinkActive="active" ariaCurrentWhenActive="page">{{
            link.label
          }}</a>
        }
      </nav>
      <span class="user">
        @if (me.error()) {
          Could not load your profile
        } @else if (me.hasValue()) {
          {{ me.value().username }} ({{ me.value().roles.join(', ') }})
        }
        <button type="button" (click)="auth.logout()">Sign out</button>
      </span>
    </header>
    <main><router-outlet /></main>
  `,
})
export class App {
  protected readonly auth = inject(AuthService);
  protected readonly me = httpResource<Me>(() => '/api/v1/me');
  protected readonly links = [
    { path: '/sources', label: 'Sources' },
    { path: '/generate', label: 'Generate' },
    { path: '/reports', label: 'Reports' },
    { path: '/approvals', label: 'Approvals' },
    { path: '/catalogue', label: 'Catalogue' },
  ];
}
