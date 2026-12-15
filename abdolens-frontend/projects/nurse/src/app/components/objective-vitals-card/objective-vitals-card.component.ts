import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { CardComponent } from '@shared-ui';
import { VitalEntry } from '../../models/triage.model';

@Component({
  selector: 'app-objective-vitals-card',
  standalone: true,
  imports: [CommonModule, FormsModule, CardComponent],
  templateUrl: './objective-vitals-card.component.html',
  styleUrl: './objective-vitals-card.component.scss',
})
export class ObjectiveVitalsCardComponent {
  // Empty value = "not measured" (never 0). The flags below are only a hint for the nurse.
  vitals: VitalEntry[] = this.emptyVitals();

  heightIn: number | null = null;
  weightLbs: number | null = null;
  /** Oxygen given (%). 21 = room air. */
  fio2 = 21;

  private emptyVitals(): VitalEntry[] {
    return [
      { label: 'Heart Rate', value: '', unit: 'bpm', flag: 'normal', flagLabel: 'Not measured', progress: 0 },
      { label: 'Blood Pressure', value: '', unit: 'mmHg', flag: 'normal', flagLabel: 'Not measured', progress: 0 },
      { label: 'Core Temp', value: '', unit: '°C', flag: 'normal', flagLabel: 'Not measured', refNote: 'Ref: 36.5 – 37.5 °C' },
      { label: 'Oxygen Sat (SpO2)', value: '', unit: '%', flag: 'normal', flagLabel: 'Not measured' },
      { label: 'Respiratory Rate', value: '', unit: 'breaths / min', flag: 'normal', flagLabel: 'Not measured', refNote: 'Normal range: 12 – 18 /min' },
    ];
  }

  reset(): void {
    this.vitals = this.emptyVitals();
    this.heightIn = null;
    this.weightLbs = null;
    this.fio2 = 21;
  }

  // ---------- Numbers for the API ----------
  private raw(label: string): string {
    return (this.vitals.find((v) => v.label === label)?.value ?? '').trim();
  }

  private num(label: string): number | null {
    const text = this.raw(label).replace(',', '.');
    return text === '' ? null : Number(text);
  }

  /** Typed numbers (null = empty). NaN means the box holds something that is not a number. */
  get numbers() {
    const bp = this.raw('Blood Pressure').replace(/\s/g, '');
    const [sys, dia] = bp ? bp.split('/') : [];
    return {
      heartRate: this.num('Heart Rate'),
      systolic: sys === undefined || sys === '' ? null : Number(sys),
      diastolic: dia === undefined || dia === '' ? null : Number(dia),
      temperatureC: this.num('Core Temp'),
      spo2: this.num('Oxygen Sat (SpO2)'),
      respiratoryRate: this.num('Respiratory Rate'),
    };
  }

  /** Boxes holding text that is not a number. */
  get badBoxes(): string[] {
    const n = this.numbers;
    const bad: string[] = [];
    if (Number.isNaN(n.heartRate)) bad.push('heart rate');
    if (Number.isNaN(n.systolic) || Number.isNaN(n.diastolic)) bad.push('blood pressure (type it like 120 / 80)');
    if (Number.isNaN(n.temperatureC)) bad.push('temperature');
    if (Number.isNaN(n.spo2)) bad.push('SpO2');
    if (Number.isNaN(n.respiratoryRate)) bad.push('respiratory rate');
    return bad;
  }

  // ---------- BMI (auto) ----------
  get bmi(): number {
    if (!this.heightIn || !this.weightLbs) return 0;
    const m = this.heightIn * 0.0254;
    const kg = this.weightLbs * 0.453592;
    return +(kg / (m * m)).toFixed(1);
  }

  get bmiFlag(): 'normal' | 'high' | 'low' {
    const v = this.bmi;
    if (!v) return 'normal';
    if (v < 18.5) return 'low';
    if (v >= 25) return 'high';
    return 'normal';
  }

  get bmiFlagLabel(): string {
    const v = this.bmi;
    if (!v) return 'Auto';
    if (v < 18.5) return 'Underweight';
    if (v < 25) return 'Normal';
    if (v < 30) return 'Overweight';
    return 'Obese';
  }

  get heightFeet(): number { return Math.floor((this.heightIn ?? 0) / 12); }
  get heightInches(): number { return Math.round(((this.heightIn ?? 0) % 12) * 10) / 10; }
  get heightCm(): number { return Math.round((this.heightIn ?? 0) * 2.54); }
  get weightKg(): string { return ((this.weightLbs ?? 0) * 0.453592).toFixed(1); }

  // ---------- Dynamic flags for EVERY vital ----------
  onVitalChange(v: VitalEntry): void {
    if (!v.value.trim()) {
      v.flag = 'normal';
      v.flagLabel = 'Not measured';
      if (v.progress !== undefined) v.progress = 0;
      return;
    }
    // Bar = where the value sits on a 0 – max scale.
    if (v.label === 'Heart Rate') v.progress = Math.min(100, (parseFloat(v.value) || 0) / 1.8);
    if (v.label === 'Blood Pressure') v.progress = Math.min(100, (parseFloat(v.value) || 0) / 2);
    switch (v.label) {
      case 'Heart Rate': {
        const n = parseFloat(v.value);
        if (isNaN(n)) break;
        if (n > 100) {
          v.flag = 'high';
          v.flagLabel = 'Tachycardia ▲';
        } else if (n < 60) {
          v.flag = 'low';
          v.flagLabel = 'Bradycardia ▼';
        } else {
          v.flag = 'normal';
          v.flagLabel = 'Normal';
        }
        break;
      }

      case 'Blood Pressure': {
        // expect "128 / 82" or "128/82"
        const parts = v.value.replace(/\s/g, '').split('/');
        const sys = parseFloat(parts[0]);
        const dia = parseFloat(parts[1]);
        if (isNaN(sys)) break;
        if (sys < 90) {
          v.flag = 'critical';
          v.flagLabel = 'Hypotension ▼';
        } else if (sys >= 140 || (dia && dia >= 90)) {
          v.flag = 'high';
          v.flagLabel = 'Hypertension ▲';
        } else if (sys < 90) {
          v.flag = 'low';
          v.flagLabel = 'Hypotension ▼';
        } else {
          v.flag = 'normal';
          v.flagLabel = 'Normal';
        }
        break;
      }

      case 'Core Temp': {
        const n = parseFloat(v.value);
        if (isNaN(n)) break;
        if (n >= 38.0) {
          v.flag = 'high';
          v.flagLabel = 'Febrile Spike ▲';
        } else if (n < 36.0) {
          v.flag = 'low';
          v.flagLabel = 'Hypothermia ▼';
        } else {
          v.flag = 'normal';
          v.flagLabel = 'Normal';
        }
        break;
      }

      case 'Oxygen Sat (SpO2)': {
        const n = parseFloat(v.value);
        if (isNaN(n)) break;
        if (n < 90) {
          v.flag = 'critical';
          v.flagLabel = 'Hypoxemia ▼';
        } else if (n < 92) {
          v.flag = 'high';
          v.flagLabel = 'Hypoxemia ▼';
        } else if (n < 95) {
          v.flag = 'high';
          v.flagLabel = 'Low Sat ▼';
        } else {
          v.flag = 'normal';
          v.flagLabel = this.fio2 > 21 ? 'On Oxygen' : 'Room Air';
        }
        break;
      }

      case 'Respiratory Rate': {
        const n = parseFloat(v.value);
        if (isNaN(n)) break;
        if (n > 20) {
          v.flag = 'high';
          v.flagLabel = 'Tachypnea ▲';
        } else if (n >= 18) {
          v.flag = 'normal';
          v.flagLabel = 'Borderline Tachypnea';
        } else if (n < 12) {
          v.flag = 'low';
          v.flagLabel = 'Bradypnea ▼';
        } else {
          v.flag = 'normal';
          v.flagLabel = 'Normal';
        }
        break;
      }
    }
  }
}