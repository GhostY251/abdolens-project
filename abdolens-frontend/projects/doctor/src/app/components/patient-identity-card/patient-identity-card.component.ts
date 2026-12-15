import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';

@Component({
  selector: 'app-patient-identity-card',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './patient-identity-card.component.html',
  styleUrl: './patient-identity-card.component.scss',
})
export class PatientIdentityCardComponent {
  initials = 'MK';
  shortName = 'M.K.';
  fullName = 'Michael K.';
  demographics = '54 yrs · Male · Cisgender';
  mrn = 'MRN 8849204';
  bloodType = 'O+';

  details = [
    { label: 'DOB', value: '14 Oct 1970' },
    { label: 'Gov / NHS ID', value: '942 108 4491' },
    { label: 'Primary Care', value: 'Dr. L. Martinez', title: 'Dr. L. Martinez, Oakwood Family Practice' },
    { label: 'Clinic', value: 'Oakwood Family' },
  ];

  coverage = 'Verified · Major Med';
  nextOfKin = 'Elena K. (Spouse)';
  emergencyTel = '+1 (555) 019-2834';

  allergy = {
    name: 'Penicillin',
    severity: 'ANAPHYLAXIS',
    note: 'Severe urticaria, laryngeal edema (2018 record)',
  };

  chronicConditions = ['Type 2 Diabetes (T2D)', 'Essential Hypertension', 'Dyslipidemia'];

  codeStatus = 'Full Code (Presumed)';
  codeStatusDate = 'Oct 2023';
}