import { Component, EventEmitter, Input, Output } from '@angular/core';
import { CommonModule } from '@angular/common';

@Component({
  selector: 'app-breadcrumb-strip',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './breadcrumb-strip.component.html',
  styleUrl: './breadcrumb-strip.component.scss',
})
export class BreadcrumbStripComponent {
  @Input() patientLabel = 'Patient Record: M.K., 54 M';
  @Input() mrn = 'MRN-8849204';
  @Input() currentCaseLabel = 'Back to current case (Bay 04 · Acute Cholecystitis)';
  @Input() syncedAt = '04:03';

  @Output() back = new EventEmitter<void>();
}