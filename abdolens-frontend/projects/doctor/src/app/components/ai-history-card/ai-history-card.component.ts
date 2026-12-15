import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { HistoryEvidenceItem } from '../../models/patient-history.model';

@Component({
  selector: 'app-ai-history-card',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './ai-history-card.component.html',
  styleUrl: './ai-history-card.component.scss',
})
export class AiHistoryCardComponent {
  items: HistoryEvidenceItem[] = [
    {
      title: 'Cholelithiasis Documented',
      sourceTag: 'US 18 Mar 2025',
      text: 'Multiple calculi <4mm noted. Gallbladder wall was thin (2mm) at that time; establishes pre-existing substrate for cystic duct impaction.',
    },
    {
      title: 'Virgin Abdomen',
      sourceTag: 'Surg Intake',
      text: 'Zero prior abdominal laparotomies or laparoscopies. Low adhesive obstruction risk, clear anatomical surgical planes.',
    },
    {
      title: 'T2D on Metformin',
      sourceTag: 'EHR Problem',
      text: 'Altered immune modulation. Model penalizes low fever thresholds due to blunted inflammatory response risk in diabetics.',
    },
    {
      title: 'Penicillin Allergy Restriction',
      sourceTag: 'Contraindicated',
      text: 'Precludes standard Ampicillin/Sulbactam regimen. AI antibiotic suggestions default to Ciprofloxacin + Metronidazole.',
      warning: true,
    },
  ];
}