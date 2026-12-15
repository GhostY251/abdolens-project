import { Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { clock, minutesSince, waited } from '@shared-ui';
import type { TimelineItem } from '../../core/doctor.types';

// Everything that happened in this visit, oldest first (names and times).
@Component({
  selector: 'app-episode-timeline',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './episode-timeline.component.html',
  styleUrl: './episode-timeline.component.scss',
})
export class EpisodeTimelineComponent {
  @Input() events: TimelineItem[] = [];
  @Input() arrivedAt: string | null = null;

  readonly clock = clock;

  get total(): string {
    return this.arrivedAt ? waited(minutesSince(this.arrivedAt)) + ' total' : '';
  }

  css(item: TimelineItem): string {
    return 'is-' + item.stage.toLowerCase();
  }
}
