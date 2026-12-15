import { Component, OnDestroy, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { Observable } from 'rxjs';
import type { ApiError } from '@shared-ui';
import { DoctorApiService } from '../../core/doctor-api.service';
import type { Catalog, DoctorCase, QueueResponse, QueueRow } from '../../core/doctor.types';
import { PriorityQueueSidebarComponent } from '../priority-queue-sidebar/priority-queue-sidebar.component';
import { PatientDossierHeroComponent } from '../patient-dossier-hero/patient-dossier-hero.component';
import { DifferentialDiagnosisCardComponent } from '../differential-diagnosis-card/differential-diagnosis-card.component';
import { DecisionBarComponent, type DecisionBody } from '../decision-bar/decision-bar.component';
import { LabResultsPanelComponent } from '../lab-results-panel/lab-results-panel.component';
import { RadiologyReportCardComponent } from '../radiology-report-card/radiology-report-card.component';
import { EpisodeTimelineComponent } from '../episode-timeline/episode-timeline.component';

const QUEUE_EVERY_MS = 10_000; // the queue refreshes by itself
const CASE_EVERY_MS = 6_000; // so does the open case (new lab value, radiology report, AI answer...)

@Component({
  selector: 'app-case-review',
  standalone: true,
  imports: [
    CommonModule,
    PriorityQueueSidebarComponent,
    PatientDossierHeroComponent,
    DifferentialDiagnosisCardComponent,
    DecisionBarComponent,
    LabResultsPanelComponent,
    RadiologyReportCardComponent,
    EpisodeTimelineComponent,
  ],
  templateUrl: './case-review.component.html',
  styleUrl: './case-review.component.scss',
})
export class CaseReviewComponent implements OnInit, OnDestroy {
  queue: QueueResponse | null = null;
  current: DoctorCase | null = null;
  catalog: Catalog | null = null;
  activeId: string | null = null;

  loadingQueue = true;
  loadingCase = false;
  busy = false;
  error: string | null = null;

  // "Lab or radiology is still working. Close anyway?"
  pendingDecision: { body: DecisionBody; lab: boolean; radiology: boolean } | null = null;

  toast: { text: string; tone: 'ok' | 'warn' | 'error' } | null = null;
  private toastTimer: ReturnType<typeof setTimeout> | undefined;
  private timers: ReturnType<typeof setInterval>[] = [];

  constructor(private api: DoctorApiService, private route: ActivatedRoute, private router: Router) {}

  ngOnInit(): void {
    this.api.catalog().subscribe({ next: (catalog) => (this.catalog = catalog) });
    this.activeId = this.route.snapshot.queryParamMap.get('admission');
    this.loadQueue(true);
    if (this.activeId) this.loadCase(this.activeId, true);
    this.timers.push(setInterval(() => this.loadQueue(false), QUEUE_EVERY_MS));
    this.timers.push(setInterval(() => this.activeId && !this.busy && this.loadCase(this.activeId, false), CASE_EVERY_MS));
  }

  ngOnDestroy(): void {
    this.timers.forEach(clearInterval);
    if (this.toastTimer) clearTimeout(this.toastTimer);
  }

  // ------------------------------------------------------------ loading

  loadQueue(first: boolean): void {
    this.api.queue().subscribe({
      next: (queue) => {
        this.queue = queue;
        this.loadingQueue = false;
        // First visit to the page: open the first patient.
        if (first && !this.activeId && queue.queue.length) this.open(queue.queue[0]!.admissionId);
      },
      error: (error: ApiError) => {
        this.loadingQueue = false;
        if (first) this.error = error.message;
      },
    });
  }

  loadCase(admissionId: string, showSpinner: boolean): void {
    if (showSpinner) this.loadingCase = true;
    this.api.getCase(admissionId).subscribe({
      next: (data) => {
        if (this.activeId !== admissionId) return; // the doctor clicked another patient meanwhile
        this.current = data;
        this.loadingCase = false;
        this.error = null;
      },
      error: (error: ApiError) => {
        this.loadingCase = false;
        if (showSpinner) this.error = error.message;
      },
    });
  }

  open(admissionId: string): void {
    if (this.activeId === admissionId && this.current) return;
    this.activeId = admissionId;
    this.current = null;
    this.router.navigate([], { queryParams: { admission: admissionId }, replaceUrl: true });
    this.loadCase(admissionId, true);
  }

  openHistory(patientId: string): void {
    this.router.navigate(['/patients', patientId, 'history'], { queryParams: { from: this.activeId } });
  }

  // ------------------------------------------------------------ actions (each answers with the full case)

  private run(call: Observable<DoctorCase>, success: string, after?: (data: DoctorCase) => void): void {
    this.busy = true;
    call.subscribe({
      next: (data) => {
        this.busy = false;
        if (data.admission.id === this.activeId) this.current = data;
        this.showToast(success, 'ok');
        this.loadQueue(false);
        after?.(data);
      },
      error: (error: ApiError) => {
        this.busy = false;
        this.handleError(error);
      },
    });
  }

  private handleError(error: ApiError, body?: DecisionBody): void {
    if (error.code === 'WORK_PENDING' && body) {
      this.pendingDecision = { body, lab: !!error.details?.lab, radiology: !!error.details?.radiology };
      return;
    }
    if (error.code === 'AI_CHANGED') {
      this.showToast('A newer AI answer arrived while you were reading. Review it, then decide again.', 'warn');
      if (this.activeId) this.loadCase(this.activeId, false);
      return;
    }
    if (error.code === 'ALREADY_TAKEN') {
      this.showToast(`${error.message} Use "Take over" if you are taking the shift.`, 'warn');
    } else {
      this.showToast(error.message, 'error');
    }
    this.loadQueue(false);
    if (this.activeId) this.loadCase(this.activeId, false);
  }

  onQueueTake(event: { row: QueueRow; takeOver: boolean }): void {
    this.activeId = event.row.admissionId;
    this.router.navigate([], { queryParams: { admission: event.row.admissionId }, replaceUrl: true });
    this.take(event.takeOver);
  }

  take(takeOver: boolean): void {
    if (!this.activeId) return;
    this.run(this.api.take(this.activeId, takeOver), takeOver ? 'You took over this case.' : 'The case is yours.');
  }

  release(): void {
    if (!this.activeId) return;
    this.run(this.api.release(this.activeId), 'Case released. Another doctor can take it.');
  }

  rerunAi(): void {
    if (!this.activeId) return;
    this.run(this.api.rerunAi(this.activeId), 'The AI will answer again in a moment.');
  }

  requestRadiology(body: { note?: string; exam?: string }): void {
    if (!this.activeId) return;
    this.run(this.api.requestRadiology(this.activeId, body), 'Radiology request sent.');
  }

  decide(body: DecisionBody, confirmPendingWork = false): void {
    if (!this.activeId) return;
    this.pendingDecision = null;
    this.busy = true;
    this.api.decide(this.activeId, { ...body, confirmPendingWork }).subscribe({
      next: (data) => {
        this.busy = false;
        this.current = data;
        this.showToast('Decision signed and saved in the patient history. The visit is closed.', 'ok');
        this.loadQueue(false);
      },
      error: (error: ApiError) => {
        this.busy = false;
        this.handleError(error, body);
      },
    });
  }

  amend(event: { decisionId: string; finalDisease: string; otherText?: string; reason: string }): void {
    const { decisionId, ...body } = event;
    this.run(this.api.amend(decisionId, body), 'Amendment signed.');
  }

  nextPatient(): void {
    const next = this.queue?.queue[0];
    if (next) this.open(next.admissionId);
  }

  private showToast(text: string, tone: 'ok' | 'warn' | 'error'): void {
    this.toast = { text, tone };
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => (this.toast = null), tone === 'ok' ? 3000 : 6000);
  }
}
