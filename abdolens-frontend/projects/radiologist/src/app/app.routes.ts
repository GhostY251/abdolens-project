import { Routes } from '@angular/router';
import { RadiologyDashboardComponent } from './pages/radiology-dashboard/radiology-dashboard.component';

export const routes: Routes = [
  { path: '', component: RadiologyDashboardComponent },
  { path: '**', redirectTo: '' },
];