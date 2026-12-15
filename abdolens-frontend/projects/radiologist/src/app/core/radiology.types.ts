// Shapes of the /radiology answers (abdolens-backend/src/module/radiology/radiology.queries.ts).
// PRIVACY: radiology never receives vitals, lab values or the nurse's exam text. Only who
// the patient is, his allergies (contrast!), what to look for, and names + times of the visit.
export interface StaffName { fullName: string; staffCode: string }
export type Conclusion = 'NORMAL' | 'ABNORMAL' | 'CRITICAL';

export interface RadQueueRow {
  admissionId: string;
  patient: { id: string; mrn: string; fullName: string; ageYears: number; sex: string };
  urgency: 'STANDARD' | 'URGENT' | 'CRITICAL';
  radiologyStatus: 'PENDING' | 'IN_PROGRESS';
  arrivedAt: string;
  requestedAt: string | null;
  waitingMinutes: number;
  bay: { id: string; code: string; pod: string | null } | null;
  reason: string | null;
  requestedBy: { source: 'LAB' | 'DOCTOR'; fullName: string; staffCode: string } | null;
  suggestedExam: { exam: string; label: string } | null;
  exams: { exam: string; label: string; status: string }[];
  draftReports: number;
  signedReports: number;
}
export interface RadQueue { queue: RadQueueRow[]; counts: { all: number; critical: number; urgent: number; standard: number } }

export interface RadReport {
  id: string;
  exam: string;
  examLabel: string;
  status: 'DRAFT' | 'SIGNED';
  technique: string | null;
  findings: string | null;
  impression: string | null;
  conclusion: Conclusion | null;
  missing: string[];
  createdBy: StaffName;
  createdAt: string;
  signedBy: StaffName | null;
  signedAt: string | null;
  addenda: { id: string; text: string; addedBy: StaffName; addedAt: string }[];
  actions: { canEdit: boolean; canSign: boolean; canVoid: boolean; canAddAddendum: boolean };
}

export interface RadDetail {
  admission: { id: string; urgency: 'STANDARD' | 'URGENT' | 'CRITICAL'; radiologyStatus: string; arrivedAt: string; closedAt: string | null; readOnly: boolean; bay: { code: string } | null };
  patient: { id: string; mrn: string; fullName: string; ageYears: number; sex: string; allergies: { substance: string; reaction: string | null; severity: string }[] };
  request: { source: 'LAB' | 'DOCTOR'; note: string | null; by: StaffName; at: string; suggestedExam: { exam: string; label: string } | null } | null;
  reasonForExam: string | null;
  reports: RadReport[];
  alert: { kind: string; level: string; title: string; message: string; findings: { examLabel?: string; impression?: string | null }[] } | null;
  actions: { canCreateReport: boolean; canComplete: boolean; canReopen: boolean; canDowngrade: boolean; canCancelRequest: boolean };
  timeline: { at: string; stage: string; label: string; by: StaffName | null; note: string | null }[];
  reportId?: string;
}

export interface RadCatalog {
  exams: { exam: string; label: string; group: string }[];
  conclusions: { value: Conclusion; label: string; hint: string; urgency: string }[];
}
