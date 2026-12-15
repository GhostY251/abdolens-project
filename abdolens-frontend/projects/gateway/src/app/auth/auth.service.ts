import { Injectable } from '@angular/core';
import { ABDOLENS_CONFIG, StaffMember } from '@shared-ui';

export interface LoginResult {
  token: string;
  staff: StaffMember;
  dashboard: string;
}

export class LoginError extends Error {
  constructor(message: string, readonly code: string | null) {
    super(message);
  }
}

// The real sign-in: POST /auth/login. The backend finds the role from the Staff ID, so the
// person never chooses a department. Then the browser goes to that department's app and
// hands it the token in the address (#token=...).
@Injectable({ providedIn: 'root' })
export class AuthService {
  async signIn(staffCode: string, password: string): Promise<LoginResult> {
    let response: Response;
    try {
      response = await fetch(`${ABDOLENS_CONFIG.apiUrl}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ staffCode, password }),
      });
    } catch {
      throw new LoginError('The AbdoLens server is not reachable. Start the backend (npm run dev) and try again.', 'OFFLINE');
    }
    const body = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new LoginError(body.error ?? 'Sign in failed.', body.details?.code ?? null);
    }
    return body as LoginResult;
  }

  redirectToApp(result: LoginResult): void {
    const url = ABDOLENS_CONFIG.appUrls[result.staff.role];
    window.location.href = `${url}/#token=${encodeURIComponent(result.token)}`;
  }
}
