import { bootstrapApplication } from '@angular/platform-browser';
import { provideRouter, RouteReuseStrategy, withHashLocation } from '@angular/router';
import { defer, map } from 'rxjs';
import { App } from './app/shell/app/app.component';
import { TabRouteReuse } from './app/shell/tab-route-reuse';

defer(() => bootstrapApplication(App, {
  providers: [provideRouter([
    { path: 'study', data: { keepTabOpen: true }, loadComponent: () => defer(() => import('./app/features/study/study.component')).pipe(map(module => module.Study)) },
    { path: 'read', data: { keepTabOpen: true }, loadComponent: () => defer(() => import('./app/features/reading/reading.component')).pipe(map(module => module.Reading)) },
    { path: 'words', data: { keepTabOpen: true }, loadComponent: () => defer(() => import('./app/features/words/words.component')).pipe(map(module => module.Words)) },
    { path: 'achievements', loadComponent: () => defer(() => import('./app/features/achievements/achievements.component')).pipe(map(module => module.Achievements)) },
    { path: 'settings', loadComponent: () => defer(() => import('./app/features/settings/settings.component')).pipe(map(module => module.SettingsView)) },
    { path: '', pathMatch: 'full', redirectTo: 'study' },
    { path: '**', redirectTo: 'study' }
  ], withHashLocation()), { provide: RouteReuseStrategy, useClass: TabRouteReuse }]
})).subscribe({ error: error => console.error(error) });
