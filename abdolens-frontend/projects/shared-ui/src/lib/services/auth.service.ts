import { Injectable } from '@angular/core';
import { SessionService } from '../api/session.service';

// Kept for the components that already use it (topbar): signs out for real now.
@Injectable({
  providedIn: 'root',
})
export class AuthService {
  constructor(private session: SessionService) {}

  logout(): void {
    void this.session.logout();
  }
}
