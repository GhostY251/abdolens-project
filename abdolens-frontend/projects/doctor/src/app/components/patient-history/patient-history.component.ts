import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { clock, enumLabel, percent, urgencyClass, urgencyLabel, type ApiError } from '@shared-ui';
import { DoctorApiService } from '../../core/doctor-api.service';
import type { HistoryVisit, PatientHistory } from '../../core/doctor.types';

interface Series {
  label: string;
  unit: string;
  color: string;
  values: (number | null)[];
  flags: (string | null)[];
}

// A patient's visits, grouped Year > Month > Day (newest first), with the doctor's decision
// on each, and the vitals of every visit as small trend lines.
@Component({
  selector: 'app-patient-history',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './patient-history.component.html',
  styleUrl: './patient-history.component.scss',
})
export class PatientHistoryComponent implements OnInit {
  data: PatientHistory | null = null;
  error: string | null = null;
  from: string | null = null;
  series: Series[] = [];

  readonly clock = clock;
  readonly percent = percent;
  readonly enumLabel = enumLabel;
  readonly urgencyClass = urgencyClass;
  readonly urgencyLabel = urgencyLabel;

  constructor(private api: DoctorApiService, private route: ActivatedRoute, private router: Router) {}

  ngOnInit(): void {
    this.from = this.route.snapshot.queryParamMap.get('from');
    const patientId = this.route.snapshot.paramMap.get('patientId')!;
    this.api.history(patientId).subscribe({
      next: (data) => {
        this.data = data;
        const trend = data.vitalsTrend;
        this.series = [
          { label: 'Temperature', unit: '°C', color: '#cd2318', values: trend.map((v) => v.temperature.value), flags: trend.map((v) => v.temperature.flag) },
          { label: 'Heart rate', unit: 'bpm', color: '#cd2318', values: trend.map((v) => v.heartRate.value), flags: trend.map((v) => v.heartRate.flag) },
          { label: 'Systolic BP', unit: 'mmHg', color: '#0f766e', values: trend.map((v) => v.systolic), flags: trend.map((v) => v.bloodPressureFlag) },
          { label: 'SpO2', unit: '%', color: '#0f766e', values: trend.map((v) => v.spo2.value), flags: trend.map((v) => v.spo2.flag) },
        ].filter((s) => s.values.some((value) => value !== null));
      },
      error: (error: ApiError) => (this.error = error.message),
    });
  }

  back(): void {
    this.router.navigate(['/'], { queryParams: this.from ? { admission: this.from } : {} });
  }

  openVisit(visit: HistoryVisit): void {
    this.router.navigate(['/'], { queryParams: { admission: visit.admissionId } });
  }

  dayLabel(date: string): string {
    return new Date(date + 'T12:00:00').toLocaleDateString([], { day: '2-digit', month: 'short', year: 'numeric' });
  }

  badgeText(badge: string): string {
    return badge === 'AI_MATCHED' ? 'AI suggestion matched' : badge === 'DOCTOR_CHANGED' ? 'Doctor changed diagnosis' : badge === 'NO_AI_ANSWER' ? 'No AI answer' : 'Closed without diagnosis';
  }

  // Sparkline points in a 240 x 40 box.
  points(series: Series): { x: number; y: number; value: number; flag: string | null }[] {
    const known = series.values.map((value, index) => ({ value, index })).filter((p): p is { value: number; index: number } => p.value !== null);
    if (!known.length) return [];
    const min = Math.min(...known.map((p) => p.value));
    const max = Math.max(...known.map((p) => p.value));
    const span = max - min || 1;
    const step = known.length > 1 ? 220 / (known.length - 1) : 0;
    return known.map((p, i) => ({ x: 10 + i * step, y: 34 - ((p.value - min) / span) * 28, value: p.value, flag: series.flags[p.index] ?? null }));
  }

  path(series: Series): string {
    return this.points(series).map((p, i) => `${i ? 'L' : 'M'} ${p.x},${p.y}`).join(' ');
  }

  latest(series: Series): { value: number | null; flag: string | null } {
    for (let i = series.values.length - 1; i >= 0; i -= 1) if (series.values[i] !== null) return { value: series.values[i]!, flag: series.flags[i] ?? null };
    return { value: null, flag: null };
  }
}
