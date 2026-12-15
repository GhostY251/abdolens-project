export type LabAcuity = 'critical' | 'urgent' | 'standard';

export interface LabQueueItem {
  id: string;
  name: string;
  age: number;
  sex: 'M' | 'F';
  bay: string;
  /** Display string e.g. "28m", "2h 15m" — static for now */
  elapsed: string;
  acuity: LabAcuity;
  statusLabel: string;
  statusIcon?: string;
  complaint: string;
  /**
   * True when the patient has been waiting longer than the threshold
   * (derived from static elapsed for demo; later from real timer).
   */
  waitingAlert?: boolean;
  /**
   * Prepared for live waiting: last interaction timestamp (ms).
   * Not used for display yet — real timer helper is ready on the dashboard.
   */
  lastTouchedAt?: number;
  /** Real minutes since arrival (from the API) */
  waitingMinutes?: number;
}

export interface LabCategoryField {
  /** The backend test key, e.g. "LIPASE" (empty for display-only fields) */
  test?: string;
  /** The value already saved (as text) — a tile whose value differs from this is a NEW value to save */
  savedValue?: string;
  label: string;
  value: string;
  unit: string;
  refRange: string;
  flag: 'normal' | 'high' | 'low' | 'critical';
  flagLabel: string;
  min?: string;
  max?: string;
}

export interface LabCategory {
  title: string;
  icon?: string;
  subLabel: string;
  flagTag?: string;
  fields: LabCategoryField[];
  /** Open the group on first display (ordered by the doctor, values entered, or flagged) */
  defaultOpen?: boolean;
}

export interface CriticalTrigger {
  icon: string;
  boldText: string;
  text: string;
}

export interface PatientLabContext {
  id: string;
  name: string;
  age: number;
  sex: 'M' | 'F';
  mrn: string;
  bay: string;
  arrival: string;
  orderingPhysician: string;
  protocol: string;
  barcode: string;
  collectionTime: string;
  tubes: string;
  acuity: LabAcuity;
  complaint: string;
  suggestedLabs: string[];
  vitals: Array<{
    label: string;
    value: string | number;
    unit: string;
    flag: 'normal' | 'high' | 'low' | 'critical';
    note?: string;
  }>;
  triggers: CriticalTrigger[];
  categories: LabCategory[];
  /** Whether lab values have been submitted for this patient */
  submitted?: boolean;
  lastTouchedAt?: number;
}

/** Snapshot of one lab field for console / API payload */
export interface LabValueSnapshot {
  category: string;
  label: string;
  value: string | number;
  unit: string;
  refRange: string;
  flag: string;
  min?: string | number;
  max?: string | number;
}
