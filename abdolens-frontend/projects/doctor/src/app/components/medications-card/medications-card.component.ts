import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MedicationItem } from '../../models/patient-history.model';

@Component({
  selector: 'app-medications-card',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './medications-card.component.html',
  styleUrl: './medications-card.component.scss',
})
export class MedicationsCardComponent {
  verifiedAt = '03:15 triage';

  medications: MedicationItem[] = [
    { name: 'Metformin 850 mg', detail: 'Oral tablet · Twice daily (BID)', tag: 'T2D' },
    { name: 'Lisinopril 10 mg', detail: 'Oral tablet · Once daily morning (QD)', tag: 'HTN' },
    { name: 'Atorvastatin 20 mg', detail: 'Oral tablet · Nightly (QHS)', tag: 'Lipids' },
    { name: 'Omeprazole 20 mg', detail: 'Delayed release capsule · As needed (PRN)', tag: 'GI' },
  ];

  nsaidNote = 'Confirmed zero NSAID / Ibuprofen ingestion within the past 7 days.';
  complianceNote =
    'Machine intelligence assists triage prioritization. Diagnostic closure, admission orders, and medication modification require verified attending physician attestation.';
}