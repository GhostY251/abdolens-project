// Shapes of the /lab answers (abdolens-backend/src/module/lab/lab.service.ts).
export interface StaffName { fullName: string; staffCode: string }
export type Urgency = 'STANDARD' | 'URGENT' | 'CRITICAL';

export interface CatalogTest {
  test: string; dataset: string; label: string; category: string; unit: string;
  refLow: number | null; refHigh: number | null; urgentLow?: number; urgentHigh?: number; criticalLow?: number; criticalHigh?: number; hint?: string;
}
export interface LabCatalog { tests: CatalogTest[] }

export interface LabQueueRow {
  admissionId: string;
  patient: { id: string; mrn: string; fullName: string; ageYears: number; sex: string };
  urgency: Urgency;
  labStatus: 'PENDING' | 'IN_PROGRESS' | 'DONE';
  radiologyStatus: string;
  arrivedAt: string;
  waitingMinutes: number;
  bay: { id: string; code: string; pod: string | null } | null;
  chiefComplaint: string | null;
  suggestedLabs: string | null;
  testsEntered: string[];
}

export interface Bay { id: string; code: string; pod: string | null; status: 'FREE' | 'OCCUPIED'; occupant: { admissionId: string; urgency: string; patient: { fullName: string } } | null }

export interface LabResult {
  test: string; label: string; category: string; unit: string; refLow: number | null; refHigh: number | null;
  current: number; first: number; min: number; max: number; count: number; flag: string;
  lastEnteredAt: string; lastEnteredBy: StaffName;
  readings: { id: string; value: number; enteredAt: string; enteredBy: StaffName }[];
}

export interface LabAlert {
  kind: 'CRITICAL_FINDINGS' | 'URGENT_FINDINGS' | 'NEEDS_DECISION';
  level: Urgency; title: string; message: string;
  findings: { code: string; level: string; title: string; detail: string; tests: string[] }[];
}

export interface LabDetail {
  admission: { id: string; urgency: Urgency; labStatus: string; radiologyStatus: string; arrivalMode: string; arrivedAt: string; closedAt: string | null; readOnly: boolean; bay: { id: string; code: string; pod: string | null } | null };
  patient: { id: string; mrn: string; fullName: string; dateOfBirth: string; ageYears: number; sex: string };
  triage: {
    physicalVersion: number; signedAt: string; signedBy: StaffName; chiefComplaint: string; onsetHoursAgo: number | null;
    symptoms: string[]; painScore: number | null; painLocation: string[]; redFlags: string[];
    vitals: { heartRate: number | null; systolic: number | null; diastolic: number | null; temperatureC: number | null; spo2: number | null; fio2Percent: number | null; respiratoryRate: number | null };
    suggestedLabs: string | null;
  } | null;
  results: LabResult[];
  alert: LabAlert | null;
  actions: { canAddResults: boolean; canComplete: boolean; canReopen: boolean; canDowngrade: boolean; canForward: boolean; canAssignBay: boolean };
  events: { id: string; type: string; note: string | null; urgencyBefore: string | null; urgencyAfter: string | null; doneBy: StaffName; doneAt: string }[];
  saved?: string[];
  unchanged?: string[];
}
