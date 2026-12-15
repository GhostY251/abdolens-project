export interface Differential {
  rank: number;
  name: string;
  probability: number;
  leading?: boolean;
  note?: string;
}

export interface EvidenceLine {
  tag: string;
  text: string;
}

export interface CaveatItem {
  tag: string;
  title: string;
  text: string;
}

export interface SuggestedCheck {
  text: string;
  checked: boolean;
}

export interface LabRow {
  label: string;
  value: string;
  unit: string;
  flag: 'normal' | 'high' | 'low' | 'critical';
  flagLabel?: string;
  refNote?: string;
  subNote?: string;
}

export interface LabGroup {
  title: string;
  rows: LabRow[];
}

export interface DecisionOption {
  label: string;
  value: string;
}