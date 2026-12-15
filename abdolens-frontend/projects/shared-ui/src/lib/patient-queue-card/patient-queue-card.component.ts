import { Component, EventEmitter, Input, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { PatientSummary } from '../models/patient.model';
import { StatusBadgeComponent } from '../status-badge/status-badge.component';

@Component({
  selector: 'shui-patient-queue-card',
  standalone: true,
  imports: [CommonModule, StatusBadgeComponent],
  templateUrl: './patient-queue-card.component.html',
  styleUrl: './patient-queue-card.component.scss',
})
export class PatientQueueCardComponent {
  @Input() patient!: PatientSummary;
  @Input() active = false;
  @Output() select = new EventEmitter<PatientSummary>();
}