import { Component, EventEmitter, Input, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { urgencyClass, urgencyLabel, waited, sexShort } from '@shared-ui';
import type { QueueResponse, QueueRow } from '../../core/doctor.types';

type Tab = 'all' | 'critical' | 'urgent' | 'standard';

// The doctor's queue: every OPEN visit, most severe first, then whoever came first
// (the backend sorts). Chips say where each patient is (lab, radiology, AI).
@Component({
  selector: 'app-priority-queue-sidebar',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './priority-queue-sidebar.component.html',
  styleUrl: './priority-queue-sidebar.component.scss',
})
export class PriorityQueueSidebarComponent {
  @Input() data: QueueResponse | null = null;
  @Input() activeId: string | null = null;
  @Input() loading = false;
  @Output() select = new EventEmitter<QueueRow>();
  @Output() openHistory = new EventEmitter<QueueRow>();
  @Output() take = new EventEmitter<{ row: QueueRow; takeOver: boolean }>();

  tab: Tab = 'all';
  search = '';

  readonly urgencyClass = urgencyClass;
  readonly urgencyLabel = urgencyLabel;
  readonly waited = waited;
  readonly sexShort = sexShort;

  get rows(): QueueRow[] {
    const all = this.data?.queue ?? [];
    const query = this.search.trim().toLowerCase();
    return all.filter(
      (row) =>
        (this.tab === 'all' || row.urgency.toLowerCase() === this.tab) &&
        (!query ||
          row.patient.fullName.toLowerCase().includes(query) ||
          row.patient.mrn.toLowerCase().includes(query) ||
          (row.bay?.code ?? '').toLowerCase().includes(query)),
    );
  }

  // One short chip: what this patient is waiting for.
  stageChip(row: QueueRow): { text: string; tone: string } {
    if (row.readyForReview) return { text: 'AI final · Ready for review', tone: 'primary' };
    if (row.ai.state === 'RUNNING') return { text: 'AI working…', tone: 'info' };
    if (row.radiologyStatus === 'PENDING' || row.radiologyStatus === 'IN_PROGRESS') return { text: 'Radiology pending', tone: 'standard' };
    if (row.labStatus === 'PENDING' || row.labStatus === 'IN_PROGRESS') return { text: 'Labs pending', tone: 'standard' };
    if (row.ai.state === 'FAILED') return { text: 'AI failed', tone: 'danger' };
    if (row.ai.stage === 'PHYSICAL') return { text: 'AI after exam', tone: 'standard' };
    if (row.ai.stage === 'LAB') return { text: 'AI after labs', tone: 'standard' };
    return { text: 'Waiting', tone: 'standard' };
  }

  onTake(row: QueueRow, event: Event, takeOver: boolean): void {
    event.stopPropagation();
    this.take.emit({ row, takeOver });
  }

  onHistory(row: QueueRow, event: Event): void {
    event.stopPropagation();
    this.openHistory.emit(row);
  }
}
