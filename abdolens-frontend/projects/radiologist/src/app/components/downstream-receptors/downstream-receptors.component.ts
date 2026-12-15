import { Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { DownstreamItem } from '../../models/radiology.model';

@Component({
  selector: 'app-downstream-receptors',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './downstream-receptors.component.html',
  styleUrl: './downstream-receptors.component.scss',
})
export class DownstreamReceptorsComponent {
  @Input() items: DownstreamItem[] = [
    { icon: 'person', iconTone: 'primary', title: 'Attending Physician', text: 'Dr. Amira K. (Holding for imaging sign-off)' },
    { icon: 'surgical', iconTone: 'tertiary', title: 'Surgical Consult', text: 'General Surgery On-Call standby notified' },
    { icon: 'neurology', iconTone: 'container', title: 'AI Diagnostic Engine', text: 'Ready to ingest Impression text for ICD-10 acute abdomen scoring' },
  ];
}
