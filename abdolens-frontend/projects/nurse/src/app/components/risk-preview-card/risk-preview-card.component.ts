import { Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { CardComponent } from '@shared-ui';
import { TriageTrigger, UrgencyLevel } from '../../models/triage.model';

// Live preview of the backend urgency rules (nurse/rulesEngine.ts). The server decides on save.
@Component({
  selector: 'app-risk-preview-card',
  standalone: true,
  imports: [CommonModule, CardComponent],
  templateUrl: './risk-preview-card.component.html',
  styleUrl: './risk-preview-card.component.scss',
})
export class RiskPreviewCardComponent {
  /** The level the patient will get on save (rules + nurse choice). */
  @Input() level: UrgencyLevel = 'STANDARD';
  /** Why: one line per rule that fired. */
  @Input() triggers: TriageTrigger[] = [];
  /** True when the nurse's own choice is what raised the level. */
  @Input() raisedByNurse = false;

  get esiLevel(): string {
    return { STANDARD: 'Standard', URGENT: 'Urgent', CRITICAL: 'Critical' }[this.level];
  }

  get esiNote(): string {
    if (this.level === 'CRITICAL') return 'Life-threatening signs: the patient goes to the top of every queue';
    if (this.level === 'URGENT') return 'High-risk presentation: seen before standard patients';
    return 'No urgency rule triggered so far';
  }

  get icon(): string {
    return this.level === 'STANDARD' ? 'check' : 'priority_high';
  }
}
