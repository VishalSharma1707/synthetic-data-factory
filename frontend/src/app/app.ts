import { httpResource } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import {
  ActivatedRouteSnapshot,
  NavigationEnd,
  Router,
  RouterLink,
  RouterLinkActive,
  RouterOutlet,
} from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AuthService, Role } from './auth.service';
import { Stage } from './studio/stages';
import { Icon, IconName } from './ui/icon';

interface Me {
  username: string;
  roles: Role[];
}

const ROLE_NAMES: Record<Role, string> = {
  DATA_REQUESTER: 'Data Requester',
  DATA_OWNER: 'Data Owner',
  PRIVACY_OFFICER: 'Privacy Officer',
};

@Component({
  selector: 'app-root',
  imports: [Icon, RouterLink, RouterLinkActive, RouterOutlet],
  template: `
    <a class="skip" href="#content" (click)="skip($event, content)">Skip to content</a>
    <div class="side">
      <a class="brand" routerLink="/" aria-label="Synthetic Data Factory, home">
        <svg viewBox="0 0 32 32" width="34" height="34" aria-hidden="true">
          <path fill="#0b3bff" d="M16 2 28 9v14l-12 7L4 23V9z" />
          <path fill="#00104d" d="M16 16v14L4 23V9z" />
          <path fill="#c9d5ff" d="M16 2 28 9l-12 7L4 9z" />
          <path fill="#fff" d="m16 6.2 4.8 2.8L16 11.8 11.2 9z" />
        </svg>
        <span>Synthetic Data Factory</span>
      </a>
      <nav aria-label="Main">
        @for (link of links; track link.path) {
          <a
            [class]="link.stage && 'stage-' + link.stage"
            [routerLink]="link.path"
            routerLinkActive="active"
            [routerLinkActiveOptions]="{ exact: link.path === '/' }"
            ariaCurrentWhenActive="page"
            ><app-icon [name]="link.icon" /><span>{{ link.label }}</span></a
          >
        }
      </nav>
    </div>
    <div class="frame">
      <header>
        @if (onDetail()) {
          <p class="title">{{ title() }}</p>
        } @else {
          <h1 class="title">{{ title() }}</h1>
        }
        <div class="user">
          @if (me.error()) {
            <span class="who">Could not load your profile</span>
          } @else if (me.hasValue()) {
            <span class="face" aria-hidden="true">{{ me.value().username[0] }}</span>
            <span class="who">
              <strong>{{ me.value().username }}</strong>
              <span>{{ roleNames(me.value().roles) }}</span>
            </span>
          }
          <button type="button" class="small" (click)="auth.logout()">
            <app-icon name="signout" [size]="16" /><span>Sign out</span>
          </button>
        </div>
      </header>
      <main id="content" tabindex="-1" #content><router-outlet /></main>
    </div>
  `,
  styleUrl: './app.css',
})
export class App {
  protected readonly auth = inject(AuthService);
  protected readonly me = httpResource<Me>(() => '/api/v1/me');
  protected readonly links: { path: string; label: string; icon: IconName; stage?: Stage }[] = [
    { path: '/', label: 'Home', icon: 'home' },
    { path: '/sources', label: 'Sources', icon: 'sources', stage: 'register' },
    { path: '/generate', label: 'Generate', icon: 'generate', stage: 'generate' },
    { path: '/reports', label: 'Reports', icon: 'reports', stage: 'utility' },
    { path: '/approvals', label: 'Approvals', icon: 'approvals', stage: 'privacy' },
    { path: '/catalogue', label: 'Catalogue', icon: 'catalogue', stage: 'publish' },
  ];
  protected readonly title = signal('');
  /** Pages about one thing have their own main heading: its name. */
  protected readonly onDetail = signal(false);

  constructor() {
    const router = inject(Router);
    router.events.pipe(takeUntilDestroyed()).subscribe((event) => {
      if (!(event instanceof NavigationEnd)) return;
      let route: ActivatedRouteSnapshot = router.routerState.snapshot.root;
      while (route.firstChild) route = route.firstChild;
      this.title.set(route.title ?? '');
      this.onDetail.set('id' in route.params);
    });
  }

  protected roleNames(roles: Role[]): string {
    return roles.map((role) => ROLE_NAMES[role] ?? role).join(', ');
  }

  /** A plain #content link would leave the page, because of the base address. */
  protected skip(event: Event, content: HTMLElement): void {
    event.preventDefault();
    content.focus();
  }
}
