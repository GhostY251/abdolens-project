import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { CardComponent } from '@shared-ui';
import { SymptomTag } from '../../models/triage.model';

interface Selectable {
  value: string;
  label: string;
  selected: boolean;
}

@Component({
  selector: 'app-chief-complaint-card',
  standalone: true,
  imports: [CommonModule, FormsModule, CardComponent],
  templateUrl: './chief-complaint-card.component.html',
  styleUrl: './chief-complaint-card.component.scss',
})
export class ChiefComplaintCardComponent {
  /** Hours between the start of the pain and arrival. */
  onsetHours: number | null = null;
  complaintText = '';
  otherFindings = '';
  /** The doctor's lab order, typed by the nurse. The lab reads it. */
  labOrder = '';

  symptoms: SymptomTag[] = [
    { value: 'ABDOMINAL_PAIN', label: 'Abdominal pain', selected: false },
    { value: 'NAUSEA_VOMITING', label: 'Nausea or vomiting', selected: false },
    { value: 'FEVER', label: 'Fever (Self-reported)', selected: false },
    { value: 'DIARRHEA', label: 'Diarrhea', selected: false },
    { value: 'CONSTIPATION', label: 'Constipation', selected: false },
    { value: 'DYSURIA', label: 'Dysuria', selected: false },
    { value: 'JAUNDICE', label: 'Jaundice / Icterus', selected: false },
  ];

  quadrants: Selectable[] = [
    { value: 'RUQ', label: 'RUQ (Right Upper)', selected: false },
    { value: 'LUQ', label: 'LUQ (Left Upper)', selected: false },
    { value: 'RLQ', label: 'RLQ (Right Lower)', selected: false },
    { value: 'LLQ', label: 'LLQ (Left Lower)', selected: false },
  ];

  regions: Selectable[] = [
    { value: 'EPIGASTRIC', label: 'Epigastric', selected: false },
    { value: 'PERIUMBILICAL', label: 'Periumbilical', selected: false },
    { value: 'SUPRAPUBIC', label: 'Suprapubic', selected: false },
    { value: 'DIFFUSE', label: 'Diffuse', selected: false },
  ];

  toggle(s: SymptomTag): void {
    s.selected = !s.selected;
  }

  // Pain can sit in more than one quadrant, so each one is a toggle.
  toggleQuad(q: Selectable): void {
    q.selected = !q.selected;
  }

  toggleRegion(r: Selectable): void {
    r.selected = !r.selected;
  }

  get painLocation(): string[] {
    return [...this.quadrants, ...this.regions].filter((x) => x.selected).map((x) => x.value);
  }

  get selectedSymptoms(): string[] {
    return this.symptoms.filter((x) => x.selected).map((x) => x.value);
  }

  reset(): void {
    this.onsetHours = null;
    this.complaintText = '';
    this.otherFindings = '';
    this.labOrder = '';
    [...this.symptoms, ...this.quadrants, ...this.regions].forEach((x) => (x.selected = false));
  }
}
