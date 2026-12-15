import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterOutlet } from '@angular/router';
import { SessionService, TopbarComponent } from '@shared-ui';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [CommonModule, RouterOutlet, TopbarComponent],
  templateUrl: './app.component.html',
  styleUrl: './app.component.scss',
})
export class AppComponent implements OnInit {
  constructor(public session: SessionService) {}

  // Nothing is shown until the backend confirms who is signed in (and that it is a doctor).
  ngOnInit(): void {
    void this.session.start('DOCTOR');
  }
}
