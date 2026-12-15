import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { VitalTrendSeries } from '../../models/patient-history.model';

@Component({
  selector: 'app-vitals-trend-card',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './vitals-trend-card.component.html',
  styleUrl: './vitals-trend-card.component.scss',
})
export class VitalsTrendCardComponent {
  temperature: VitalTrendSeries = {
    id:'temp',
    label: 'Temperature (°C)',
    unit: '°C',
    current: '38.4°C',
    tag: 'Spike',
    color: '#CD2318',
    warning: true,
    points: [
      { x: 10, y: 24 },
      { x: 80, y: 14 },
      { x: 160, y: 22 },
      { x: 230, y: 4 },
    ],
    pointLabels: ['36.8°', '37.5°', '36.9°', '38.4° (Peak)'],
  };

  heartRate: VitalTrendSeries = {
    id:'hr',
    label: 'Heart Rate (BPM)',
    unit: 'bpm',
    current: '108 bpm',
    tag: 'Tachycardia',
    color: '#0F766E',
    points: [
      { x: 10, y: 22 },
      { x: 80, y: 18 },
      { x: 160, y: 21 },
      { x: 230, y: 4 },
    ],
    pointLabels: ['74 bpm', '82 bpm', '76 bpm', '108 bpm'],
  };
  series: VitalTrendSeries[] = [this.temperature, this.heartRate];
  bpHistory = '130 → 122 → 134 → 128 mmHg';

  areaPath(series: VitalTrendSeries): string {
    const p = series.points;
    return `M ${p[0].x},${p[0].y} L ${p[1].x},${p[1].y} L ${p[2].x},${p[2].y} L ${p[3].x},${p[3].y} L ${p[3].x},30 L ${p[0].x},30 Z`;
  }

  linePath(series: VitalTrendSeries): string {
    const p = series.points;
    return `M ${p[0].x},${p[0].y} L ${p[1].x},${p[1].y} L ${p[2].x},${p[2].y} L ${p[3].x},${p[3].y}`;
  }
}