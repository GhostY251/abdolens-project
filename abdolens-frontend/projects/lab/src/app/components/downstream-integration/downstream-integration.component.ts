import { Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { CardComponent, EventTimelineComponent } from '@shared-ui';
import { TimelineEvent } from '@shared-ui';

export interface LabSummary {
  entered: number; // tests with a saved value
  abnormal: number;
  critical: number;
  lastEntry: string; // "00:51 by Omar Ben Salah" or ""
}

// Right column of the lab screen: where the patient goes next (radiology), the real
// timeline of the visit as seen by the lab, and a small summary of the results.
@Component({
  selector: 'app-downstream-integration',
  standalone: true,
  imports: [CommonModule, CardComponent, EventTimelineComponent],
  templateUrl: './downstream-integration.component.html',
  styleUrl: './downstream-integration.component.scss',
})
export class DownstreamIntegrationComponent {
  @Input() radiologyStatus = 'Not requested';
  /** The lab's "what should radiology look for" note, when forwarded */
  @Input() forwardNote: string | null = null;
  @Input() forwardedBy = '';
  @Input() labEvents: TimelineEvent[] = [];
  @Input() summary: LabSummary = { entered: 0, abnormal: 0, critical: 0, lastEntry: '' };
}
