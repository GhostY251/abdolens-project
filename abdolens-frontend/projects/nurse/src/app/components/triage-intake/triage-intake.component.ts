import { Component, ViewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ApiService, DemoFooterComponent, type ApiError } from '@shared-ui';
import { PatientIdentificationCardComponent } from '../patient-identification-card/patient-identification-card.component';
import { ChiefComplaintCardComponent } from '../chief-complaint-card/chief-complaint-card.component';
import { PainScaleCardComponent } from '../pain-scale-card/pain-scale-card.component';
import { RedFlagsCardComponent } from '../red-flags-card/red-flags-card.component';
import { ObjectiveVitalsCardComponent } from '../objective-vitals-card/objective-vitals-card.component';
import { RiskPreviewCardComponent } from '../risk-preview-card/risk-preview-card.component';
import { RoutingActionBarComponent } from '../routing-action-bar/routing-action-bar.component';
import { NurseAssessmentCardComponent } from '../nurse-assessment-card/nurse-assessment-card.component';
import { TriageTrigger, UrgencyLevel } from '../../models/triage.model';

interface SaveResult { status: 'saved'; patient: { id: string; mrn: string; fullName: string }; admissionId: string; urgency: UrgencyLevel }
interface PossibleMatch { status: 'possible_match'; candidate: { id: string; mrn: string; fullName: string; dateOfBirth: string } }

const ORDER: UrgencyLevel[] = ['STANDARD', 'URGENT', 'CRITICAL'];
const LEVEL_LABEL: Record<UrgencyLevel, string> = { STANDARD: 'Standard', URGENT: 'Urgent', CRITICAL: 'Critical' };

// The nurse's whole job on ONE screen (the original design): fill the cards, press Save.
// The backend finds or creates the patient, opens (or reuses) the visit, runs the urgency
// rules and queues the AI. The lab assigns the bay.
@Component({
  selector: 'app-triage-intake',
  standalone: true,
  imports: [
    CommonModule,
    DemoFooterComponent,
    PatientIdentificationCardComponent,
    ChiefComplaintCardComponent,
    PainScaleCardComponent,
    RedFlagsCardComponent,
    ObjectiveVitalsCardComponent,
    RiskPreviewCardComponent,
    RoutingActionBarComponent,
    NurseAssessmentCardComponent
  ],
  templateUrl: './triage-intake.component.html',
  styleUrl: './triage-intake.component.scss',
})
export class TriageIntakeComponent {
  readonly levelLabel = LEVEL_LABEL;

  busy = false;
  error: string | null = null;
  saved: SaveResult | null = null;
  savedAt = '';
  showToast = false;
  match: PossibleMatch['candidate'] | null = null;
  private toastTimer: ReturnType<typeof setTimeout> | undefined;

  // ---- ViewChild references to every card ----
  @ViewChild(PatientIdentificationCardComponent) patientCard!: PatientIdentificationCardComponent;
  @ViewChild(ChiefComplaintCardComponent) chiefComplaintCard!: ChiefComplaintCardComponent;
  @ViewChild(PainScaleCardComponent) painCard!: PainScaleCardComponent;
  @ViewChild(RedFlagsCardComponent) redFlagsCard!: RedFlagsCardComponent;
  @ViewChild(ObjectiveVitalsCardComponent) vitalsCard!: ObjectiveVitalsCardComponent;
  @ViewChild(NurseAssessmentCardComponent) nurseCard!: NurseAssessmentCardComponent;

  constructor(private api: ApiService) {}

  // ========== LIVE RULES PREVIEW (same rules as the backend's nurse/rulesEngine.ts) ==========
  // Same answer => same object, so Angular sees no change between two checks.
  private rulesCache: { key: string; value: { level: UrgencyLevel; triggers: TriageTrigger[] } } | null = null;

  get rules(): { level: UrgencyLevel; triggers: TriageTrigger[] } {
    const value = this.computeRules();
    const key = JSON.stringify(value);
    if (this.rulesCache?.key !== key) this.rulesCache = { key, value };
    return this.rulesCache.value;
  }

  private computeRules(): { level: UrgencyLevel; triggers: TriageTrigger[] } {
    const triggers: TriageTrigger[] = [];
    let level: UrgencyLevel = 'STANDARD';
    if (!this.vitalsCard || !this.redFlagsCard || !this.painCard) return { level, triggers };
    const add = (next: UrgencyLevel, label: string, detail: string) => {
      triggers.push({ index: String(triggers.length + 1).padStart(2, '0'), label, detail });
      if (ORDER.indexOf(next) > ORDER.indexOf(level)) level = next;
    };
    const flags = this.redFlagsCard.flags.filter((f) => f.checked);
    if (flags.length) add('CRITICAL', 'Red flag', `${flags.map((f) => f.label).join(', ')}. Any red flag makes the patient Critical.`);
    const v = this.vitalsCard.numbers;
    if (v.systolic !== null && v.systolic < 90) add('CRITICAL', `Systolic ${v.systolic} mmHg`, 'Below 90 mmHg: possible shock.');
    if (v.spo2 !== null && v.spo2 < 90) add('CRITICAL', `SpO2 ${v.spo2}%`, 'Below 90%: low oxygen.');
    if (v.heartRate !== null && v.heartRate > 130) add('URGENT', `Heart rate ${v.heartRate} bpm`, 'Above 130 bpm.');
    const pain = this.painCard.selected;
    if (pain !== null && pain * 2 >= 8) add('URGENT', `Pain ${pain}/5`, 'Severe pain (4 or 5 out of 5).');
    if (v.temperatureC !== null && v.temperatureC >= 39) add('URGENT', `Temperature ${v.temperatureC} °C`, 'High fever (39 °C or more).');
    return { level, triggers };
  }

  private get nurseLevel(): UrgencyLevel | null {
    const level = this.nurseCard?.level;
    return level ? (level.toUpperCase() as UrgencyLevel) : null;
  }

  /** The level on save: the most severe of the rules and the nurse's choice. */
  get finalLevel(): UrgencyLevel {
    const nurse = this.nurseLevel;
    const rules = this.rules.level;
    return nurse && ORDER.indexOf(nurse) > ORDER.indexOf(rules) ? nurse : rules;
  }

  get raisedByNurse(): boolean {
    return this.finalLevel !== this.rules.level;
  }

  // ========== SAVE & ROUTE ==========
  onRoutePatient(confirmedPatientId?: string): void {
    const problems = this.problems();
    if (problems) {
      this.error = problems;
      return;
    }
    this.busy = true;
    this.error = null;
    this.match = null;
    this.api.post<SaveResult>('/nurse/patients', this.collectFormData(confirmedPatientId)).subscribe({
      next: (result) => {
        this.busy = false;
        this.saved = result;
        this.patientCard.mrn = result.patient.mrn;
        this.savedAt = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
        this.showToast = true;
        if (this.toastTimer) clearTimeout(this.toastTimer);
        this.toastTimer = setTimeout(() => (this.showToast = false), 8000);
      },
      error: (error: ApiError) => {
        this.busy = false;
        // 409 + "possible_match": same name and date of birth as a patient already registered.
        const candidate = (error.body as PossibleMatch | null)?.candidate ?? null;
        if (error.status === 409 && candidate) {
          this.match = candidate;
          return;
        }
        this.error = error.message;
      },
    });
  }

  /** "Not the same person": a national ID is the safe way to tell two people apart. */
  notSamePerson(): void {
    this.match = null;
    this.error = 'Not the same person: add the national ID (or check the name / date of birth), then save again.';
  }

  private problems(): string | null {
    const missing: string[] = [];
    if (!this.patientCard.fullName.trim()) missing.push('full name');
    if (!this.patientCard.dob) missing.push('date of birth');
    if (!this.chiefComplaintCard.complaintText.trim()) missing.push('chief complaint');
    if (missing.length) return `Fill in: ${missing.join(', ')}.`;
    const bad = this.vitalsCard.badBoxes;
    if (bad.length) return `Not a number: ${bad.join(', ')}.`;
    return null;
  }

  // ========== CLEAR FORM (next patient) ==========
  onClearForm(): void {
    this.patientCard.reset();
    this.chiefComplaintCard.reset();
    this.painCard.reset();
    this.redFlagsCard.reset();
    this.vitalsCard.reset();
    this.nurseCard.reset();
    this.saved = null;
    this.error = null;
    this.match = null;
    this.showToast = false;
  }

  // ========== COLLECT ALL DATA (only what was filled in; empty = not measured) ==========
  private collectFormData(confirmedPatientId?: string): Record<string, unknown> {
    const p = this.patientCard;
    const c = this.chiefComplaintCard;
    const v = this.vitalsCard.numbers;
    const body: Record<string, unknown> = {
      fullName: p.fullName.trim(),
      dateOfBirth: p.dob,
      sex: p.sex === 'F' ? 'FEMALE' : 'MALE',
      arrivalMode: p.arrivalMode === 'EMS' ? 'EMS' : 'WALK_IN',
      allergies: p.allergies.map((a) => ({ substance: a.substance, severity: a.severity.toUpperCase() })),
      chiefComplaint: c.complaintText.trim(),
      symptoms: c.selectedSymptoms,
      painLocation: c.painLocation,
      redFlags: this.redFlagsCard.selected,
      fio2Percent: Math.round(Math.min(100, Math.max(21, this.vitalsCard.fio2 || 21))),
    };
    const put = (key: string, value: unknown) => {
      if (value !== null && value !== undefined && value !== '') body[key] = value;
    };
    put('nationalId', p.nationalId.trim());
    put('onsetHoursAgo', c.onsetHours);
    put('painScore', this.painCard.selected === null ? null : this.painCard.selected * 2); // 0-5 on screen -> 0-10 saved
    put('otherFindings', c.otherFindings.trim());
    put('suggestedLabs', c.labOrder.trim());
    put('heartRate', v.heartRate === null ? null : Math.round(v.heartRate));
    put('systolic', v.systolic === null ? null : Math.round(v.systolic));
    put('diastolic', v.diastolic === null ? null : Math.round(v.diastolic));
    put('temperatureC', v.temperatureC);
    put('spo2', v.spo2 === null ? null : Math.round(v.spo2));
    put('respiratoryRate', v.respiratoryRate === null ? null : Math.round(v.respiratoryRate));
    put('heightInches', this.vitalsCard.heightIn);
    put('weightLbs', this.vitalsCard.weightLbs);
    put('nurseUrgency', this.nurseLevel);
    put('nurseNote', this.nurseCard.nurseNote.trim());
    put('confirmedPatientId', confirmedPatientId);
    return body;
  }

  // ========== WRISTBAND ==========
  onPrintWristband(): void {
    const saved = this.saved;
    if (!saved) return;
    const win = window.open('', '_blank', 'width=520,height=260');
    if (!win) return;
    const esc = (text: string) => text.replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]!);
    const allergies = this.patientCard.allergies.map((a) => a.substance).join(', ') || 'None known';
    win.document.write(`<html><head><title>Wristband</title></head><body style="font-family:Arial;padding:16px">
      <div style="border:2px solid #000;border-radius:12px;padding:12px 16px;width:420px">
        <div style="font-size:18px;font-weight:bold">${esc(saved.patient.fullName)}</div>
        <div style="font-family:monospace;font-size:16px">MRN ${esc(saved.patient.mrn)} · DOB ${esc(this.patientCard.dob)}</div>
        <div style="margin-top:6px;color:#b00020;font-weight:bold">Allergies: ${esc(allergies)}</div>
      </div><script>window.print();</script></body></html>`);
    win.document.close();
  }

  closeToast(): void {
    this.showToast = false;
  }
}
