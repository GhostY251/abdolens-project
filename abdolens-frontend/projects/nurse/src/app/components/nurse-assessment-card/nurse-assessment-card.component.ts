import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { CardComponent } from '@shared-ui';

type NurseLevel = 'standard' | 'urgent' | 'critical';

@Component({
  selector: 'app-nurse-assessment-card',
  standalone: true,
  imports: [CommonModule, FormsModule, CardComponent],
  templateUrl: './nurse-assessment-card.component.html',
  styleUrl: './nurse-assessment-card.component.scss',
})
export class NurseAssessmentCardComponent {
  /** null = no opinion: the rules decide alone. */
  level: NurseLevel | null = null;
  nurseNote = '';

  /** Clicking the chosen level again removes it. */
  setLevel(l: NurseLevel): void {
    this.level = this.level === l ? null : l;
  }

  reset(): void {
    this.level = null;
    this.nurseNote = '';
  }
}