import { Component, EventEmitter, Input, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { PatientSummary } from '../models/patient.model';
import { PatientQueueCardComponent } from '../patient-queue-card/patient-queue-card.component';

@Component({
  selector: 'shui-patient-queue-list',
  standalone: true,
  imports: [CommonModule, PatientQueueCardComponent],
  templateUrl: './patient-queue-list.component.html',
  styleUrl: './patient-queue-list.component.scss',
})
export class PatientQueueListComponent {
  @Input() title = 'Priority queue';
  @Input() patients: PatientSummary[] = [];
  @Input() activePatientId: string | null = null;
  @Output() patientSelect = new EventEmitter<PatientSummary>();

  filter: 'all' | 'critical' | 'urgent' = 'all';

  get filtered(): PatientSummary[] {
    if (this.filter === 'all') return this.patients;
    return this.patients.filter((p) => p.acuity === this.filter);
  }

  setFilter(f: 'all' | 'critical' | 'urgent'): void {
    this.filter = f;
  }
}