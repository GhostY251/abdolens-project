import { Component, OnDestroy, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Observable } from 'rxjs';
import { DemoFooterComponent, TimelineEvent, VitalReading, clock, enumLabel, waited, type ApiError } from '@shared-ui';
import { LabApiService } from '../../core/lab-api.service';
import type { Bay, CatalogTest, LabCatalog, LabDetail, LabQueueRow, LabResult } from '../../core/lab.types';
import { CriticalTrigger, LabAcuity, LabCategory, LabCategoryField, LabQueueItem } from '../../models/lab.model';
import { LabQueueComponent } from '../lab-queue/lab-queue.component';
import { PatientLabHeaderComponent } from '../patient-lab-header/patient-lab-header.component';
import { TriageContextCardComponent } from '../triage-context-card/triage-context-card.component';
import { AlertMode, CriticalAlertCardComponent } from '../critical-alert-card/critical-alert-card.component';
import { LabEntryFormComponent } from '../lab-entry-form/lab-entry-form.component';
import { DownstreamIntegrationComponent, LabSummary } from '../downstream-integration/downstream-integration.component';

// Icons and plain-language sub-labels of the original design, per catalog category.
const CATEGORY_LOOK: Record<string, { icon: string; sub: string }> = {
  'Liver enzymes': { icon: 'health_metrics', sub: 'Proteins that leak when liver or bile-duct cells are hurt' },
  'Liver function': { icon: 'water_drop', sub: 'How well the liver clears bile and makes proteins' },
  Coagulation: { icon: 'bloodtype', sub: 'How fast blood clots' },
  'Pancreatic enzymes': { icon: 'emergency', sub: 'Digestive enzymes — very high in pancreatitis' },
  'Blood count': { icon: 'science', sub: 'Red cells, platelets and white cells' },
  'Inflammation & sugar': { icon: 'local_fire_department', sub: 'Whole-body inflammation and blood sugar' },
  'Perfusion & cardiac': { icon: 'favorite', sub: 'Tissue oxygen delivery & heart muscle injury' },
  'Kidney function': { icon: 'nephrology', sub: 'How well the kidneys filter waste' },
  'Electrolytes & minerals': { icon: 'bolt', sub: 'Salts and minerals that balance fluids, nerves and muscles' },
};

const EVENT_TEXT: Record<string, string> = {
  BAY_ASSIGNED: 'Placed in a bay',
  BAY_RELEASED: 'Bay released',
  URGENCY_RAISED: 'Urgency raised by the lab values',
  URGENCY_DOWNGRADED: 'Downgraded to Standard',
  FORWARDED_TO_RADIOLOGY: 'Forwarded to radiology & attending',
  COMPLETED: 'Lab results done',
  REOPENED: 'Lab reopened',
};

interface Ask { title: string; text: string; placeholder: string; required: boolean; confirm: string; danger?: boolean; run: (text: string) => void }

// The lab screen (original Stitch design) on the real API:
//  queue (urgent / routine) -> patient header (bay, label) -> triage context -> alert card -> entry form,
//  and on the right where the patient goes next + the real lab timeline.
@Component({
  selector: 'app-lab-dashboard',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    DemoFooterComponent,
    LabQueueComponent,
    PatientLabHeaderComponent,
    TriageContextCardComponent,
    CriticalAlertCardComponent,
    LabEntryFormComponent,
    DownstreamIntegrationComponent,
  ],
  templateUrl: './lab-dashboard.component.html',
  styleUrl: './lab-dashboard.component.scss',
})
export class LabDashboardComponent implements OnInit, OnDestroy {
  rows: LabQueueRow[] = [];
  urgentItems: LabQueueItem[] = [];
  routineItems: LabQueueItem[] = [];
  activeId: string | null = null;

  catalog: LabCatalog | null = null;
  bays: Bay[] = [];
  detail: LabDetail | null = null;
  categories: LabCategory[] = [];
  typedCount = 0;

  alertHidden = false;
  loading = false;
  loadingText = '';
  ask: Ask | null = null;
  toastVisible = false;
  toastMessage = '';
  toastTone: 'ok' | 'warn' | 'error' = 'ok';
  private toastTimer: ReturnType<typeof setTimeout> | undefined;
  private timer: ReturnType<typeof setInterval> | undefined;

  constructor(private api: LabApiService) {}

  ngOnInit(): void {
    this.api.catalog().subscribe((catalog) => {
      this.catalog = catalog;
      if (this.detail) this.categories = this.buildCategories(this.detail);
    });
    this.loadQueue(true);
    this.loadBays();
    this.timer = setInterval(() => this.loadQueue(false), 10_000);
  }

  ngOnDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  // ---------------------------------------------------------------- queue

  loadQueue(first: boolean): void {
    this.api.queue('all').subscribe({
      next: ({ queue }) => {
        this.rows = queue;
        const items = queue.map((row) => this.toQueueItem(row));
        this.urgentItems = items.filter((item) => item.acuity !== 'standard');
        this.routineItems = items.filter((item) => item.acuity === 'standard');
        if (first && queue.length) this.open(queue[0]!.admissionId);
      },
      error: (error: ApiError) => this.showToast(error.message, 'error'),
    });
  }

  private toQueueItem(row: LabQueueRow): LabQueueItem {
    return {
      id: row.admissionId,
      name: row.patient.fullName,
      age: row.patient.ageYears,
      sex: row.patient.sex === 'FEMALE' ? 'F' : 'M',
      bay: row.bay?.code ?? '',
      elapsed: waited(row.waitingMinutes),
      acuity: row.urgency.toLowerCase() as LabAcuity,
      statusLabel: row.labStatus === 'IN_PROGRESS' ? `In Progress · ${row.testsEntered.length} tests` : 'Awaiting Entry',
      complaint: row.chiefComplaint ?? '',
      waitingAlert: row.waitingMinutes > 120,
      waitingMinutes: row.waitingMinutes,
    };
  }

  loadBays(): void {
    this.api.bays().subscribe({ next: ({ bays }) => (this.bays = bays) });
  }

  selectPatient(item: LabQueueItem): void {
    this.open(item.id);
  }

  open(admissionId: string): void {
    if (this.typedCount && this.activeId !== admissionId && !confirm('Leave this patient? The values you typed but did not save are lost.')) return;
    this.activeId = admissionId;
    this.alertHidden = false;
    this.typedCount = 0;
    this.api.detail(admissionId).subscribe({
      next: (detail) => this.apply(detail),
      error: (error: ApiError) => this.showToast(error.message, 'error'),
    });
  }

  private apply(detail: LabDetail): void {
    this.detail = detail;
    this.categories = this.buildCategories(detail);
    this.typedCount = 0;
  }

  // ---------------------------------------------------------------- what the components show

  get acuity(): LabAcuity {
    return (this.detail?.admission.urgency.toLowerCase() ?? 'standard') as LabAcuity;
  }

  get headerName(): string {
    const p = this.detail!.patient;
    return `${p.fullName}, ${p.ageYears} ${p.sex === 'FEMALE' ? 'F' : 'M'}`;
  }

  get availableBays(): string[] {
    return this.bays.filter((bay) => bay.status === 'FREE').map((bay) => bay.code);
  }

  get statusText(): { lab: string; radiology: string } {
    const a = this.detail!.admission;
    const label = (s: string) => (s === 'NOT_REQUESTED' ? 'Not requested' : s === 'IN_PROGRESS' ? 'In progress' : s === 'PENDING' ? (a.labStatus === s ? 'Waiting' : 'Requested') : 'Done');
    return { lab: label(a.labStatus), radiology: label(a.radiologyStatus) };
  }

  get progressLine(): string {
    const d = this.detail!;
    const parts: string[] = [];
    if (d.triage) parts.push(`Triage ${clock(d.triage.signedAt)}`);
    const first = d.results.map((r) => r.readings[0]?.enteredAt).filter(Boolean).sort()[0];
    if (first) parts.push(`Lab started ${clock(first)}`);
    parts.push(`${d.results.length} test${d.results.length === 1 ? '' : 's'} entered`);
    return parts.join(' · ');
  }

  get painLine(): string {
    const t = this.detail?.triage;
    if (!t) return '';
    const parts: string[] = [];
    if (t.painScore !== null) parts.push(`Pain ${t.painScore}/10`);
    if (t.painLocation.length) parts.push(t.painLocation.map((l) => (l.length <= 3 ? l : enumLabel(l))).join(', '));
    if (t.onsetHoursAgo !== null) parts.push(`onset ${t.onsetHoursAgo} h before arrival`);
    return parts.join(' · ');
  }

  get redFlags(): string[] {
    return (this.detail?.triage?.redFlags ?? []).map(enumLabel);
  }

  get suggestedLabs(): string[] {
    return (this.detail?.triage?.suggestedLabs ?? '')
      .split(/[,;\n]+/)
      .map((item) => item.trim())
      .filter(Boolean);
  }

  get vitals(): VitalReading[] {
    const v = this.detail?.triage?.vitals;
    if (!v) return [];
    const out: VitalReading[] = [];
    if (v.heartRate !== null) out.push({ label: 'Heart Rate', value: v.heartRate, unit: 'bpm', flag: v.heartRate > 130 ? 'critical' : v.heartRate > 100 ? 'high' : v.heartRate < 50 ? 'low' : 'normal', note: v.heartRate > 100 ? 'Tachycardia ▲' : v.heartRate < 50 ? 'Bradycardia ▼' : 'Normal' });
    if (v.systolic !== null) out.push({ label: 'Blood Pressure', value: `${v.systolic}/${v.diastolic ?? '—'}`, unit: '', flag: v.systolic < 90 ? 'critical' : v.systolic > 140 ? 'high' : 'normal', note: v.systolic < 90 ? 'Hypotension ▼' : v.systolic > 140 ? 'Hypertensive ▲' : 'Normotensive' });
    if (v.temperatureC !== null) out.push({ label: 'Core Temp', value: v.temperatureC, unit: '°C', flag: v.temperatureC >= 39 ? 'critical' : v.temperatureC >= 38 ? 'high' : v.temperatureC < 36 ? 'low' : 'normal', note: v.temperatureC >= 38 ? 'Febrile ▲' : v.temperatureC < 36 ? 'Hypothermia ▼' : 'Afebrile' });
    if (v.spo2 !== null) out.push({ label: 'Oxygenation', value: v.spo2, unit: '%', flag: v.spo2 < 90 ? 'critical' : v.spo2 < 95 ? 'low' : 'normal', note: (v.fio2Percent ?? 21) <= 21 ? 'Room Air' : `${v.fio2Percent}% O2` });
    if (v.respiratoryRate !== null) out.push({ label: 'Resp Rate', value: v.respiratoryRate, unit: '/min', flag: v.respiratoryRate > 24 ? 'critical' : v.respiratoryRate > 20 ? 'high' : 'normal', note: v.respiratoryRate > 20 ? 'Tachypnea ▲' : 'Normal' });
    return out;
  }

  // The alert card: which situation, and its colour.
  get alertMode(): AlertMode | null {
    const d = this.detail;
    if (!d) return null;
    if (d.alert?.kind === 'CRITICAL_FINDINGS' || d.alert?.kind === 'URGENT_FINDINGS') return 'findings';
    if (d.alert?.kind === 'NEEDS_DECISION') return 'decision';
    if (d.admission.urgency !== 'STANDARD' && d.results.length === 0) return 'awaiting';
    if (d.admission.urgency === 'STANDARD' && d.results.length > 0) return 'clear';
    return null;
  }

  get alertAcuity(): LabAcuity {
    const kind = this.detail?.alert?.kind;
    if (kind === 'CRITICAL_FINDINGS') return 'critical';
    if (kind === 'URGENT_FINDINGS') return 'urgent';
    return this.acuity;
  }

  get triggers(): CriticalTrigger[] {
    const d = this.detail;
    if (!d) return [];
    if (d.alert?.findings.length) {
      return d.alert.findings.map((f) => ({
        icon: f.level === 'CRITICAL' ? 'crisis_alert' : 'priority_high',
        boldText: `${f.title}:`,
        text: f.detail,
      }));
    }
    // No lab finding: say why the patient is urgent/critical (from triage).
    const out: CriticalTrigger[] = this.redFlags.map((flag) => ({ icon: 'report', boldText: `Red flag at triage: ${flag}.`, text: 'Any red flag makes the patient Critical.' }));
    for (const vital of this.vitals.filter((v) => v.flag === 'critical')) {
      out.push({ icon: 'monitor_heart', boldText: `${vital.label} ${vital.value}${vital.unit ? ' ' + vital.unit : ''}:`, text: vital.note ?? '' });
    }
    if (!out.length && this.detail!.admission.urgency !== 'STANDARD') {
      out.push({ icon: 'assignment_ind', boldText: `${enumLabel(this.detail!.admission.urgency)} from triage:`, text: 'set by the nurse or the triage rules.' });
    }
    return out;
  }

  get forwarded(): boolean {
    return this.detail?.admission.radiologyStatus !== 'NOT_REQUESTED';
  }

  get forwardEvent() {
    return [...(this.detail?.events ?? [])].reverse().find((e) => e.type === 'FORWARDED_TO_RADIOLOGY') ?? null;
  }

  get timeline(): TimelineEvent[] {
    const d = this.detail;
    if (!d) return [];
    const out: TimelineEvent[] = [];
    if (d.triage) out.push({ time: clock(d.triage.signedAt), text: `Registered at triage by ${d.triage.signedBy.fullName}${d.triage.redFlags.length ? ' — red flag' : ''}.` });
    const firstReading = d.results.flatMap((r) => r.readings).sort((a, b) => a.enteredAt.localeCompare(b.enteredAt))[0];
    const events = [...d.events].sort((a, b) => a.doneAt.localeCompare(b.doneAt));
    const items: { at: string; event: TimelineEvent }[] = events.map((e) => {
      const base = EVENT_TEXT[e.type] ?? enumLabel(e.type);
      const text = e.type === 'BAY_ASSIGNED' && e.note ? e.note : e.type.startsWith('URGENCY') && e.urgencyAfter ? `${base} → ${enumLabel(e.urgencyAfter)}` : base;
      const tone = e.type === 'URGENCY_RAISED' ? 'tertiary' : e.type === 'FORWARDED_TO_RADIOLOGY' ? 'amber' : e.type === 'COMPLETED' ? 'primary' : 'secondary';
      return { at: e.doneAt, event: { time: clock(e.doneAt), text: `${text}${e.note && e.type !== 'BAY_ASSIGNED' ? ` — "${e.note}"` : ''} (${e.doneBy.fullName})`, dotColor: tone, emphasis: e.type === 'URGENCY_RAISED' || e.type === 'FORWARDED_TO_RADIOLOGY' } };
    });
    if (firstReading) items.push({ at: firstReading.enteredAt, event: { time: clock(firstReading.enteredAt), text: `Lab started — first value entered by ${firstReading.enteredBy.fullName}.` } });
    items.sort((a, b) => a.at.localeCompare(b.at));
    out.push(...items.map((i) => i.event));
    if (out.length) out[out.length - 1]!.active = d.admission.labStatus !== 'DONE' && !d.admission.readOnly;
    return out;
  }

  get summary(): LabSummary {
    const results = this.detail?.results ?? [];
    const last = results.map((r) => ({ at: r.lastEnteredAt, by: r.lastEnteredBy })).sort((a, b) => b.at.localeCompare(a.at))[0];
    return {
      entered: results.length,
      abnormal: results.filter((r) => r.flag !== 'NORMAL').length,
      critical: results.filter((r) => r.flag.startsWith('CRITICAL')).length,
      lastEntry: last ? `${clock(last.at)} · ${last.by.fullName}` : '',
    };
  }

  // ---------------------------------------------------------------- the 26 tests for the entry form

  private ordered(test: CatalogTest, order: string): boolean {
    if (!order) return false;
    const names = [test.label.toLowerCase(), test.test.toLowerCase().replaceAll('_', ' '), test.dataset.replaceAll('_', ' ')];
    if (names.some((name) => order.includes(name))) return true;
    const panels: Record<string, string[]> = {
      cbc: ['WBC', 'HEMOGLOBIN', 'PLATELETS'],
      lft: ['ALT', 'AST', 'ALP', 'GGT', 'BILIRUBIN_TOTAL', 'BILIRUBIN_DIRECT', 'ALBUMIN'],
      bmp: ['SODIUM', 'POTASSIUM', 'CREATININE', 'BUN', 'GLUCOSE', 'CALCIUM'],
      coag: ['INR', 'PT', 'PTT'],
    };
    return Object.entries(panels).some(([panel, tests]) => order.includes(panel) && tests.includes(test.test));
  }

  private toFlag(result: LabResult | undefined): LabCategoryField['flag'] {
    if (!result) return 'normal';
    if (result.flag.startsWith('CRITICAL')) return 'critical';
    if (result.flag.endsWith('LOW')) return 'low';
    if (result.flag !== 'NORMAL') return 'high';
    return 'normal';
  }

  private range(test: { refLow: number | null; refHigh: number | null }): string {
    if (test.refLow !== null && test.refHigh !== null) return `${test.refLow} - ${test.refHigh}`;
    if (test.refHigh !== null) return `< ${test.refHigh}`;
    if (test.refLow !== null) return `> ${test.refLow}`;
    return '';
  }

  private buildCategories(detail: LabDetail): LabCategory[] {
    const tests = this.catalog?.tests ?? [];
    const order = (detail.triage?.suggestedLabs ?? '').toLowerCase();
    const groups: LabCategory[] = [];
    for (const test of tests) {
      let group = groups.find((g) => g.title === test.category);
      if (!group) {
        const look = CATEGORY_LOOK[test.category] ?? { icon: 'science', sub: '' };
        groups.push((group = { title: test.category, icon: look.icon, subLabel: look.sub, fields: [], defaultOpen: false }));
      }
      const result = detail.results.find((r) => r.test === test.test);
      const saved = result ? String(result.current) : '';
      group.fields.push({
        test: test.test,
        label: test.label,
        value: saved,
        savedValue: saved,
        unit: test.unit,
        refRange: this.range(test),
        flag: this.toFlag(result),
        flagLabel: '',
        ...(result ? { min: String(result.min), max: String(result.max) } : {}),
      });
      if (result || this.ordered(test, order)) group.defaultOpen = true;
    }
    for (const group of groups) {
      group.subLabel = `${group.subLabel}${group.subLabel ? ' · ' : ''}${group.fields.length} tests`;
      if (group.fields.some((f) => f.savedValue && f.flag === 'critical')) group.flagTag = 'Critical Breaches';
    }
    return groups;
  }

  onValueEdited(form: LabEntryFormComponent): void {
    this.typedCount = form.typed.length;
  }

  // ---------------------------------------------------------------- actions (every reply = fresh detail)

  private run(call: Observable<LabDetail>, busyText: string, success: string | ((d: LabDetail) => string)): void {
    this.loading = true;
    this.loadingText = busyText;
    call.subscribe({
      next: (detail) => {
        this.loading = false;
        this.apply(detail);
        this.alertHidden = false;
        this.showToast(typeof success === 'string' ? success : success(detail), 'ok');
        this.loadQueue(false);
        this.loadBays();
      },
      error: (error: ApiError) => {
        this.loading = false;
        this.showToast(error.message, 'error');
      },
    });
  }

  saveProgress(values: { test: string; value: number }[]): void {
    if (!this.activeId || !values.length) return;
    this.run(this.api.saveResults(this.activeId, values), 'Saving values…', (d) => `Saved ${d.saved?.length ?? values.length} value(s).${d.unchanged?.length ? ` ${d.unchanged.length} unchanged.` : ''}`);
  }

  complete(values: { test: string; value: number }[]): void {
    if (!this.activeId) return;
    this.run(this.api.complete(this.activeId, values), 'Submitting results…', 'Lab results done. The doctor and the AI have them now.');
  }

  // "Verify & Submit" on the alert card = the form's "Save results (done)" with what is typed.
  verifyAll(form: LabEntryFormComponent): void {
    form.onComplete();
  }

  forward(): void {
    const id = this.activeId;
    if (!id) return;
    const findings = this.detail?.alert?.findings.map((f) => f.title).join('; ') ?? '';
    this.ask = {
      title: 'Forward to radiology & the attending doctor',
      text: findings ? `Please check: ${findings}` : '',
      placeholder: 'What should radiology look for? (the radiologist reads this)',
      required: false,
      confirm: 'Forward',
      run: (note) => this.run(this.api.forward(id, note || undefined), 'Forwarding…', 'Sent to radiology and to the attending doctor.'),
    };
  }

  downgrade(): void {
    const id = this.activeId;
    if (!id) return;
    this.ask = {
      title: 'Downgrade this patient to Standard?',
      text: '',
      placeholder: 'Optional note (why the labs show it is not urgent)',
      required: false,
      confirm: 'Downgrade',
      run: (note) => this.run(this.api.downgrade(id, note || undefined), 'Downgrading…', 'Patient downgraded to Standard.'),
    };
  }

  onAcuityChange(level: LabAcuity): void {
    if (level === 'standard') this.downgrade();
  }

  onBayChange(code: string): void {
    const bay = this.bays.find((b) => b.code === code);
    if (this.activeId && bay) this.run(this.api.setBay(this.activeId, bay.id), 'Assigning bay…', `${code} assigned.`);
  }

  voidValue(test: string): void {
    const result = this.detail?.results.find((r) => r.test === test);
    const reading = result?.readings[result.readings.length - 1];
    if (!result || !reading) return;
    this.ask = {
      title: `Void ${result.label} ${reading.value} ${result.unit}?`,
      text: '',
      placeholder: 'Why? (e.g. typing error, haemolysed sample)',
      required: true,
      confirm: 'Void value',
      danger: true,
      run: (reason) => this.run(this.api.voidReading(reading.id, reason), 'Voiding…', `${result.label} ${reading.value} voided. Type the right value and save.`),
    };
  }

  reopen(): void {
    const id = this.activeId;
    if (!id) return;
    this.ask = { title: 'Reopen the lab for this patient?', text: '', placeholder: 'Why? (e.g. add a late result, fix a value)', required: true, confirm: 'Reopen', run: (reason) => this.run(this.api.reopen(id, reason), 'Reopening…', 'Lab reopened.') };
  }

  confirmAsk(): void {
    const ask = this.ask;
    if (!ask || (ask.required && ask.text.trim().length < 3)) return;
    this.ask = null;
    ask.run(ask.text.trim());
  }

  showToast(message: string, tone: 'ok' | 'warn' | 'error'): void {
    this.toastMessage = message;
    this.toastTone = tone;
    this.toastVisible = true;
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => (this.toastVisible = false), tone === 'ok' ? 3000 : 6000);
  }
}
