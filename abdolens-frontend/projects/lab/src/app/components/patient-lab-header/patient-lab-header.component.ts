import { Component, EventEmitter, Input, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { CardComponent } from '@shared-ui';
import { LabAcuity } from '../../models/lab.model';

@Component({
  selector: 'app-patient-lab-header',
  standalone: true,
  imports: [CommonModule, FormsModule, CardComponent],
  templateUrl: './patient-lab-header.component.html',
  styleUrl: './patient-lab-header.component.scss',
})
export class PatientLabHeaderComponent {
  @Input() name = 'Michael K., 54 M';
  @Input() mrn = '8849204';
  /** Empty / "Unassigned" means lab agent must pick a bay */
  @Input() bay = 'Bay 04';
  @Input() arrival = '03:12';
  @Input() orderingPhysician = 'Dr. Amira K. (Attending ED)';
  @Input() protocol = 'Acute Abdomen Protocol';
  /** Lab / radiology status chips (replace the old fake barcode) */
  @Input() labStatus = '';
  @Input() radiologyStatus = '';
  /** Bottom strip: real steps of the visit (e.g. "Triage 00:16 · Lab started 00:51 · 5 values") */
  @Input() progress = '';
  /** The backend only allows going DOWN to Standard (by a signed decision); up is automatic */
  @Input() canDowngrade = false;
  @Input() canAssignBay = true;

  /**
   * Free bays only — parent filters against the static occupancy map.
   * Never list occupied beds here.
   */
  @Input() availableBays: string[] = [];

  @Input() acuity: LabAcuity = 'urgent';
  @Output() acuityChange = new EventEmitter<LabAcuity>();
  @Output() bayChange = new EventEmitter<string>();

  acuityOptions: { value: LabAcuity; label: string }[] = [
    { value: 'standard', label: 'Standard' },
    { value: 'urgent', label: 'Urgent' },
    { value: 'critical', label: 'Critical' },
  ];

  assigningBay = false;
  draftBay = '';

  get hasBay(): boolean {
    const b = (this.bay || '').trim();
    return !!b && b.toLowerCase() !== 'unassigned' && b.toLowerCase() !== 'none';
  }

  get hasFreeBays(): boolean {
    return this.availableBays.length > 0;
  }

  get initials(): string {
    const base = (this.name || '').split(',')[0].trim();
    const parts = base.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) {
      return (parts[0][0] + parts[1][0]).toUpperCase();
    }
    return (parts[0]?.slice(0, 2) || '??').toUpperCase();
  }

  // Only "Standard" can be chosen by hand (= Downgrade, the dashboard asks to confirm).
  // Urgent / Critical are set by the rules and the lab values, never by a click.
  canPick(a: LabAcuity): boolean {
    return a === this.acuity || (a === 'standard' && this.canDowngrade);
  }

  setAcuity(a: LabAcuity): void {
    if (a !== this.acuity && this.canPick(a)) {
      this.acuityChange.emit(a);
    }
  }

  startAssignBay(): void {
    if (!this.hasFreeBays || !this.canAssignBay) return;
    this.assigningBay = true;
    this.draftBay = this.availableBays[0];
  }

  cancelAssignBay(): void {
    this.assigningBay = false;
  }

  confirmAssignBay(): void {
    if (!this.draftBay) return;
    // Guard: only allow a bay that is still in the available list
    if (!this.availableBays.includes(this.draftBay)) return;
    this.bayChange.emit(this.draftBay);
    this.assigningBay = false;
  }
}
