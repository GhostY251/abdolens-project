import { Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RadAcuity } from '../../models/radiology.model';

@Component({
  selector: 'app-patient-ribbon',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './patient-ribbon.component.html',
  styleUrl: './patient-ribbon.component.scss',
})
export class PatientRibbonComponent {
  @Input() initials = 'MK';
  @Input() name = 'Michael K., 54 M';
  @Input() bay = 'Bay 04';
  @Input() mrn = '8849204';
  @Input() accession = '#RAD-2025-09842';
  @Input() orderingLabel = 'Ordering Attending';
  @Input() orderingName = 'Dr. Amira K. (ED)';
  @Input() orderedStudy = 'US Abdomen Complete (RUQ Focus)';
  @Input() acuity: RadAcuity = 'critical';
  /** Label of the second id (the original showed an accession number). */
  @Input() idLabel = 'Accession';
  /** Allergies, shown in red (contrast safety). */
  @Input() allergies: string[] = [];
}
