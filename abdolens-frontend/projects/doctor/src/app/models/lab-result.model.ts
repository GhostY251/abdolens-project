export type LabFlag = 'high' | 'low' | 'critical' | 'normal';

export interface LabResultItem {
  name: string;
  value: string;
  unit: string;
  range: string;
  flag: LabFlag;
}

export interface LabResultCategory {
  title: string;
  items: LabResultItem[];
}