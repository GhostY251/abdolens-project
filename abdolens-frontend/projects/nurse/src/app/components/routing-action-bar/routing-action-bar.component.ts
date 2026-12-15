import { Component, EventEmitter, Input, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { CardComponent } from '@shared-ui';

@Component({
  selector: 'app-routing-action-bar',
  standalone: true,
  imports: [CommonModule, CardComponent],
  templateUrl: './routing-action-bar.component.html',
  styleUrl: './routing-action-bar.component.scss',
})
export class RoutingActionBarComponent {
  /** Kept for the old screens; the lab assigns the bay now. */
  @Input() bay: string | null = null;
  @Input() busy = false;
  /** MRN of the patient just saved (the wristband can be printed then). */
  @Input() savedMrn: string | null = null;
  /** Problems to fix before saving (shown under the button). */
  @Input() error: string | null = null;
  @Output() route = new EventEmitter<void>();
  @Output() printWristband = new EventEmitter<void>();
  @Output() clearForm = new EventEmitter<void>();
}
