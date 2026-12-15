import { Routes } from '@angular/router';
import { TriageIntakeComponent } from './components/triage-intake/triage-intake.component';

export const routes: Routes = [
  { path: '', component: TriageIntakeComponent },
  { path: '**', redirectTo: '' },
];