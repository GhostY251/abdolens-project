import { Component, OnDestroy, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Observable } from 'rxjs';
import { clock, enumLabel, initials, minutesSince, SessionService, sexShort, waited, type ApiError } from '@shared-ui';
import { RadiologyQueueComponent } from '../../components/radiology-queue/radiology-queue.component';
import { PatientRibbonComponent } from '../../components/patient-ribbon/patient-ribbon.component';
import { ClinicalContextCardComponent } from '../../components/clinical-context-card/clinical-context-card.component';
import { ReportDraft, ReportEntryPanelComponent } from '../../components/report-entry-panel/report-entry-panel.component';
import { AuditTimelineComponent } from '../../components/audit-timeline/audit-timeline.component';
import { DownstreamReceptorsComponent } from '../../components/downstream-receptors/downstream-receptors.component';
import { AuditEntry, DownstreamItem, LabTrigger, RadAcuity, RadQueueItem, VitalReading } from '../../models/radiology.model';
import { RadiologyApiService } from '../../core/radiology-api.service';
import type { RadCatalog, RadDetail, RadQueue, RadQueueRow, RadReport } from '../../core/radiology.types';

interface Ask { title: string; text: string; placeholder: string; required: boolean; confirm: string; danger?: boolean; run: (text: string) => void }

// The radiologist's screen, in the original design: queue | patient + report | timeline.
// PRIVACY: radiology never receives vitals, lab values or the nurse's exam text. It sees who
// the patient is, allergies (contrast), why the exam was asked, and writes the report.
@Component({
  selector: 'app-radiology-dashboard',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    RadiologyQueueComponent,
    PatientRibbonComponent,
    ClinicalContextCardComponent,
    ReportEntryPanelComponent,
    AuditTimelineComponent,
    DownstreamReceptorsComponent,
  ],
  templateUrl: './radiology-dashboard.component.html',
  styleUrl: './radiology-dashboard.component.scss',
})
export class RadiologyDashboardComponent implements OnInit, OnDestroy {
  queue: RadQueue | null = null;
  catalog: RadCatalog | null = null;
  detail: RadDetail | null = null;
  activeId = '';

  /** Queue cards for the original queue component. */
  urgentItems: RadQueueItem[] = [];
  routineItems: RadQueueItem[] = [];

  /** View-models for the original cards, rebuilt when the visit changes. */
  ribbonAllergies: string[] = [];
  contextTiles: VitalReading[] = [];
  allergyTiles: LabTrigger[] = [];
  requestNote = '';
  auditEntries: AuditEntry[] = [];
  downstreamItems: DownstreamItem[] = [];

  draft: ReportDraft | null = null; // the report being written
  viewing: RadReport | null = null; // a signed report, read only
  dirty = false;
  busy = false;
  ask: Ask | null = null;

  /** Toast UI */
  toastMessage = '';
  toastVisible = false;
  toastTone: 'ok' | 'warn' | 'error' = 'ok';
  private toastTimer: ReturnType<typeof setTimeout> | null = null;
  private timer: ReturnType<typeof setInterval> | undefined;

  readonly clock = clock;
  readonly enumLabel = enumLabel;
  readonly initials = initials;

  constructor(private api: RadiologyApiService, private session: SessionService) {}

  ngOnInit(): void {
    this.api.catalog().subscribe((catalog) => (this.catalog = catalog));
    this.loadQueue(true);
    this.timer = setInterval(() => this.loadQueue(false), 10_000);
  }

  ngOnDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  get signer(): string {
    return this.session.staff()?.fullName ?? '';
  }

  get signerRole(): string {
    const code = this.session.staff()?.staffCode;
    return code ? `Radiologist · Staff ID ${code}` : 'Radiologist';
  }

  get acuity(): RadAcuity {
    return (this.detail?.admission.urgency.toLowerCase() ?? 'standard') as RadAcuity;
  }

  // ---------------------------------------------------------------- queue

  loadQueue(first: boolean): void {
    this.api.queue().subscribe({
      next: (queue) => {
        this.queue = queue;
        const items = queue.queue.map((row) => this.toQueueItem(row));
        this.urgentItems = items.filter((i) => i.urgent);
        this.routineItems = items.filter((i) => !i.urgent);
        if (first && queue.queue.length) this.open(queue.queue[0]!.admissionId);
      },
      error: (error: ApiError) => this.showToast(error.message, 'error'),
    });
  }

  private toQueueItem(row: RadQueueRow): RadQueueItem {
    const acuity = row.urgency.toLowerCase() as RadAcuity;
    const lastExam = row.exams[row.exams.length - 1];
    const inProgress = row.radiologyStatus === 'IN_PROGRESS';
    return {
      id: row.admissionId,
      patient: `${row.patient.fullName}, ${row.patient.ageYears} ${sexShort(row.patient.sex)}`,
      bay: row.bay?.code ?? 'No bay',
      elapsed: `${waited(row.waitingMinutes)} waiting`,
      urgent: acuity !== 'standard',
      acuity,
      elapsedHot: acuity !== 'standard',
      badge: '',
      badgeTone: 'soft',
      trigger: { highlight: row.requestedBy ? (row.requestedBy.source === 'LAB' ? 'Lab:' : 'Doctor:') : 'Request:', text: row.reason ?? 'No note from the requester' },
      study: lastExam?.label ?? row.suggestedExam?.label ?? 'Exam not chosen yet',
      studyIcon: 'radiology',
      summary: row.reason ?? 'No note from the requester',
      accession: `MRN ${row.patient.mrn}`,
      status: inProgress ? 'In Progress' : 'Awaiting Report',
      statusTone: inProgress ? 'amber' : acuity === 'critical' ? 'error' : 'neutral',
    };
  }

  selectPatient(item: RadQueueItem): void {
    this.open(item.id);
  }

  open(admissionId: string): void {
    if (this.dirty && this.activeId !== admissionId && !confirm('Leave this report? Unsaved text is lost.')) return;
    this.activeId = admissionId;
    this.draft = null;
    this.viewing = null;
    this.dirty = false;
    this.api.detail(admissionId).subscribe({
      next: (detail) => this.apply(detail),
      error: (error: ApiError) => this.showToast(error.message, 'error'),
    });
  }

  // ---------------------------------------------------------------- one visit

  // Redraw from a reply. The editor opens the first draft, else the newest signed report.
  private apply(detail: RadDetail, keepReportId?: string | null): void {
    this.detail = detail;
    this.dirty = false;
    this.buildCards(detail);
    const wanted = keepReportId ? detail.reports.find((report) => report.id === keepReportId) : undefined;
    const draft = wanted?.status === 'DRAFT' ? wanted : detail.reports.find((report) => report.status === 'DRAFT');
    if (wanted?.status === 'SIGNED') this.showReport(wanted);
    else if (draft) this.edit(draft);
    else if (detail.reports.length) this.showReport(detail.reports[detail.reports.length - 1]!);
    else if (detail.actions.canCreateReport) this.newReport();
    else {
      this.draft = null;
      this.viewing = null;
    }
  }

  private buildCards(d: RadDetail): void {
    this.ribbonAllergies = d.patient.allergies.map((a) => a.substance);
    const r = d.request;
    const waitedMin = minutesSince(r?.at ?? d.admission.arrivedAt);
    this.contextTiles = [
      { label: 'Requested by', value: r ? (r.source === 'LAB' ? 'Lab' : 'Doctor') : '—', unit: '', flag: 'normal' },
      { label: 'Requested at', value: r ? clock(r.at) : '—', unit: '', flag: 'normal' },
      d.admission.radiologyStatus === 'DONE'
        ? { label: 'Status', value: 'Done', unit: '✓', flag: 'normal' }
        : { label: 'Waiting', value: waited(waitedMin), unit: '', flag: waitedMin > 60 ? 'high' : 'normal' },
      { label: 'Allergies', value: d.patient.allergies.length, unit: d.patient.allergies.length ? '▲' : '', flag: d.patient.allergies.length ? 'high' : 'normal' },
    ];
    const tone = (severity: string): LabTrigger['tone'] => (severity === 'SEVERE' ? 'critical' : severity === 'MODERATE' ? 'warn' : 'normal');
    this.allergyTiles = d.patient.allergies.map((a) => ({
      title: a.substance,
      sub: `${enumLabel(a.severity)}${a.reaction ? ' · ' + a.reaction : ''}`,
      tone: tone(a.severity),
    }));
    this.requestNote = r
      ? `${r.by.fullName} (${r.source === 'LAB' ? 'Lab' : 'Doctor'}), ${clock(r.at)}${r.suggestedExam ? ' · suggested exam: ' + r.suggestedExam.label : ''}`
      : '';
    const last = d.timeline.length - 1;
    this.auditEntries = d.timeline.map((e, i) => ({
      time: clock(e.at),
      tone: /critical|alert/i.test(e.label) ? 'critical' : i === last ? 'active' : 'normal',
      text: `${e.label}${e.by ? ' — ' + e.by.fullName : ''}`,
      tail: e.note ? `"${e.note}"` : undefined,
    }));
    const signed = d.reports.filter((x) => x.status === 'SIGNED').length;
    this.downstreamItems = [
      {
        icon: 'person', iconTone: 'primary', title: 'Doctor',
        text: d.admission.radiologyStatus === 'DONE' ? 'Has the signed report on the doctor dashboard' : 'Sees the report once you sign and send it',
      },
      {
        icon: 'neurology', iconTone: 'container', title: 'AI Diagnostic Engine',
        text: signed ? 'Reads the signed findings and updates its answer by itself' : 'Waits for the signed findings text',
      },
      {
        icon: 'outgoing_mail', iconTone: 'tertiary', title: 'Requested by',
        text: r ? `${r.by.fullName} (${r.source === 'LAB' ? 'Lab' : 'Doctor'})` : 'No request on file',
      },
    ];
  }

  newReport(): void {
    const suggested = this.detail?.request?.suggestedExam?.exam;
    this.draft = { reportId: null, exam: suggested ?? 'ULTRASOUND_ABDOMEN', technique: '', findings: '', impression: '', conclusion: null };
    this.viewing = null;
    this.dirty = false;
  }

  edit(report: RadReport): void {
    this.draft = { reportId: report.id, exam: report.exam, technique: report.technique ?? '', findings: report.findings ?? '', impression: report.impression ?? '', conclusion: report.conclusion };
    this.viewing = null;
    this.dirty = false;
  }

  showReport(report: RadReport): void {
    this.viewing = report;
    this.draft = null;
  }

  pickReport(report: RadReport): void {
    if (this.dirty && !confirm('Leave this report? Unsaved text is lost.')) return;
    if (report.status === 'DRAFT') this.edit(report);
    else this.showReport(report);
  }

  get canVoidDraft(): boolean {
    const id = this.draft?.reportId;
    return !!id && !!this.detail?.reports.find((r) => r.id === id)?.actions.canVoid;
  }

  private fields(draft: ReportDraft) {
    return { exam: draft.exam, technique: draft.technique, findings: draft.findings, impression: draft.impression, conclusion: draft.conclusion };
  }

  // ---------------------------------------------------------------- report writes

  private run(call: Observable<RadDetail>, success: string, keep?: (detail: RadDetail) => string | null): void {
    this.busy = true;
    call.subscribe({
      next: (detail) => {
        this.busy = false;
        this.apply(detail, keep ? keep(detail) : null);
        this.showToast(success, 'ok');
        this.loadQueue(false);
      },
      error: (error: ApiError) => {
        this.busy = false;
        this.showToast(error.message, 'error');
      },
    });
  }

  saveDraft(): void {
    const draft = this.draft;
    if (!draft || !this.activeId) return;
    if (draft.reportId) this.run(this.api.updateReport(draft.reportId, this.fields(draft)), 'Draft saved.', () => draft.reportId);
    else this.run(this.api.createReport(this.activeId, this.fields(draft)), 'Draft saved.', (detail) => detail.reportId ?? null);
  }

  sign(finish: boolean): void {
    const draft = this.draft;
    if (!draft || !this.activeId) return;
    const message = finish ? 'Report signed & sent. The doctor and the AI have it now.' : 'Report signed.';
    if (draft.reportId) this.run(this.api.signReport(draft.reportId, { ...this.fields(draft), finish }), message, () => draft.reportId);
    else this.run(this.api.createReport(this.activeId, { ...this.fields(draft), sign: true, finish }), message, (detail) => detail.reportId ?? null);
  }

  addAddendum(text: string): void {
    if (!this.viewing) return;
    const id = this.viewing.id;
    this.run(this.api.addendum(id, text), 'Addendum signed.', () => id);
  }

  voidCurrent(): void {
    const id = this.draft?.reportId ?? this.viewing?.id;
    const report = this.detail?.reports.find((r) => r.id === id);
    if (!report) return;
    this.ask = {
      title: `Void the ${report.examLabel} report?`, text: '', placeholder: 'Why? (e.g. wrong patient, entered in error)', required: true, confirm: 'Void report', danger: true,
      run: (reason) => this.run(this.api.voidReport(report.id, reason), 'Report voided.'),
    };
  }

  // ---------------------------------------------------------------- visit decisions

  complete(): void {
    if (this.activeId) this.run(this.api.complete(this.activeId), 'Radiology marked done.');
  }

  reopen(): void {
    const id = this.activeId;
    if (!id) return;
    this.ask = { title: 'Reopen radiology?', text: '', placeholder: 'Why? (e.g. a second exam is needed)', required: true, confirm: 'Reopen', run: (reason) => this.run(this.api.reopen(id, reason), 'Radiology reopened.') };
  }

  downgrade(): void {
    const id = this.activeId;
    if (!id) return;
    this.ask = { title: 'Downgrade this patient to Standard?', text: '', placeholder: 'Optional note', required: false, confirm: 'Downgrade', run: (note) => this.run(this.api.downgrade(id, note || undefined), 'Patient downgraded to Standard.') };
  }

  cancelRequest(): void {
    const id = this.activeId;
    if (!id) return;
    this.ask = { title: 'Cancel this radiology request?', text: '', placeholder: 'Why? (e.g. requested by mistake)', required: true, confirm: 'Cancel request', danger: true, run: (reason) => this.run(this.api.cancelRequest(id, reason), 'Request cancelled.') };
  }

  confirmAsk(): void {
    const ask = this.ask;
    if (!ask || (ask.required && ask.text.trim().length < 3)) return;
    this.ask = null;
    ask.run(ask.text.trim());
  }

  private showToast(message: string, tone: 'ok' | 'warn' | 'error' = 'ok'): void {
    this.toastMessage = message;
    this.toastTone = tone;
    this.toastVisible = true;
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => (this.toastVisible = false), tone === 'ok' ? 3200 : 6000);
  }
}
