import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { CardComponent } from '@shared-ui';

// The nurse picks pain on a 0-5 scale. The backend, the urgency rules and the dataset all use
// 0-10, so the saved value is the level x 2 (level 4 = 8/10 = the "severe pain" rule).
@Component({
  selector: 'app-pain-scale-card',
  standalone: true,
  imports: [CommonModule, CardComponent],
  templateUrl: './pain-scale-card.component.html',
  styleUrl: './pain-scale-card.component.scss',
})
export class PainScaleCardComponent {
  scale = [0, 1, 2, 3, 4, 5];
  /** null = not asked yet. */
  selected: number | null = null;

  labelFor(n: number): string {
    return ['None', 'Mild', 'Mod', 'Strong', 'Sev', 'Max'][n] ?? '';
  }

  /** Clicking the chosen number again clears it. */
  select(n: number): void {
    this.selected = this.selected === n ? null : n;
  }

  reset(): void {
    this.selected = null;
  }
}
