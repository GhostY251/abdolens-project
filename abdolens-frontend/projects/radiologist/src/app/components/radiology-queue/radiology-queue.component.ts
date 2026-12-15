import { Component, EventEmitter, Input, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { QueueFilter, RadQueueItem } from '../../models/radiology.model';

@Component({
  selector: 'app-radiology-queue',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './radiology-queue.component.html',
  styleUrl: './radiology-queue.component.scss',
})
export class RadiologyQueueComponent {
  @Input() urgentItems: RadQueueItem[] = [];
  @Input() routineItems: RadQueueItem[] = [];
  @Input() activeId = '';
  @Output() select = new EventEmitter<RadQueueItem>();

  filter: QueueFilter = 'all';
  search = '';

  get total(): number {
    return this.urgentItems.length + this.routineItems.length;
  }
  get urgentCount(): number {
    return this.urgentItems.length;
  }
  get standardCount(): number {
    return this.routineItems.length;
  }

  private matches(i: RadQueueItem): boolean {
    const q = this.search.trim().toLowerCase();
    if (!q) return true;
    return [i.patient, i.bay, i.accession ?? '', i.summary ?? '', i.study]
      .join(' ')
      .toLowerCase()
      .includes(q);
  }

  get filteredUrgent(): RadQueueItem[] {
    return this.filter === 'standard'
      ? []
      : this.urgentItems.filter((i) => this.matches(i));
  }

  get filteredRoutine(): RadQueueItem[] {
    return this.filter === 'urgent'
      ? []
      : this.routineItems.filter((i) => this.matches(i));
  }

  setFilter(f: QueueFilter): void {
    this.filter = f;
  }

  pick(item: RadQueueItem): void {
    this.select.emit(item);
  }

  /** Map acuity to badge CSS class (critical / urgent / standard) */
  acuityClass(item: RadQueueItem): string {
    return 'rq-acuity--' + (item.acuity || 'standard');
  }
}
