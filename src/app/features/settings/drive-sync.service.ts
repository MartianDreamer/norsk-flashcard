import { DOCUMENT } from '@angular/common';
import { DestroyRef, Injectable, RendererFactory2, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Observable, defer, finalize, fromEvent, of, switchMap, tap, throwError, timeout } from 'rxjs';
import { driveScope, getDriveSyncState, syncDrive } from '../../../backend/drive-sync.ts';
import { AppState } from '../../data/app-state.service';
import { ReviewQueue } from '../../data/review-queue.service';
import { errorMessage } from '../../shared/errors';

declare const GOOGLE_DRIVE_CLIENT_ID: string;

interface OAuthClient {
  initTokenClient(config: {
    client_id: string;
    scope: string;
    include_granted_scopes: boolean;
    callback(response: { access_token?: string; expires_in?: number }): void;
    error_callback(error: { type: string }): void;
  }): { requestAccessToken(config: { prompt: string }): void };
  hasGrantedAllScopes(response: object, scope: string): boolean;
}

interface Conflict { key: string; heads: { id: string; date: string }[] }

const authorize = 'Connect Google Drive to sync this device.';
const messages: Record<string, string> = {
  empty: 'There is no data to sync yet.',
  uploaded: 'Saved to Google Drive.',
  changed: 'The earlier copy was synced. Tap Sync now again to save newer edits.',
  current: 'This device and Google Drive are up to date.',
  'restore-pending': 'A Drive copy is ready to restore. Sync now again while you’re in Settings.',
  stale: 'The available copies changed. Tap Sync now to check again.',
  authorize,
  'pending-reviews': 'Waiting for study results to save.'
};

@Injectable({ providedIn: 'root' })
export class DriveSync {
  private readonly app = inject(AppState);
  private readonly reviews = inject(ReviewQueue);
  private readonly clientId = typeof GOOGLE_DRIVE_CLIENT_ID === 'undefined' ? '' : GOOGLE_DRIVE_CLIENT_ID.trim();
  private readonly destroy = inject(DestroyRef);
  private readonly page = inject(DOCUMENT);
  private readonly renderer = inject(RendererFactory2).createRenderer(null, null);
  private token?: { value: string; expires: number };
  readonly ready = signal(false);
  readonly busy = signal(false);
  readonly restoring = signal(false);
  readonly conflict = signal<Conflict | null>(null);
  readonly selected = signal('');
  readonly message = signal('');

  constructor() {
    if (!this.clientId) {
      this.message.set('Google Drive sync has not been configured for this site.');
      return;
    }
    const script: HTMLScriptElement = this.renderer.createElement('script');
    this.renderer.setProperty(script, 'src', 'https://accounts.google.com/gsi/client');
    this.renderer.setProperty(script, 'referrerPolicy', 'strict-origin-when-cross-origin');
    this.renderer.setProperty(script, 'async', true);
    fromEvent(script, 'load').pipe(takeUntilDestroyed()).subscribe(() => this.ready.set(true));
    fromEvent(script, 'error').pipe(takeUntilDestroyed()).subscribe(() => {
      this.message.set('Google sign-in could not load. Check your connection and reload.');
    });
    this.renderer.appendChild(this.page.head, script);
    defer(() => getDriveSyncState()).pipe(takeUntilDestroyed()).subscribe({
      next: state => {
        if (state && !this.message()) this.message.set(`Last synced ${new Date(state.time).toLocaleString()}.`);
      },
      error: () => { /* The next sync can still report its own status. */ }
    });
    this.destroy.onDestroy(() => this.renderer.removeChild(this.page.head, script));
  }

  apply(): void {
    const copy = this.selected();
    const conflict = this.conflict();
    if (!copy || !conflict) return;
    if (copy !== 'local' && !window.confirm('Replace the data on this device with the selected Drive copy?')) return;
    this.run({ key: conflict.key, copy });
  }

  private hasToken(): boolean { return !!this.token && this.token.expires - Date.now() >= 60_000; }

  private requestToken(): Observable<{ value: string; expires: number }> {
    const oauth = (globalThis as typeof globalThis & { google?: { accounts: { oauth2: OAuthClient } } }).google?.accounts.oauth2;
    if (!oauth) return throwError(() => new Error('Google sign-in could not load. Check your connection and reload.'));
    return new Observable<{ value: string; expires: number }>(subscriber => {
      const client = oauth.initTokenClient({
        client_id: this.clientId,
        scope: driveScope,
        include_granted_scopes: false,
        callback(response) {
          if (!response.access_token || !oauth.hasGrantedAllScopes(response, driveScope)) {
            subscriber.error(new Error('Google Drive access was not granted.'));
          } else {
            subscriber.next({ value: response.access_token, expires: Date.now() + Number(response.expires_in) * 1000 });
            subscriber.complete();
          }
        },
        error_callback(error) {
          subscriber.error(new Error(error.type === 'popup_failed_to_open'
            ? 'Allow the Google sign-in popup and try again.' : 'Google sign-in did not finish. Try again.'));
        }
      });
      client.requestAccessToken({ prompt: 'select_account' });
    }).pipe(timeout({
      first: 120_000,
      with: () => throwError(() => new Error('Google sign-in timed out. Try again.'))
    }));
  }

  run(resolution?: { key: string; copy: string }): void {
    if (this.busy() || !this.ready()) return;
    if (this.reviews.saving() || this.app.tab() !== 'settings') {
      this.message.set('Wait for your study results to save, then try again from Settings.');
      return;
    }
    this.busy.set(true);
    this.message.set('Syncing with Google Drive…');
    const authorization = this.hasToken() ? of(this.token!) : this.requestToken();
    const canRestoreNow = () => this.app.tab() === 'settings' && !this.reviews.saving();
    const synchronize = () => {
      if (!this.hasToken() || !this.token) return { status: 'authorize' } as const;
      if (this.reviews.saving()) return { status: 'pending-reviews' } as const;
      return syncDrive(this.token.value, {
        resolution,
        canRestoreNow,
        applyRestore: restore => {
          this.restoring.set(true);
          return restore();
        }
      });
    };
    authorization.pipe(
      tap(token => { this.token = token; }),
      switchMap(() => {
        if (navigator.locks) return defer(() => navigator.locks.request('norsk-flashkort-drive-sync', synchronize));
        return defer(() => {
          const result = synchronize();
          return 'then' in result ? result : of(result);
        });
      }),
      takeUntilDestroyed(this.destroy),
      finalize(() => this.busy.set(false))
    ).subscribe({
      next: result => {
        if (result.status === 'restored') {
          window.location.reload();
        } else if (result.status === 'conflict' && 'key' in result && result.key && 'heads' in result && result.heads) {
          this.conflict.set({ key: result.key, heads: result.heads });
          this.selected.set('');
          this.message.set('Different copies were found. Choose the copy to use on all devices.');
        } else {
          if (!['paused', 'authorize', 'pending-reviews'].includes(result.status)) this.conflict.set(null);
          this.message.set(messages[result.status] ?? '');
        }
      },
      error: error => {
        this.restoring.set(false);
        if (error instanceof Error && (error.cause === 'account' || error.cause === 401)) this.token = undefined;
        this.message.set(errorMessage(error, 'Google Drive sync failed. Try again.'));
      }
    });
  }
}
