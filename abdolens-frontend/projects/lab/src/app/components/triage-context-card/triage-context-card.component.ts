import { Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { CardComponent, VitalsStripComponent, VitalReading } from '@shared-ui';

@Component({
  selector: 'app-triage-context-card',
  standalone: true,
  imports: [CommonModule, CardComponent, VitalsStripComponent],
  templateUrl: './triage-context-card.component.html',
  styleUrl: './triage-context-card.component.scss',
})
export class TriageContextCardComponent {
  @Input() complaint = '';
  /** Pain, where it hurts, onset (one short line) */
  @Input() painLine = '';
  /** The nurse's red flags (any red flag = Critical) */
  @Input() redFlags: string[] = [];
  /** Who saved the exam and when */
  @Input() savedBy = '';
  /** The doctor's lab order, one item per line */
  @Input() suggestedLabs: string[] = [];
  @Input() vitals: VitalReading[] = [];
}
