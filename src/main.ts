import { bootstrapApplication } from '@angular/platform-browser';
import { provideRouter, withHashLocation } from '@angular/router';
import { defer, map } from 'rxjs';
import { App } from './app/shell/app/app.component';

defer(() => bootstrapApplication(App, {
  providers: [provideRouter([
    { path: 'study', loadComponent: () => defer(() => import('./app/features/study/study.component')).pipe(map(module => module.Study)) },
    { path: 'read', loadComponent: () => defer(() => import('./app/features/reading/reading.component')).pipe(map(module => module.Reading)) },
    { path: 'words', loadComponent: () => defer(() => import('./app/features/words/words.component')).pipe(map(module => module.Words)) },
    { path: 'achievements', loadComponent: () => defer(() => import('./app/features/achievements/achievements.component')).pipe(map(module => module.Achievements)) },
    { path: 'settings', loadComponent: () => defer(() => import('./app/features/settings/settings.component')).pipe(map(module => module.SettingsView)) },
    { path: '', pathMatch: 'full', redirectTo: 'study' },
    { path: '**', redirectTo: 'study' }
  ], withHashLocation())]
})).subscribe({ error: error => console.error(error) });
