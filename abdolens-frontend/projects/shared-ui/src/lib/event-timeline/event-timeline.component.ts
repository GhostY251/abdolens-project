import { Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TimelineEvent } from '../models/vitals.model';

@Component({
  selector: 'shui-event-timeline',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './event-timeline.component.html',
  styleUrl: './event-timeline.component.scss',
})
export class EventTimelineComponent {
  @Input() title = 'Timeline';
  @Input() events: TimelineEvent[] = [];
}