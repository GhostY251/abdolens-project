export type AcuityLevel = 'critical' | 'urgent' | 'standard' | 'routine';

export interface PatientSummary {
  id: string;
  name: string;
  age: number;
  sex: 'M' | 'F';
  bay: string;
  mrn: string;
  acuity: AcuityLevel;
  elapsed: string;
  complaint: string;
  statusLabel?: string;
}

export interface AllergyInfo {
  substance: string;
  severity: 'anaphylaxis' | 'severe' | 'moderate' | 'mild';
  note?: string;
}