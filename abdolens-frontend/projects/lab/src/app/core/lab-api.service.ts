import { Injectable } from '@angular/core';
import { ApiService } from '@shared-ui';
import type { Bay, LabCatalog, LabDetail, LabQueueRow } from './lab.types';

// Every /lab call. Every write answers with the fresh detail of the visit.
@Injectable({ providedIn: 'root' })
export class LabApiService {
  constructor(private api: ApiService) {}

  catalog() { return this.api.get<LabCatalog>('/lab/catalog'); }
  queue(status: 'all' | 'pending' | 'in_progress' = 'all') { return this.api.get<{ queue: LabQueueRow[] }>('/lab/queue', { status }); }
  bays() { return this.api.get<{ bays: Bay[] }>('/lab/bays'); }
  detail(admissionId: string) { return this.api.get<LabDetail>(`/lab/admissions/${admissionId}`); }

  saveResults(admissionId: string, results: { test: string; value: number }[]) { return this.api.post<LabDetail>(`/lab/admissions/${admissionId}/results`, { results }); }
  complete(admissionId: string, results?: { test: string; value: number }[]) { return this.api.post<LabDetail>(`/lab/admissions/${admissionId}/complete`, results?.length ? { results } : {}); }
  reopen(admissionId: string, reason: string) { return this.api.post<LabDetail>(`/lab/admissions/${admissionId}/reopen`, { reason }); }
  voidReading(readingId: string, reason: string) { return this.api.post<LabDetail>(`/lab/readings/${readingId}/void`, { reason }); }
  downgrade(admissionId: string, note?: string) { return this.api.post<LabDetail>(`/lab/admissions/${admissionId}/downgrade`, note ? { note } : {}); }
  forward(admissionId: string, note?: string) { return this.api.post<LabDetail>(`/lab/admissions/${admissionId}/forward-radiology`, note ? { note } : {}); }
  setBay(admissionId: string, bayId: string | null) { return this.api.put<LabDetail>(`/lab/admissions/${admissionId}/bay`, { bayId }); }
}
