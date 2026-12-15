// The shapes the backend's /doctor routes answer with (see abdolens-backend/src/module/doctor/doctor.queries.ts).
export type Urgency = 'STANDARD' | 'URGENT' | 'CRITICAL';
export type StepStatus = 'NOT_REQUESTED' | 'PENDING' | 'IN_PROGRESS' | 'DONE';
export type Disease = 'CHOLECYSTITIS' | 'PANCREATITIS' | 'APPENDICITIS' | 'DIVERTICULITIS' | 'OTHER';
export type AiStage = 'PHYSICAL' | 'LAB' | 'FINAL';
export type AiStateName = 'NONE' | 'RUNNING' | 'READY' | 'FAILED';
export interface StaffName { fullName: string; staffCode: string }
export interface Bay { id: string; code: string; pod: string | null }

export interface QueueRow {
  admissionId: string;
  patient: { id: string; mrn: string; fullName: string; ageYears: number; sex: string };
  urgency: Urgency;
  arrivedAt: string;
  elapsedMinutes: number;
  bay: Bay | null;
  chiefComplaint: string | null;
  labStatus: StepStatus;
  radiologyStatus: StepStatus;
  ai: { state: AiStateName; stage: AiStage | null; outdated: boolean };
  readyForReview: boolean;
  attending: { id: string; fullName: string; staffCode: string } | null;
  takenByMe: boolean;
  hasHistory: boolean;
  historyVisits: number;
}
export interface QueueResponse {
  queue: QueueRow[];
  counts: { all: number; critical: number; urgent: number; standard: number; readyForReview: number; mine: number };
}

export interface Measure { value: number | null; unit: string; flag: 'HIGH' | 'LOW' | null }
export interface LabResult {
  test: string; label: string; category: string; unit: string; refLow: number | null; refHigh: number | null;
  current: number; first: number; min: number; max: number; count: number;
  flag: 'NORMAL' | 'HIGH' | 'LOW' | 'URGENT_HIGH' | 'URGENT_LOW' | 'CRITICAL_HIGH' | 'CRITICAL_LOW';
  lastEnteredAt: string;
}
export interface RadiologyReport {
  id: string; exam: string; examLabel: string; status: string; technique: string | null; findings: string | null;
  impression: string | null; conclusion: 'NORMAL' | 'ABNORMAL' | 'CRITICAL' | null;
  signedBy: StaffName | null; signedAt: string | null;
  addenda: { id: string; text: string; addedBy: StaffName; addedAt: string }[];
}
export interface Evidence { source: 'HISTORY' | 'EXAM' | 'LAB' | 'RADIOLOGY'; title?: string; text: string }
export interface SimilarCase {
  caseId: string; hadmId: string | null; disease: Disease; label: string; similarity: number;
  via: 'NUMBERS' | 'REPORTS' | 'BOTH'; contrast: boolean; summary: string; reportSnippet: string | null;
}
export interface AiView {
  state: AiStateName;
  outdated: boolean;
  readyForReview: boolean;
  runningStage: AiStage | null;
  error: string | null;
  current: {
    id: string; stage: AiStage; createdAt: string; aiModel: string | null; summary: string | null;
    differentials: { rank: number; disease: Disease; label: string; probability: number; reason: string | null }[];
    supports: Evidence[]; against: Evidence[]; nextTests: string[];
    similar: { votes: { disease: Disease; label: string; share: number }[]; usedNumbers: boolean; usedReports: boolean; cases: SimilarCase[] } | null;
  } | null;
}
export interface DecisionView {
  id: string;
  kind: 'DIAGNOSIS' | 'CLOSED_WITHOUT_DIAGNOSIS';
  badge: 'AI_MATCHED' | 'DOCTOR_CHANGED' | 'NO_AI_ANSWER' | 'CLOSED_WITHOUT_DIAGNOSIS';
  final: { disease: Disease; label: string; otherText: string | null; amended: boolean } | null;
  original: { disease: Disease; label: string; otherText: string | null } | null;
  closeReason: { reason: string; label: string } | null;
  note: string | null;
  ai: { diagnosisId: string | null; stage: AiStage | null; topDisease: Disease; topLabel: string; topProbability: number | null; rankOfFinal: number | null } | null;
  agreed: boolean | null;
  decidedBy: StaffName;
  decidedAt: string;
  amendments: { id: string; disease: Disease; label: string; otherText: string | null; reason: string; by: StaffName; at: string }[];
}
export interface TimelineItem { at: string; stage: string; label: string; by: StaffName | null; note: string | null }
export interface Alert { kind: string; level: string; title: string; message: string; findings: { title?: string; detail?: string; examLabel?: string; impression?: string | null }[] }

export interface DoctorCase {
  admission: {
    id: string; urgency: Urgency; arrivedAt: string; closedAt: string | null; readOnly: boolean; bay: Bay | null;
    labStatus: StepStatus; radiologyStatus: StepStatus; pendingWork: { lab: boolean; radiology: boolean };
    attending: { id: string; fullName: string; staffCode: string; since: string | null } | null; takenByMe: boolean;
  };
  patient: {
    id: string; mrn: string; nationalId: string | null; fullName: string; dateOfBirth: string; ageYears: number; sex: string;
    allergies: { substance: string; reaction: string | null; severity: string; recordedAt: string }[];
    hasHistory: boolean; historyVisits: number;
  };
  complaint: {
    text: string; onsetHoursAgo: number | null; onsetAt: string | null; painScore: number | null; painLocations: string[];
    symptoms: string[]; redFlags: string[]; otherFindings: string | null; suggestedLabs: string | null;
  } | null;
  vitals: {
    version: number; savedAt: string; savedBy: StaffName;
    heartRate: Measure; temperature: Measure; respiratoryRate: Measure;
    bloodPressure: { systolic: number | null; diastolic: number | null; map: number | null; unit: string; flag: 'HIGH' | 'LOW' | null };
    spo2: Measure & { oxygen: string | null };
  } | null;
  body: { heightInches: number | null; weightLbs: number | null; bmi: number | null; bmiCategory: string | null } | null;
  labs: { status: StepStatus; testCount: number; abnormalCount: number; results: LabResult[] };
  radiology: { status: StepStatus; reports: RadiologyReport[]; draftsInProgress: number };
  alerts: { lab: Alert | null; radiology: Alert | null };
  ai: AiView;
  decision: DecisionView | null;
  timeline: TimelineItem[];
  actions: {
    canTake: boolean; canTakeOver: boolean; canRelease: boolean; canRequestRadiology: boolean;
    canDecide: boolean; canAmend: boolean; canRerunAi: boolean;
  };
}

export interface Catalog {
  diseases: { disease: Disease; label: string; core: boolean }[];
  closeReasons: { reason: string; label: string }[];
}

export interface HistoryVisit {
  admissionId: string; arrivedAt: string; closedAt: string | null; active: boolean; urgency: Urgency; bay: string | null;
  chiefComplaint: string | null; painScore: number | null;
  radiologyExams: { exam: string; label: string; conclusion: string | null }[];
  aiTop: { disease: Disease; label: string; probability: number; stage: AiStage } | null;
  decision: DecisionView | null;
}
export interface PatientHistory {
  patient: {
    id: string; mrn: string; nationalId: string | null; fullName: string; dateOfBirth: string; ageYears: number; sex: string;
    allergies: { substance: string; reaction: string | null; severity: string; recordedAt: string }[];
  };
  totals: { visits: number; closedVisits: number };
  years: { year: number; months: { month: number; monthName: string; days: { date: string; visits: HistoryVisit[] }[] }[] }[];
  vitalsTrend: {
    admissionId: string; at: string; temperature: Measure; heartRate: Measure; systolic: number | null; diastolic: number | null;
    bloodPressureFlag: 'HIGH' | 'LOW' | null; spo2: Measure; respiratoryRate: Measure;
  }[];
}

export const RADIOLOGY_EXAMS: { exam: string; label: string }[] = [
  { exam: 'ULTRASOUND_ABDOMEN', label: 'Ultrasound abdomen' },
  { exam: 'CT_ABDOMEN', label: 'CT abdomen / pelvis' },
  { exam: 'XRAY_ABDOMEN', label: 'X-ray abdomen' },
  { exam: 'MRCP', label: 'MRCP (bile ducts)' },
  { exam: 'MRI_ABDOMEN', label: 'MRI abdomen' },
  { exam: 'ERCP', label: 'ERCP' },
  { exam: 'CT_ENTEROGRAPHY', label: 'CT enterography' },
  { exam: 'MR_ENTEROGRAPHY', label: 'MR enterography' },
  { exam: 'UPPER_GI_SERIES', label: 'Upper GI series' },
  { exam: 'XRAY_CHEST', label: 'X-ray chest' },
  { exam: 'CT_CHEST', label: 'CT chest' },
];
