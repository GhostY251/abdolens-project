import { Component, EventEmitter, Input, OnChanges, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { dateTime, percent } from '@shared-ui';
import type { Catalog, DoctorCase } from '../../core/doctor.types';

export type DecisionBody =
  | { action: 'APPROVE'; aiDiagnosisId: string; note?: string }
  | { action: 'EDIT'; finalDisease: string; otherText?: string; aiDiagnosisId?: string | null; note?: string }
  | { action: 'CLOSE_WITHOUT_DIAGNOSIS'; reason: string; note?: string };

// The doctor's decision. Only TWO decision buttons, as asked: Approve (= the AI's top answer)
// and Edit (= choose another diagnosis). There is no "Reject": a doctor always gives the right
// answer, so every visit becomes a labelled example. "Close without diagnosis" is for a patient
// who left, was transferred or was entered by mistake (it closes the visit too).
@Component({
  selector: 'app-decision-bar',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './decision-bar.component.html',
  styleUrl: './decision-bar.component.scss',
})
export class DecisionBarComponent implements OnChanges {
  @Input({ required: true }) data!: DoctorCase;
  @Input() catalog: Catalog | null = null;
  @Input() busy = false;
  @Output() decide = new EventEmitter<DecisionBody>();
  @Output() take = new EventEmitter<boolean>();
  @Output() release = new EventEmitter<void>();
  @Output() amend = new EventEmitter<{ decisionId: string; finalDisease: string; otherText?: string; reason: string }>();

  mode: 'idle' | 'edit' | 'close' | 'amend' = 'idle';
  finalDisease = '';
  otherText = '';
  note = '';
  closeReason = 'LEFT_BEFORE_SEEN';
  amendReason = '';

  readonly percent = percent;
  readonly dateTime = dateTime;

  ngOnChanges(): void {
    // A new case (or a fresh reply) resets an unfinished form only when the case changed.
    if (this.lastId !== this.data.admission.id) {
      this.lastId = this.data.admission.id;
      this.mode = 'idle';
      this.note = '';
      this.otherText = '';
      this.finalDisease = this.top?.disease ?? 'CHOLECYSTITIS';
    }
  }
  private lastId = '';

  get top() {
    return this.data.ai.current?.differentials[0] ?? null;
  }

  get canSendEdit(): boolean {
    return !!this.finalDisease && (this.finalDisease !== 'OTHER' || !!this.otherText.trim());
  }

  approve(): void {
    const ai = this.data.ai.current;
    if (!ai) return;
    this.decide.emit({ action: 'APPROVE', aiDiagnosisId: ai.id, note: this.note.trim() || undefined });
  }

  sendEdit(): void {
    if (!this.canSendEdit) return;
    this.decide.emit({
      action: 'EDIT',
      finalDisease: this.finalDisease,
      otherText: this.finalDisease === 'OTHER' ? this.otherText.trim() : undefined,
      aiDiagnosisId: this.data.ai.current?.id ?? null,
      note: this.note.trim() || undefined,
    });
  }

  sendClose(): void {
    if (this.closeReason === 'OTHER' && !this.note.trim()) return;
    this.decide.emit({ action: 'CLOSE_WITHOUT_DIAGNOSIS', reason: this.closeReason, note: this.note.trim() || undefined });
  }

  sendAmend(): void {
    const decision = this.data.decision;
    if (!decision || this.amendReason.trim().length < 3) return;
    this.amend.emit({
      decisionId: decision.id,
      finalDisease: this.finalDisease,
      otherText: this.finalDisease === 'OTHER' ? this.otherText.trim() : undefined,
      reason: this.amendReason.trim(),
    });
  }

  badgeText(badge: string): string {
    return badge === 'AI_MATCHED' ? 'AI suggestion matched' : badge === 'DOCTOR_CHANGED' ? 'Doctor changed diagnosis' : badge === 'NO_AI_ANSWER' ? 'No AI answer' : 'Closed without diagnosis';
  }
}
