export type QueueFilter = 'all' | 'urgent' | 'standard';
export type StatusTone = 'amber' | 'error' | 'neutral' | 'signed';
export type BadgeTone = 'soft' | 'solid' | 'neutral';
export type RadAcuity = 'critical' | 'urgent' | 'standard';

export interface RadQueueItem {
  id: string;
  patient: string;
  bay: string;
  elapsed: string;
  /** true when acuity is critical or urgent */
  urgent: boolean;
  acuity: RadAcuity;
  active?: boolean;
  elapsedHot?: boolean;
  badge: string;
  badgeTone: BadgeTone;
  trigger?: { highlight: string; text: string };
  study: string;
  studyIcon?: string;
  summary?: string;
  accession?: string;
  status: string;
  statusTone: StatusTone;
}

export interface LabTrigger {
  title: string;
  sub: string;
  tone: 'critical' | 'warn' | 'normal';
}

export interface PacsFrame {
  id: string;
  kind: string;
  title: string;
  time: string;
  number: string;
  caption: string;
  captionTone: 'amber' | 'white' | 'green';
  sub: string;
  /** Path relative to assets, e.g. 'images/rad-01.jpg' — fallback to SVG kind when missing */
  src?: string;
}

export interface AuditEntry {
  time: string;
  tone: 'normal' | 'critical' | 'active';
  lead?: string;
  text: string;
  tail?: string;
}

export interface DownstreamItem {
  icon: string;
  iconTone: 'primary' | 'tertiary' | 'container';
  title: string;
  text: string;
}

export interface VitalReading {
  label: string;
  value: string | number;
  unit: string;
  flag: 'normal' | 'high' | 'low' | 'critical';
}

/** Full patient context for radiology workspace (mirrors lab's PatientLabContext) */
export interface PatientRadContext {
  id: string;
  name: string;
  age: number;
  sex: 'M' | 'F';
  initials: string;
  mrn: string;
  bay: string;
  accession: string;
  orderingLabel: string;
  orderingName: string;
  orderedStudy: string;
  acuity: RadAcuity;
  elapsed: string;
  status: string;
  statusTone: StatusTone;
  badge: string;
  badgeTone: BadgeTone;
  trigger?: { highlight: string; text: string };
  studyIcon?: string;
  summary?: string;
  /** Clinical context */
  riskLabel: string;
  complaint: string;
  vitals: VitalReading[];
  triggers: LabTrigger[];
  examNote: string;
  /** Report defaults */
  modality: string;
  protocol: string;
  keyFindings: string;
  impression: string;
  accessionLabel: string;
  /** PACS frames (7 dummy images) */
  frames: PacsFrame[];
  /** Side panels */
  auditEntries: AuditEntry[];
  downstreamItems: DownstreamItem[];
  /** Set after sign */
  signed?: boolean;
}
