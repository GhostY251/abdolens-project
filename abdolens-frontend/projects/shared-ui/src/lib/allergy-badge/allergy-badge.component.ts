import { Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { AllergyInfo } from '../models/patient.model';

@Component({
  selector: 'shui-allergy-badge',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './allergy-badge.component.html',
  styleUrl: './allergy-badge.component.scss',
})
export class AllergyBadgeComponent {
  @Input() allergy!: AllergyInfo;
  @Input() compact = false;
}