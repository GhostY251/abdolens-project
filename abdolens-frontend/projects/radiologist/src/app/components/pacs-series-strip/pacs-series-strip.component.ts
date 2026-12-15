import { Component, EventEmitter, Input, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { PacsFrame } from '../../models/radiology.model';

@Component({
  selector: 'app-pacs-series-strip',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './pacs-series-strip.component.html',
  styleUrl: './pacs-series-strip.component.scss',
})
export class PacsSeriesStripComponent {
  @Input() frames: PacsFrame[] = [];
  @Output() openViewer = new EventEmitter<void>();

  /** Index of the first visible frame in the 3-wide window */
  startIndex = 0;
  /** Popup with all images */
  showAll = false;

  get visibleFrames(): PacsFrame[] {
    if (!this.frames?.length) return [];
    const end = Math.min(this.startIndex + 3, this.frames.length);
    return this.frames.slice(this.startIndex, end);
  }

  get canPrev(): boolean {
    return this.startIndex > 0;
  }

  get canNext(): boolean {
    return this.startIndex + 3 < (this.frames?.length ?? 0);
  }

  prev(): void {
    if (this.canPrev) this.startIndex = Math.max(0, this.startIndex - 1);
  }

  next(): void {
    if (this.canNext) this.startIndex = Math.min(this.frames.length - 3, this.startIndex + 1);
  }

  openAll(): void {
    this.showAll = true;
  }

  closeAll(): void {
    this.showAll = false;
  }

  /** Fallback kind for SVG when image src fails / is missing */
  kindOf(f: PacsFrame): string {
    return f.kind || 'gb';
  }
}
