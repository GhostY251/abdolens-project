import { Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { clock, enumLabel } from '@shared-ui';
import type { DoctorCase, LabResult } from '../../core/doctor.types';

// Lab results, worst first (the backend sorts). A test measured twice shows first -> latest.
@Component({
  selector: 'app-lab-results-panel',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './lab-results-panel.component.html',
  styleUrl: './lab-results-panel.component.scss',
})
export class LabResultsPanelComponent {
  @Input({ required: true }) data!: DoctorCase;

  readonly clock = clock;

  rowClass(result: LabResult): string {
    if (result.flag.startsWith('CRITICAL')) return 'ab-lab-row--critical';
    if (result.flag !== 'NORMAL') return 'ab-lab-row--high';
    return '';
  }

  flagText(result: LabResult): string {
    return result.flag === 'NORMAL' ? 'Normal' : enumLabel(result.flag);
  }

  range(result: LabResult): string {
    if (result.refLow !== null && result.refHigh !== null) return `${result.refLow} – ${result.refHigh} ${result.unit}`;
    if (result.refHigh !== null) return `< ${result.refHigh} ${result.unit}`;
    if (result.refLow !== null) return `> ${result.refLow} ${result.unit}`;
    return '';
  }

  get statusText(): string {
    const status = this.data.labs.status;
    return status === 'DONE' ? 'Done' : status === 'IN_PROGRESS' ? 'In progress' : status === 'PENDING' ? 'Waiting' : 'Not requested';
  }
}
