import { Routes } from '@angular/router';
import { CaseReviewComponent } from './components/case-review/case-review.component';
import { PatientHistoryComponent } from './components/patient-history/patient-history.component';

export const routes: Routes = [
  // The queue + the open case. ?admission=<id> keeps the open case in the address.
  { path: '', component: CaseReviewComponent },
  // A patient's visits (Year > Month > Day). ?from=<admissionId> = "back to the case".
  { path: 'patients/:patientId/history', component: PatientHistoryComponent },
  { path: '**', redirectTo: '' },
];
