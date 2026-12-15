import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { VisitEpisode } from '../../models/patient-history.model';

@Component({
  selector: 'app-visit-timeline',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './visit-timeline.component.html',
  styleUrl: './visit-timeline.component.scss',
})
export class VisitTimelineComponent {
  filter: 'all' | 'abdominal' = 'all';

  episodes: VisitEpisode[] = [
    {
      active: true,
      dateLabel: 'Today, 04:00 (Arrival 03:12)',
      settingLabel: 'Urgent · Bay 04',
      statusTag: 'Active Episode',
      complaintLabel: 'Chief Complaint',
      complaint: 'Severe right upper quadrant pain, 8/10, radiating to right scapula',
      complaintNote: 'Onset 4 hours postprandial fatty meal. Nausea, low-grade temperature 38.4°C.',
      aiDifferential: {
        label: 'Preliminary Differential: Acute Cholecystitis',
        percent: 68.4,
        note: 'Awaiting bedside ultrasound confirmation & attending decision review.',
      },
      approvedBy: 'Dr. Amira K.',
      actionLabel: 'View active case review',
    },
    {
      dateLabel: '18 Mar 2025',
      settingLabel: 'Ambulatory Urgent (ED)',
      matchTag: 'matched',
      diagnosisLabel: 'Diagnosis & Course',
      diagnosis: 'Biliary Colic · Formal US confirmed cholelithiasis (multiple small calculi <4mm)',
      diagnosisNote:
        "Presented with transient epigastric/RUQ cramps after dinner. No Murphy's sign, normal WBC. Discharged home with elective general surgery referral and low-fat diet protocol.",
      approvedBy: 'Dr. Amira K.',
      actionLabel: 'View details & ultrasound',
      actionIcon: 'perm_media',
    },
    {
      dateLabel: '14 Nov 2023',
      settingLabel: 'Urgent Care Centre',
      matchTag: 'changed',
      diagnosisLabel: 'Diagnosis & Course',
      diagnosis: 'Acute Viral Gastroenteritis, mild dehydration',
      overrideNote:
        'AI ranked Early Diverticulitis (41%) over Gastroenteritis (39%). Clinician modified after rapid fluid challenge, normal CRP (3 mg/L), and bilateral non-focal exam.',
      approvedBy: 'Dr. Sarah Chen',
      actionLabel: 'View chart summary',
    },
    {
      dateLabel: '02 Jun 2021',
      settingLabel: 'Emergency Department',
      matchTag: 'matched',
      diagnosisLabel: 'Diagnosis & Course',
      diagnosis: 'RLQ pain workup: Acute Appendicitis ruled out · Mesenteric Adenitis',
      diagnosisNote:
        '12h observation in Clinical Decision Unit. Graded compression ultrasound confirmed compressible, normal caliber appendix. Complete spontaneous symptom resolution.',
      approvedBy: 'Dr. Robert Vance',
      actionLabel: 'Archived notes',
    },
  ];

  setFilter(f: 'all' | 'abdominal'): void {
    this.filter = f;
  }

  get visibleEpisodes(): VisitEpisode[] {
    // "Abdominal only" trims the gastroenteritis episode in the original demo (3 of 4)
    if (this.filter === 'abdominal') {
      return this.episodes.filter((e) => e.diagnosis !== 'Acute Viral Gastroenteritis, mild dehydration');
    }
    return this.episodes;
  }
}