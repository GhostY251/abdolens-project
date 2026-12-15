import { Component, EventEmitter, Input, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { clock, enumLabel, percent } from '@shared-ui';
import type { AiView } from '../../core/doctor.types';

const STAGE_TEXT: Record<string, string> = {
  PHYSICAL: 'after the exam',
  LAB: 'after the labs',
  FINAL: 'final',
};

// The AI's answer: 5 ranked diagnoses with probabilities, what supports and argues against
// the top one, tests to consider (tests only, never treatment), and the similar confirmed
// cases the AI was shown (the "R" of RAG), so the doctor can see WHY.
@Component({
  selector: 'app-differential-diagnosis-card',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './differential-diagnosis-card.component.html',
  styleUrl: './differential-diagnosis-card.component.scss',
})
export class DifferentialDiagnosisCardComponent {
  @Input({ required: true }) ai!: AiView;
  @Input() canRerun = false;
  @Input() busy = false;
  @Output() rerun = new EventEmitter<void>();

  showCases = false;

  readonly percent = percent;
  readonly clock = clock;
  readonly enumLabel = enumLabel;
  readonly stageText = (stage: string | null | undefined) => STAGE_TEXT[stage ?? ''] ?? '';

  viaText(via: string): string {
    return via === 'BOTH' ? 'numbers + report' : via === 'REPORTS' ? 'similar report' : 'similar numbers';
  }
}
