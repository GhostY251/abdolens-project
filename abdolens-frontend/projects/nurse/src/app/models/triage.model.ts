export interface VitalEntry {
  label: string;
  value: string;
  unit: string;
  flag: 'normal' | 'high' | 'low' | 'critical';
  flagLabel?: string;
  refNote?: string;
  progress?:number;
}

export interface AnthropometricEntry {
  label: string;
  value: string;
  unit: string;
  flag: 'normal' | 'high' | 'low' | 'critical';
  flagLabel?: string;
  refNote?: string;
}

export interface SymptomTag {
  value: string;
  label: string;
  selected: boolean;
}

export interface RedFlag {
  value: string;
  label: string;
  description: string;
  checked: boolean;
}

export interface TriageTrigger {
  index: string;
  label: string;
  detail: string;
}

// What the backend calls each choice (prisma enums). The cards keep their own labels.
export type UrgencyLevel = 'STANDARD' | 'URGENT' | 'CRITICAL';
export type AllergySeverity = 'MILD' | 'MODERATE' | 'SEVERE';
export interface AllergyItem { substance: string; severity: AllergySeverity }
