import { Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { VitalReading } from '../models/vitals.model';

@Component({
  selector: 'shui-vitals-strip',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './vitals-strip.component.html',
  styleUrl: './vitals-strip.component.scss',
})
export class VitalsStripComponent {
  @Input() vitals: VitalReading[] = [];
  @Input() compact = false;
}