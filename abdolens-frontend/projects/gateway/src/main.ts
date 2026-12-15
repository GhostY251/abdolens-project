import { bootstrapApplication } from '@angular/platform-browser';
import { appConfig } from './app/app.config';
import { AppComponent } from './app/app.component';

// index.html has <app-root>: start the AppComponent (its router shows the login page).
bootstrapApplication(AppComponent, appConfig).catch((err) => console.error(err));
