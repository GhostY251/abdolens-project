import { Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { AcuityLevel } from '../models/patient.model';

@Component({
  selector: 'shui-status-badge',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './status-badge.component.html',
  styleUrl: './status-badge.component.scss',
})
export class StatusBadgeComponent {
  @Input() level: AcuityLevel = 'standard';
  @Input() label = '';
  @Input() icon = '';

  get displayLabel(): string {
    return this.label || this.level.charAt(0).toUpperCase() + this.level.slice(1);
  }
}