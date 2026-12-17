import { Injectable } from '@angular/core';
import Keycloak from 'keycloak-js';

export type Role = 'DATA_REQUESTER' | 'DATA_OWNER' | 'PRIVACY_OFFICER';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private keycloak!: Keycloak;

  /** Runs before the app renders; redirects to Keycloak when nobody is signed in. */
  async init(): Promise<void> {
    const response = await fetch('/config.json');
    if (!response.ok) throw new Error('Could not load /config.json');
    const { keycloakUrl } = await response.json();
    this.keycloak = new Keycloak({ url: keycloakUrl, realm: 'sdf', clientId: 'sdf-web' });
    await this.keycloak.init({
      onLoad: 'login-required',
      pkceMethod: 'S256',
      checkLoginIframe: false,
    });
  }

  /** Returns a token valid for at least 30 seconds, refreshing it if needed. */
  async token(): Promise<string> {
    try {
      await this.keycloak.updateToken(30);
    } catch {
      await this.keycloak.login();
    }
    return this.keycloak.token ?? '';
  }

  get username(): string {
    return this.keycloak.tokenParsed?.['preferred_username'] ?? '';
  }

  /** For showing the right buttons only. The server makes the real decision. */
  has(role: Role): boolean {
    return (this.keycloak.tokenParsed?.['roles'] ?? []).includes(role);
  }

  logout(): Promise<void> {
    return this.keycloak.logout({ redirectUri: window.location.origin + '/' });
  }
}
