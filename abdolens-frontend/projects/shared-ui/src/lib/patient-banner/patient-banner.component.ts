import { Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { PatientSummary, AllergyInfo } from '../models/patient.model';
import { AllergyBadgeComponent } from '../allergy-badge/allergy-badge.component';
import { StatusBadgeComponent } from '../status-badge/status-badge.component';

@Component({
  selector: 'shui-patient-banner',
  standalone: true,
  imports: [CommonModule, AllergyBadgeComponent, StatusBadgeComponent],
  templateUrl: './patient-banner.component.html',
  styleUrl: './patient-banner.component.scss',
})
export class PatientBannerComponent {
  @Input() patient!: PatientSummary;
  @Input() allergy?: AllergyInfo;
  @Input() extraInfoLine = '';

  get initials(): string {
    return this.patient?.name
      ?.split(' ')
      .map((p) => p.charAt(0))
      .join('')
      .slice(0, 2)
      .toUpperCase();
  }
}