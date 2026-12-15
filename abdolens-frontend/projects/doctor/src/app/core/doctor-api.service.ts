import { Injectable } from '@angular/core';
import { ApiService } from '@shared-ui';
import type { Catalog, DoctorCase, PatientHistory, QueueResponse } from './doctor.types';

// Every /doctor call in one place. Every write answers with the full case (same shape
// as getCase), so the screen simply redraws from the reply.
@Injectable({ providedIn: 'root' })
export class DoctorApiService {
  constructor(private api: ApiService) {}

  catalog() { return this.api.get<Catalog>('/doctor/catalog'); }
  queue() { return this.api.get<QueueResponse>('/doctor/queue'); }
  getCase(admissionId: string) { return this.api.get<DoctorCase>(`/doctor/admissions/${admissionId}`); }
  history(patientId: string) { return this.api.get<PatientHistory>(`/doctor/patients/${patientId}/history`); }

  take(admissionId: string, takeOver = false) { return this.api.post<DoctorCase>(`/doctor/admissions/${admissionId}/take`, { takeOver }); }
  release(admissionId: string) { return this.api.post<DoctorCase>(`/doctor/admissions/${admissionId}/release`); }
  rerunAi(admissionId: string) { return this.api.post<DoctorCase>(`/doctor/admissions/${admissionId}/ai/rerun`); }
  requestRadiology(admissionId: string, body: { note?: string; exam?: string }) {
    return this.api.post<DoctorCase>(`/doctor/admissions/${admissionId}/request-radiology`, body);
  }
  decide(admissionId: string, body: Record<string, unknown>) { return this.api.post<DoctorCase>(`/doctor/admissions/${admissionId}/decision`, body); }
  amend(decisionId: string, body: { finalDisease: string; otherText?: string; reason: string }) {
    return this.api.post<DoctorCase>(`/doctor/decisions/${decisionId}/amend`, body);
  }
}
