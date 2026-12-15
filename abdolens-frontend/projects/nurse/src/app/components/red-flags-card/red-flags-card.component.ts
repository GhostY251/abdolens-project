import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { CardComponent } from '@shared-ui';
import { RedFlag } from '../../models/triage.model';

@Component({
  selector: 'app-red-flags-card',
  standalone: true,
  imports: [CommonModule, CardComponent],
  templateUrl: './red-flags-card.component.html',
  styleUrl: './red-flags-card.component.scss',
})
export class RedFlagsCardComponent {
  flags: RedFlag[] = [
    { value: 'RIGID_ABDOMEN', label: 'Rigid / board-like abdomen', description: 'Involuntary guarding / peritonism', checked: false },
    { value: 'HEMATEMESIS', label: 'Hematemesis / coffee-ground vomit', description: 'Active upper GI bleeding', checked: false },
    { value: 'SEVERE_DISTENSION', label: 'Severe gross abdominal distension', description: 'Tympanitic bowel / acute obstruction', checked: false },
    { value: 'SYNCOPE', label: 'Syncope / postural collapse', description: 'Hemodynamic compromise / ruptured AAA', checked: false },
  ];

  get activeCount(): number {
    return this.flags.filter((f) => f.checked).length;
  }

  toggle(flag: RedFlag): void {
    flag.checked = !flag.checked;
  }

  get selected(): string[] {
    return this.flags.filter((f) => f.checked).map((f) => f.value);
  }

  reset(): void {
    this.flags.forEach((f) => (f.checked = false));
  }
}