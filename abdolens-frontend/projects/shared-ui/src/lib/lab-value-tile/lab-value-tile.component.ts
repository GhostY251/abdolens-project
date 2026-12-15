import { Component, EventEmitter, Input, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { LabValue, VitalFlag } from '../models/vitals.model';

@Component({
  selector: 'shui-lab-value-tile',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './lab-value-tile.component.html',
  styleUrl: './lab-value-tile.component.scss',
})
export class LabValueTileComponent {
  @Input() labValue!: LabValue;
  @Input() editable = false;
  /** false = min / max are shown but not typed (they come from the saved readings) */
  @Input() minMaxEditable = true;
  /** Placeholder of the value box (e.g. the unit) */
  @Input() placeholder = '';
  @Output() valueChange = new EventEmitter<LabValue>();

  /** No value typed or saved yet (the lab only runs the tests that were ordered). */
  get isEmpty(): boolean {
    return this.labValue.value === '' || this.labValue.value === null || this.labValue.value === undefined;
  }

  onValueInput(raw: string): void {
    this.labValue.value = raw;
    this.recomputeFlag();
    this.valueChange.emit(this.labValue);
  }

  onMinInput(raw: string): void {
    this.labValue.min = raw;
    this.valueChange.emit(this.labValue);
  }

  onMaxInput(raw: string): void {
    this.labValue.max = raw;
    this.valueChange.emit(this.labValue);
  }

  /**
   * Derive low / normal / high / critical from the numeric value vs refRange.
   * Supports ranges like "10 - 60", "< 45", "> 5", "4.0 - 11.0".
   * Critical = beyond 2× the distance outside the ref band (or absolute for upper-only).
   */
  recomputeFlag(): void {
    const num = this.parseNumber(this.labValue.value);
    if (num == null) {
      this.labValue.flag = 'normal';
      return;
    }
    if (!this.labValue.refRange) return;

    const bounds = this.parseRefRange(this.labValue.refRange);
    if (!bounds) return;

    const { low, high } = bounds;
    let flag: VitalFlag = 'normal';

    if (low != null && high != null) {
      const span = high - low || 1;
      if (num < low) {
        flag = num < low - span ? 'critical' : 'low';
      } else if (num > high) {
        flag = num > high + span ? 'critical' : 'high';
      }
    } else if (high != null && low == null) {
      // e.g. "< 45"
      if (num > high) {
        flag = num > high * 2 ? 'critical' : 'high';
      }
    } else if (low != null && high == null) {
      // e.g. "> 5"
      if (num < low) {
        flag = num < low / 2 ? 'critical' : 'low';
      }
    }

    this.labValue.flag = flag;
  }

  private parseNumber(v: string | number): number | null {
    if (typeof v === 'number' && !Number.isNaN(v)) return v;
    const s = String(v).replace(/[^\d.<>-]/g, '').trim();
    if (!s || s.startsWith('<') || s.startsWith('>')) return null;
    const n = parseFloat(s);
    return Number.isFinite(n) ? n : null;
  }

  private parseRefRange(ref: string): { low: number | null; high: number | null } | null {
    const cleaned = ref.replace(/,/g, '').trim();
    // "10 - 60" / "4.0 - 11.0"
    const range = cleaned.match(/^([\d.]+)\s*[-–]\s*([\d.]+)$/);
    if (range) {
      return { low: parseFloat(range[1]), high: parseFloat(range[2]) };
    }
    // "< 45" / "≤ 5.0"
    const lt = cleaned.match(/^[<≤]\s*([\d.]+)$/);
    if (lt) return { low: null, high: parseFloat(lt[1]) };
    // "> 5" / "≥ 10"
    const gt = cleaned.match(/^[>≥]\s*([\d.]+)$/);
    if (gt) return { low: parseFloat(gt[1]), high: null };
    return null;
  }
}
