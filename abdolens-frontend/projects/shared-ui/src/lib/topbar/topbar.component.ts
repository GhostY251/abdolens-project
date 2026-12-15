import { Component, Input, HostListener, ElementRef, OnDestroy, OnInit, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { AuthService } from '../services/auth.service';
import { SessionService } from '../api/session.service';

export interface TopbarUser {
  name: string;
  title: string;
  initialsIcon?: string;
}

const ROLE_TITLE: Record<string, string> = {
  NURSE: 'Triage nurse',
  LAB: 'Laboratory',
  RADIOLOGY: 'Radiology',
  DOCTOR: 'Doctor',
};

@Component({
  selector: 'shui-topbar',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './topbar.component.html',
  styleUrl: './topbar.component.scss',
})
export class TopbarComponent implements OnInit, OnDestroy {
  @Input() logoUrl = '';
  /** Short name of the screen, e.g. "Emergency intake". */
  @Input() department = '';
  /** Optional: overrides the signed-in person (old screens passed it in). */
  @Input() user: TopbarUser = { name: '', title: '' };

  time = '';
  isUserMenuOpen = false;
  private timer: ReturnType<typeof setInterval> | undefined;

  // The signed-in person, from the session (falls back to the @Input).
  readonly me = computed(() => {
    const staff = this.session.staff();
    return staff
      ? { name: staff.fullName, title: `${ROLE_TITLE[staff.role] ?? staff.role} · ${staff.staffCode}` }
      : null;
  });

  constructor(private el: ElementRef, private auth: AuthService, private session: SessionService) {}

  ngOnInit(): void {
    const tick = () => (this.time = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false }));
    tick();
    this.timer = setInterval(tick, 15_000);
  }

  ngOnDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  toggleUserMenu(event: Event): void {
    event.stopPropagation();
    this.isUserMenuOpen = !this.isUserMenuOpen;
  }

  onLogout(): void {
    this.isUserMenuOpen = false;
    this.auth.logout();
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    if (!this.el.nativeElement.contains(event.target)) {
      this.isUserMenuOpen = false;
    }
  }
}
