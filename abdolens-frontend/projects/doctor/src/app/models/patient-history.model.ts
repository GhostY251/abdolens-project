export interface VisitEpisode {
  active?: boolean;
  dateLabel: string;
  settingLabel: string;
  statusTag?: string;           // e.g. "Active Episode"
  matchTag?: 'matched' | 'changed' | null;
  complaintLabel?: string;      // "Chief Complaint" heading text
  complaint?: string;
  complaintNote?: string;
  diagnosisLabel?: string;      // "Diagnosis & Course" heading text
  diagnosis?: string;
  diagnosisNote?: string;
  overrideNote?: string;        // clinical override callout text
  aiDifferential?: {
    label: string;
    percent: number;
    note: string;
  };
  approvedBy?: string;
  actionLabel: string;
  actionIcon?: string;
}

export interface HistoryEvidenceItem {
  title: string;
  sourceTag: string;
  text: string;
  warning?: boolean;
}

export interface VitalTrendSeries {
  label: string;
  unit: string;
  current: string;
  tag: string;
  points: { x: number; y: number }[];
  pointLabels: string[];
  color: string;
  warning?: boolean;
}

export interface MedicationItem {
  name: string;
  detail: string;
  tag: string;
}
export interface VitalTrendSeries {
  id: string;
  label: string;
  unit: string;
  current: string;
  tag: string;
  points: { x: number; y: number }[];
  pointLabels: string[];
  color: string;
  warning?: boolean;
}