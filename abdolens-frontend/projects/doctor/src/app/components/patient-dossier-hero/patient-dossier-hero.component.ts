import { Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { clock, enumLabel, initials, minutesSince, urgencyClass, urgencyLabel, waited } from '@shared-ui';
import type { DoctorCase, Measure } from '../../core/doctor.types';

// Top of the case page: who the patient is, why he came, his vitals and body size.
@Component({
  selector: 'app-patient-dossier-hero',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './patient-dossier-hero.component.html',
  styleUrl: './patient-dossier-hero.component.scss',
})
export class PatientDossierHeroComponent {
  @Input({ required: true }) data!: DoctorCase;

  readonly initials = initials;
  readonly clock = clock;
  readonly urgencyClass = urgencyClass;
  readonly urgencyLabel = urgencyLabel;
  readonly enumLabel = enumLabel;

  get arrivedAgo(): string {
    return waited(minutesSince(this.data.admission.arrivedAt)) + ' ago';
  }

  get height(): string | null {
    const inches = this.data.body?.heightInches;
    if (!inches) return null;
    return `${Math.floor(inches / 12)}'${Math.round(inches % 12)}" (${Math.round(inches * 2.54)} cm)`;
  }

  get weight(): string | null {
    const lbs = this.data.body?.weightLbs;
    return lbs ? `${lbs} lbs (${(lbs * 0.4536).toFixed(1)} kg)` : null;
  }

  flagClass(measure: { flag: string | null } | null | undefined): string {
    return measure?.flag ? 'ab-vital--' + measure.flag.toLowerCase() : '';
  }

  show(measure: Measure | null | undefined): string {
    return measure?.value === null || measure?.value === undefined ? '—' : String(measure.value);
  }
}
