import { Component, EventEmitter, Input, OnChanges, Output, SimpleChanges } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { CardComponent, LabValueTileComponent } from '@shared-ui';
import { LabAcuity, LabCategory, LabCategoryField } from '../../models/lab.model';

// The 26 tests, grouped by category (original design). The categories come from the dashboard,
// built from the real catalog + the values saved for this patient.
//  - Standard patient: each tile shows the current value + min / max of the saved values.
//  - Urgent / critical patient: only the current value (less to read, faster to act).
// Typing in a tile prepares a NEW value; nothing is saved until "Save progress" or "Save results".
@Component({
  selector: 'app-lab-entry-form',
  standalone: true,
  imports: [CommonModule, FormsModule, CardComponent, LabValueTileComponent],
  templateUrl: './lab-entry-form.component.html',
  styleUrl: './lab-entry-form.component.scss',
})
export class LabEntryFormComponent implements OnChanges {
  /** Current patient acuity — when 'standard', min/max are shown on tiles */
  @Input() acuity: LabAcuity = 'urgent';
  /** Categories of the selected patient (built by the dashboard from the API) */
  @Input() sourceCategories: LabCategory[] | null = null;
  /** false = the lab is done or the visit is closed: nothing can be typed */
  @Input() editable = true;
  @Input() canComplete = false;
  @Input() canReopen = false;
  @Input() busy = false;
  /** Fires when any lab value is edited */
  @Output() valueEdited = new EventEmitter<void>();
  @Output() saveProgress = new EventEmitter<{ test: string; value: number }[]>();
  @Output() complete = new EventEmitter<{ test: string; value: number }[]>();
  @Output() reopen = new EventEmitter<void>();
  @Output() voidValue = new EventEmitter<string>();
  @Output() invalid = new EventEmitter<string>();

  totalParams = 0;
  populated = 0;
  categories: LabCategory[] = [];
  voidTest = '';

  /** Which category titles are expanded */
  openMap: Record<string, boolean> = {};

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['acuity'] || changes['sourceCategories']) {
      this.rebuild();
    }
  }

  isOpen(title: string): boolean {
    return this.openMap[title] !== false;
  }

  toggleCategory(title: string): void {
    this.openMap[title] = !this.isOpen(title);
  }

  private rebuild(): void {
    const raw = this.sourceCategories ?? [];
    const showMinMax = this.acuity === 'standard';

    this.categories = raw.map((cat) => ({
      ...cat,
      fields: cat.fields.map((f) => this.mapField(f, showMinMax)),
    }));

    this.totalParams = this.categories.reduce((n, c) => n + c.fields.length, 0);
    this.countPopulated();

    // A new patient: open the groups that were ordered, already have values or are flagged.
    this.openMap = {};
    for (const cat of this.categories) {
      const hasAlert = cat.fields.some((f) => f.savedValue && (f.flag === 'critical' || f.flag === 'high' || f.flag === 'low'));
      this.openMap[cat.title] = !!cat.defaultOpen || hasAlert;
    }
  }

  private mapField(f: LabCategoryField, showMinMax: boolean): LabCategoryField {
    if (showMinMax && f.savedValue) {
      return { ...f };
    }
    const { min, max, ...rest } = f;
    return rest;
  }

  private countPopulated(): void {
    this.populated = this.categories.reduce((n, c) => n + c.fields.filter((f) => String(f.value ?? '').trim() !== '').length, 0);
  }

  readonly byTitle = (_: number, cat: LabCategory) => cat.title;
  readonly byLabel = (_: number, field: LabCategoryField) => field.test ?? field.label;

  onTileChange(): void {
    this.countPopulated();
    this.valueEdited.emit();
  }

  /** Values typed in the tiles that differ from what is saved = the new values to send. */
  get typed(): LabCategoryField[] {
    return this.categories.flatMap((c) => c.fields).filter((f) => {
      const text = String(f.value ?? '').trim();
      return f.test && text !== '' && text !== (f.savedValue ?? '');
    });
  }

  get savedFields(): LabCategoryField[] {
    return this.categories.flatMap((c) => c.fields).filter((f) => !!f.savedValue);
  }

  private collect(): { test: string; value: number }[] | null {
    const out: { test: string; value: number }[] = [];
    for (const f of this.typed) {
      const value = Number(String(f.value).replace(',', '.'));
      if (!Number.isFinite(value) || value < 0) {
        this.invalid.emit(`"${f.value}" is not a valid number for ${f.label}.`);
        return null;
      }
      out.push({ test: f.test!, value });
    }
    return out;
  }

  onSaveProgress(): void {
    const values = this.collect();
    if (values) this.saveProgress.emit(values);
  }

  onComplete(): void {
    const values = this.collect();
    if (values) this.complete.emit(values);
  }
}
