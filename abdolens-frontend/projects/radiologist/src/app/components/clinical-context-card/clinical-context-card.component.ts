import { Component, EventEmitter, Input, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { VitalsStripComponent } from '@shared-ui';
import { LabTrigger, VitalReading } from '../../models/radiology.model';

// What radiology needs to scan, and nothing more. On purpose there are NO vitals, lab values
// or nurse exam notes here: only the reason for the exam, who asked, and allergies (contrast).
@Component({
  selector: 'app-clinical-context-card',
  standalone: true,
  imports: [CommonModule, VitalsStripComponent],
  templateUrl: './clinical-context-card.component.html',
  styleUrl: './clinical-context-card.component.scss',
})
export class ClinicalContextCardComponent {
  /** Small chip at the top right. */
  @Input() riskLabel = '';
  /** The note written by whoever asked for the exam. */
  @Input() complaint = '';
  /** Request facts shown as tiles (who / when / waiting / exam). */
  @Input() vitals: VitalReading[] = [];
  /** Allergies, one tile each (tone = severity). */
  @Input() triggers: LabTrigger[] = [];
  /** Line under the allergies. */
  @Input() examNote = '';
  @Input() canCancel = false;
  @Output() cancelRequest = new EventEmitter<void>();
}
