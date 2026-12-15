import { Component, EventEmitter, Input, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { CriticalTrigger, LabAcuity } from '../../models/lab.model';

/**
 * What the card is about (decided by the dashboard from the API):
 *  findings  = lab values crossed an alarm limit (red = critical, orange = urgent)
 *  decision  = the patient came urgent/critical from triage but the labs are normal so far
 *  awaiting  = urgent/critical patient, no lab value yet
 *  clear     = standard patient, values entered, nothing abnormal (green card)
 */
export type AlertMode = 'findings' | 'decision' | 'awaiting' | 'clear';

@Component({
  selector: 'app-critical-alert-card',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './critical-alert-card.component.html',
  styleUrl: './critical-alert-card.component.scss',
})
export class CriticalAlertCardComponent {
  @Input() acuity: LabAcuity = 'critical';
  @Input() mode: AlertMode = 'findings';

  @Input() title = '';
  @Input() subtitle = '';
  @Input() triggers: CriticalTrigger[] = [];

  // What the backend allows right now (actions of GET /lab/admissions/:id)
  @Input() canForward = false;
  @Input() canComplete = false;
  @Input() canDowngrade = false;
  @Input() forwarded = false; // radiology already asked for
  /** Saved values outside the normal range but below the alarm limits (green card text) */
  @Input() abnormalCount = 0;
  @Input() busy = false;

  /** Save every value (typed ones too) and finish the lab */
  @Output() verifyAll = new EventEmitter<void>();
  /** Send to radiology + the attending doctor (asks for a note first) */
  @Output() forwardAlert = new EventEmitter<void>();
  /** Labs show it is not urgent: patient back to Standard */
  @Output() downgrade = new EventEmitter<void>();
  /** Close the card (nothing is saved; it comes back on the next change) */
  @Output() dismiss = new EventEmitter<void>();

  get resolvedTitle(): string {
    if (this.title) return this.title;
    switch (this.mode) {
      case 'clear':
        return 'Routine Lab Panel Complete — Ready for Disposition';
      case 'decision':
        return 'LABS SHOW NOTHING URGENT SO FAR — Decision Needed';
      case 'awaiting':
        return this.acuity === 'critical' ? 'CRITICAL FROM TRIAGE — Awaiting Lab Values' : 'URGENT FROM TRIAGE — Awaiting Lab Values';
      default:
        return this.acuity === 'critical' ? 'CRITICAL LAB VALUE ALERT' : 'URGENT LAB REVIEW — Abnormal Flags Present';
    }
  }

  get resolvedSubtitle(): string {
    if (this.subtitle) return this.subtitle;
    switch (this.mode) {
      case 'clear':
        return 'No alarm limit reached. Submit the results, or send the patient to radiology if the doctor asked for imaging.';
      case 'decision':
        return `The patient arrived ${this.acuity} from triage, but every value entered is inside the alarm limits. Downgrade to Standard, or forward to radiology if imaging is still needed.`;
      case 'awaiting':
        return 'Run the ordered tests first. You can already forward to radiology if the doctor wants imaging now.';
      default:
        return this.acuity === 'critical'
          ? 'A critical limit was reached — check the findings, then forward to radiology and the attending.'
          : 'Abnormal values detected — review before releasing results.';
    }
  }

  get statLabel(): string {
    if (this.mode === 'clear') return 'STANDARD';
    if (this.mode === 'decision') return 'DECISION';
    return this.acuity === 'critical' ? 'STAT ACTION' : 'URGENT';
  }
}
