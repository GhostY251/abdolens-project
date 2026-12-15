import { Injectable } from '@angular/core';
import { ApiService } from '@shared-ui';
import type { RadCatalog, RadDetail, RadQueue } from './radiology.types';

// Every /radiology call. Every write answers with the full detail of the visit.
@Injectable({ providedIn: 'root' })
export class RadiologyApiService {
  constructor(private api: ApiService) {}

  catalog() { return this.api.get<RadCatalog>('/radiology/catalog'); }
  queue() { return this.api.get<RadQueue>('/radiology/queue'); }
  detail(admissionId: string) { return this.api.get<RadDetail>(`/radiology/admissions/${admissionId}`); }

  createReport(admissionId: string, body: Record<string, unknown>) { return this.api.post<RadDetail>(`/radiology/admissions/${admissionId}/reports`, body); }
  updateReport(reportId: string, body: Record<string, unknown>) { return this.api.put<RadDetail>(`/radiology/reports/${reportId}`, body); }
  signReport(reportId: string, body: Record<string, unknown>) { return this.api.post<RadDetail>(`/radiology/reports/${reportId}/sign`, body); }
  addendum(reportId: string, text: string) { return this.api.post<RadDetail>(`/radiology/reports/${reportId}/addendum`, { text }); }
  voidReport(reportId: string, reason: string) { return this.api.post<RadDetail>(`/radiology/reports/${reportId}/void`, { reason }); }

  complete(admissionId: string) { return this.api.post<RadDetail>(`/radiology/admissions/${admissionId}/complete`, {}); }
  reopen(admissionId: string, reason: string) { return this.api.post<RadDetail>(`/radiology/admissions/${admissionId}/reopen`, { reason }); }
  downgrade(admissionId: string, note?: string) { return this.api.post<RadDetail>(`/radiology/admissions/${admissionId}/downgrade`, note ? { note } : {}); }
  cancelRequest(admissionId: string, reason: string) { return this.api.post<RadDetail>(`/radiology/admissions/${admissionId}/cancel-request`, { reason }); }
}
