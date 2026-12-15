import { Injectable, signal } from '@angular/core';
import { ABDOLENS_CONFIG, StaffMember, StaffRole } from './abdolens.config';

const TOKEN_KEY = 'abdolens.token';

// The signed-in person, for one app.
//
// The 5 apps run on 5 different ports, so they cannot share browser storage. The gateway
// (login page) hands the token over in the address: http://localhost:4202/#token=...
// The app keeps it in sessionStorage (this tab only, gone when the tab closes) and removes
// it from the address bar at once.
@Injectable({ providedIn: 'root' })
export class SessionService {
  readonly staff = signal<StaffMember | null>(null);
  readonly ready = signal(false);

  get token(): string | null {
    try {
      return sessionStorage.getItem(TOKEN_KEY);
    } catch {
      return null;
    }
  }

  // Call once when the app starts. Resolves when the person is known; otherwise the page
  // goes back to the login screen.
  async start(expectedRole: StaffRole): Promise<StaffMember | null> {
    const fromUrl = /[#&]token=([^&]+)/.exec(window.location.hash)?.[1];
    if (fromUrl) {
      sessionStorage.setItem(TOKEN_KEY, decodeURIComponent(fromUrl));
      history.replaceState(null, '', window.location.pathname + window.location.search);
    }
    const token = this.token;
    if (!token) {
      this.toLogin('Please sign in.');
      return null;
    }
    try {
      const response = await fetch(`${ABDOLENS_CONFIG.apiUrl}/auth/me`, { headers: { Authorization: `Bearer ${token}` } });
      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        this.toLogin(body.error ?? 'Your session has ended. Please sign in again.');
        return null;
      }
      const body = (await response.json()) as { staff: StaffMember };
      if (body.staff.role !== expectedRole) {
        // Signed in, but this is another department's screen: go to the right one.
        window.location.href = `${ABDOLENS_CONFIG.appUrls[body.staff.role]}/#token=${encodeURIComponent(token)}`;
        return null;
      }
      this.staff.set(body.staff);
      this.ready.set(true);
      return body.staff;
    } catch {
      this.toLogin('The AbdoLens server is not reachable. Is the backend running on port 4000?');
      return null;
    }
  }

  async logout(): Promise<void> {
    const token = this.token;
    if (token) {
      await fetch(`${ABDOLENS_CONFIG.apiUrl}/auth/logout`, { method: 'POST', headers: { Authorization: `Bearer ${token}` } }).catch(() => undefined);
    }
    this.toLogin('You are signed out.');
  }

  // The token is no longer valid (expired, signed out elsewhere...).
  toLogin(message?: string): void {
    try {
      sessionStorage.removeItem(TOKEN_KEY);
    } catch {
      /* ignore */
    }
    this.staff.set(null);
    const query = message ? `?message=${encodeURIComponent(message)}` : '';
    window.location.replace(`${ABDOLENS_CONFIG.gatewayUrl}/${query}`);
  }
}
