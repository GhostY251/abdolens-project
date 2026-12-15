import { Component, ElementRef, Input, OnDestroy, ViewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { CardComponent, AllergyBadgeComponent } from '@shared-ui';
import { AllergyInfo } from '@shared-ui';

type AllergySeverity = 'mild' | 'moderate' | 'severe';

interface AllergyItem {
  substance: string;
  severity: AllergySeverity;
}
@Component({
  selector: 'app-patient-identification-card',
  standalone: true,
  imports: [CommonModule, FormsModule, CardComponent, AllergyBadgeComponent],
  templateUrl: './patient-identification-card.component.html',
  styleUrl: './patient-identification-card.component.scss',
})
export class PatientIdentificationCardComponent implements OnDestroy {
  @Input() allergy: AllergyInfo = {
    substance: 'Penicillin',
    severity: 'anaphylaxis',
  };

  /** Shown after save (the system gives the MRN). */
  @Input() mrn = '';
  fullName = '';
  age: number | null = null;
  sex: 'M' | 'F' = 'M';
  dob = '';          // ISO format for <input type="date">
  arrivalMode: 'Ambulatory' | 'EMS' = 'Ambulatory';
  /** The real arrival time is stamped by the server on save; this is the time on screen now. */
  arrivalTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
  nationalId = '';

  allergies: AllergyItem[] = [];

  showAllergyForm = false;
  newAllergyName = '';
  newAllergySeverity: AllergySeverity = 'mild';

  // The backend knows three levels (MILD / MODERATE / SEVERE).
  readonly severityOptions: AllergySeverity[] = ['mild', 'moderate', 'severe'];

  openAllergyForm(): void {
    this.showAllergyForm = true;
    this.newAllergyName = '';
    this.newAllergySeverity = 'mild';
  }

  cancelAllergyForm(): void {
    this.showAllergyForm = false;
  }

  addAllergy(): void {
    const name = this.newAllergyName.trim();
    if (!name) return;
    this.allergies.push({ substance: name, severity: this.newAllergySeverity });
    this.showAllergyForm = false;
  }

  removeAllergy(index: number): void {
    this.allergies.splice(index, 1);
  }

  /** User changed the date → recalculate age */
  onDobChange(value: string): void {
    this.dob = value;
    if (!value) {
      this.age = null;
      return;
    }
    const birth = new Date(value);
    const today = new Date();
    let calculated = today.getFullYear() - birth.getFullYear();
    const m = today.getMonth() - birth.getMonth();
    if (m < 0 || (m === 0 && today.getDate() < birth.getDate())) {
      calculated--;
    }
    this.age = calculated;
  }

  setSex(s: 'M' | 'F'): void {
    this.sex = s;
  }

  setArrivalMode(mode: 'Ambulatory' | 'EMS'): void {
    this.arrivalMode = mode;
  }

  /** Empty the card for the next patient. */
  reset(): void {
    this.mrn = '';
    this.fullName = '';
    this.age = null;
    this.sex = 'M';
    this.dob = '';
    this.arrivalMode = 'Ambulatory';
    this.arrivalTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
    this.nationalId = '';
    this.allergies = [];
    this.showAllergyForm = false;
  }

  showQrModal = false;
  isScanning = false;
  private stream: MediaStream | null = null;

  @ViewChild('qrVideo') qrVideo!: ElementRef<HTMLVideoElement>;

  cameraError = '';

  openQrScanner(): void {
    this.cameraError = '';
    this.showQrModal = true;
    this.isScanning = true;

    // Give the modal a tick to render, then start the camera
    setTimeout(() => this.startCamera(), 100);
  }

  closeQrScanner(): void {
    this.stopCamera();
    this.showQrModal = false;
    this.isScanning = false;
  }

  private async startCamera(): Promise<void> {
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' }, // prefer back camera on phones
        audio: false,
      });

      if (this.qrVideo?.nativeElement) {
        this.qrVideo.nativeElement.srcObject = this.stream;
      }
    } catch (err) {
      console.error('Camera access denied or not available', err);
      this.cameraError = 'Unable to access the camera. Please allow camera permission.';
      this.isScanning = false;
    }
  }

  private stopCamera(): void {
    if (this.stream) {
      this.stream.getTracks().forEach(track => track.stop());
      this.stream = null;
    }
    if (this.qrVideo?.nativeElement) {
      this.qrVideo.nativeElement.srcObject = null;
    }
  }

  ngOnDestroy(): void {
    this.stopCamera();
  }
  
}