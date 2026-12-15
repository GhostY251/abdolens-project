import { Component, EventEmitter, Input, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { dateTime } from '@shared-ui';
import type { Conclusion, RadCatalog, RadReport } from '../../core/radiology.types';

/** The report being written (a new one or a saved draft). */
export interface ReportDraft {
  reportId: string | null;
  exam: string;
  technique: string;
  findings: string;
  impression: string;
  conclusion: Conclusion | null;
}

// The original report panel. Two modes:
//  - draft  : the radiologist writes, saves, signs.
//  - viewing: a signed report, read only; corrections are signed addenda.
@Component({
  selector: 'app-report-entry-panel',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './report-entry-panel.component.html',
  styleUrl: './report-entry-panel.component.scss',
})
export class ReportEntryPanelComponent {
  @Input() catalog: RadCatalog | null = null;
  @Input() draft: ReportDraft | null = null;
  @Input() viewing: RadReport | null = null;
  /** Who signs (the signed-in radiologist). */
  @Input() signer = '';
  @Input() signerRole = '';
  @Input() busy = false;
  @Input() dirty = false;
  /** The draft can be voided (only a saved draft). */
  @Input() canVoidDraft = false;

  @Output() edited = new EventEmitter<void>();
  @Output() saveDraft = new EventEmitter<void>();
  /** finish = true: sign AND mark radiology done (goes to the doctor and the AI). */
  @Output() sign = new EventEmitter<boolean>();
  @Output() voidReport = new EventEmitter<void>();
  @Output() addAddendum = new EventEmitter<string>();

  addendumText = '';
  readonly dateTime = dateTime;

  get missing(): string[] {
    const d = this.draft;
    if (!d) return [];
    const missing: string[] = [];
    if (!d.findings.trim()) missing.push('findings');
    if (!d.impression.trim()) missing.push('impression');
    if (!d.conclusion) missing.push('conclusion');
    return missing;
  }

  get examLabel(): string {
    const exam = this.draft?.exam ?? this.viewing?.exam;
    return this.catalog?.exams.find((e) => e.exam === exam)?.label ?? this.viewing?.examLabel ?? '';
  }

  get stateLabel(): string {
    if (this.viewing) return 'Signed';
    if (!this.draft?.reportId) return 'New report';
    return this.dirty ? 'Draft · not saved' : 'Draft · saved';
  }

  setConclusion(value: Conclusion): void {
    if (!this.draft) return;
    this.draft.conclusion = value;
    this.edited.emit();
  }

  submitAddendum(): void {
    const text = this.addendumText.trim();
    if (text.length < 3) return;
    this.addAddendum.emit(text);
    this.addendumText = '';
  }
}
