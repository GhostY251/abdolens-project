import { Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { AuditEntry } from '../../models/radiology.model';

@Component({
  selector: 'app-audit-timeline',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './audit-timeline.component.html',
  styleUrl: './audit-timeline.component.scss',
})
export class AuditTimelineComponent {
  /** Bay code shown in the title. */
  @Input() bay: string | null = null;
  @Input() entries: AuditEntry[] = [
    { time: '03:15', tone: 'normal', text: 'STAT US Abdomen protocol pre-alerted from Triage.' },
    { time: '03:45', tone: 'normal', text: 'Bedside sonography dispatched by Attending Physician.' },
    { time: '04:10', tone: 'normal', text: 'PACS image ingestion complete', tail: '(48 DICOM slices)' },
    { time: '04:16', tone: 'critical', lead: 'Critical Lab Alert:', text: 'Lipase 420 U/L, CRP 84 mg/L cross-referenced.' },
    { time: '04:20', tone: 'active', text: 'Diagnostic report drafting initiated by Dr. Vance.' },
  ];
}
