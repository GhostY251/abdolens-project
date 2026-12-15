import { Routes } from '@angular/router';
import { LabDashboardComponent } from './components/lab-dashboard/lab-dashboard.component';

export const routes: Routes = [
  { path: '', component: LabDashboardComponent },
  { path: '**', redirectTo: '' },
];