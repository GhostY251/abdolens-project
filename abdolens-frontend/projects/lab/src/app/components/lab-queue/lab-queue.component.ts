import { Component, EventEmitter, Input, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { CardComponent, StatusBadgeComponent } from '@shared-ui';
import { LabQueueItem } from '../../models/lab.model';

@Component({
  selector: 'app-lab-queue',
  standalone: true,
  imports: [CommonModule, FormsModule, CardComponent, StatusBadgeComponent],
  templateUrl: './lab-queue.component.html',
  styleUrl: './lab-queue.component.scss',
})
export class LabQueueComponent {
  @Input() urgentItems: LabQueueItem[] = [];
  @Input() routineItems: LabQueueItem[] = [];
  @Input() activeId: string | null = null;
  @Output() select = new EventEmitter<LabQueueItem>();
  /** Fired when lab agent clicks the top "View" waiting alert — parent should reset wait + open patient */
  @Output() acknowledgeWaiting = new EventEmitter<LabQueueItem>();

  searchValue = '';
  filter: 'all' | 'urgent' | 'routine' = 'all';

  get waitingPatients(): LabQueueItem[] {
    return [...this.urgentItems, ...this.routineItems].filter((p) => p.waitingAlert);
  }

  get hasWaitingAlert(): boolean {
    return this.waitingPatients.length > 0;
  }

  setFilter(f: 'all' | 'urgent' | 'routine'): void {
    this.filter = f;
  }

  /** Jump to first long-waiting patient and ask parent to clear the alert / reset timer */
  focusFirstWaiting(): void {
    const first = this.waitingPatients[0];
    if (first) this.acknowledgeWaiting.emit(first);
  }
}
