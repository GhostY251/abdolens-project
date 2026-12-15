import { Component, EventEmitter, Input, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { clock, dateTime, enumLabel } from '@shared-ui';
import { RADIOLOGY_EXAMS, type DoctorCase, type RadiologyReport } from '../../core/doctor.types';

// Signed radiology reports (drafts are work in progress, the doctor never sees them),
// plus "Request radiology": what to look for + an optional suggested exam.
@Component({
  selector: 'app-radiology-report-card',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './radiology-report-card.component.html',
  styleUrl: './radiology-report-card.component.scss',
})
export class RadiologyReportCardComponent {
  @Input({ required: true }) data!: DoctorCase;
  @Input() busy = false;
  @Output() request = new EventEmitter<{ note?: string; exam?: string }>();

  open: RadiologyReport | null = null;
  note = '';
  exam = '';

  readonly exams = RADIOLOGY_EXAMS;
  readonly clock = clock;
  readonly dateTime = dateTime;
  readonly enumLabel = enumLabel;

  get statusText(): string {
    const status = this.data.radiology.status;
    return status === 'DONE' ? 'Done' : status === 'IN_PROGRESS' ? 'In progress' : status === 'PENDING' ? 'Requested' : 'Not requested';
  }

  send(): void {
    this.request.emit({ note: this.note.trim() || undefined, exam: this.exam || undefined });
    this.note = '';
    this.exam = '';
  }
}
