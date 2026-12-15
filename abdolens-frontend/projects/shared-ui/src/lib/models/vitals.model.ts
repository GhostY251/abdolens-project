export type VitalFlag = 'normal' | 'high' | 'low' | 'critical';

export interface VitalReading {
  label: string;
  value: string | number;
  unit: string;
  flag: VitalFlag;
  note?: string;
}

export interface LabValue {
  label: string;
  value: string | number;
  unit: string;
  refRange: string;
  flag: VitalFlag;
  note?: string;
  /** Lowest value in observation window (shown for standard acuity) */
  min?: string | number;
  /** Highest value in observation window (shown for standard acuity) */
  max?: string | number;
}

export interface TimelineEvent {
  time: string;
  text: string;
  emphasis?: boolean;
  dotColor?: 'secondary' | 'amber' | 'primary' | 'tertiary';
  active?: boolean;
}
