import { PlatformLocation } from '@angular/common';
import { Meta } from '@angular/platform-browser';
import { DestroyRef, Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { EMPTY, defer, finalize, fromEvent, merge, of, switchMap, tap, timer, type Subscription } from 'rxjs';
import { PageVisibility } from '../shared/page-visibility.service';
import { hasPendingWrites } from '../../backend/db.ts';
import { AppState } from '../data/app-state.service';
import { ReviewQueue } from '../data/review-queue.service';
import { AddWordSheet } from '../features/add-word/add-word-sheet.service';
import { DriveSync } from '../features/settings/drive-sync.service';
import { StudySession } from '../features/study/study-session.service';

@Injectable({ providedIn: 'root' })
export class PwaUpdates {
  private readonly app = inject(AppState);
  private readonly reviews = inject(ReviewQueue);
  private readonly drive = inject(DriveSync);
  private readonly study = inject(StudySession);
  private readonly addWord = inject(AddWordSheet);
  private readonly destroy = inject(DestroyRef);
  private readonly visibility = inject(PageVisibility);
  private readonly base = inject(PlatformLocation).getBaseHrefFromDOM() || '/';
  private readonly workers = navigator.serviceWorker;
  private readonly version = inject(Meta).getTag('name="app-version"')?.content;
  private readonly registration = signal<ServiceWorkerRegistration | null>(null);
  private readonly activeVersion = signal('');
  private readonly workerState = signal(0);
  private readonly watched = new WeakSet<ServiceWorker>();
  private lastCheck = -Infinity;
  private checking = false;
  private reloading = false;
  private controllerBeforeUpdate?: ServiceWorker | null;
  private activationTimer?: Subscription;
  private reviewApproved = false;
  readonly busy = signal(false);
  readonly message = signal('New version available');
  readonly waiting = computed(() => {
    this.workerState();
    const registration = this.registration();
    return registration?.active ? registration.waiting : null;
  });
  readonly outdated = computed(() => !!this.activeVersion() && this.activeVersion() !== this.version);
  readonly visible = computed(() => this.busy() || !!this.waiting() || this.outdated());

  constructor() {
    if (!this.workers || !this.version) return;
    const foreground = () => {
      if (this.visibility.hidden()) return;
      this.reportVersion();
      this.check();
    };
    fromEvent(this.workers, 'controllerchange').pipe(takeUntilDestroyed()).subscribe(() => this.reportVersion());
    fromEvent<MessageEvent>(this.workers, 'message').pipe(takeUntilDestroyed()).subscribe(event => {
      if (event.source !== this.workers.controller || event.data?.type !== 'ACTIVE_VERSION') return;
      this.activeVersion.set(event.data.version);
      if (this.busy() && this.outdated() && event.source !== this.controllerBeforeUpdate) this.reload();
    });
    merge(fromEvent(window, 'pageshow'), fromEvent(window, 'focus')).pipe(takeUntilDestroyed()).subscribe(foreground);
    fromEvent(window, 'online').pipe(takeUntilDestroyed()).subscribe(() => this.check(true));
    effect(() => {
      if (!this.visibility.hidden()) untracked(foreground);
    });
  }

  private reportVersion(): void {
    this.workers.controller?.postMessage({ type: 'CLIENT_VERSION', version: this.version });
  }

  private watch(registration: ServiceWorkerRegistration): void {
    const installing = registration.installing;
    if (installing && !this.watched.has(installing)) {
      this.watched.add(installing);
      fromEvent(installing, 'statechange').pipe(takeUntilDestroyed(this.destroy)).subscribe(() => this.workerState.update(n => n + 1));
    }
    this.workerState.update(n => n + 1);
  }

  private check(retry = false): void {
    if (this.checking || this.visibility.hidden() || !navigator.onLine || (!retry && Date.now() - this.lastCheck < 60_000)) return;
    this.checking = true;
    this.lastCheck = Date.now();
    const installed = this.registration();
    const registration = installed ? of(installed) : defer(() => {
      const url = new URL('sw.js', new URL(this.base, window.location.href));
      return this.workers.register(url, { updateViaCache: 'none' });
    }).pipe(tap(current => {
      fromEvent(current, 'updatefound').pipe(takeUntilDestroyed(this.destroy)).subscribe(() => this.watch(current));
      this.registration.set(current);
    }));
    registration.pipe(
      switchMap(current => {
        this.watch(current);
        return current.active && !current.installing ? defer(() => current.update()) : EMPTY;
      }),
      takeUntilDestroyed(this.destroy),
      finalize(() => {
        this.checking = false;
        this.workerState.update(n => n + 1);
      })
    ).subscribe({ error: () => { /* Retry on the next foreground check. */ } });
  }

  private blocker(): string {
    if (this.reviews.saving()) {
      this.reviews.flush().subscribe();
      return 'Saving reviews. Try again shortly.';
    }
    if (hasPendingWrites() || this.drive.busy()) return 'Wait for saving or syncing to finish.';
    const { read, words } = this.addWord.drafts();
    return this.app.reloadMessage() ||
      (read || words || this.app.hasSheet('editor') ? 'Finish editing before updating.' : '');
  }

  private hasActiveReview(): boolean { return this.study.active() || this.app.hasSheet('reading-card'); }

  apply(): void {
    const waiting = this.waiting();
    if (this.busy() || this.reloading || (!waiting && !this.outdated())) return;
    const blocker = this.blocker();
    if (blocker) { this.message.set(blocker); return; }
    this.reviewApproved = this.hasActiveReview();
    if (this.reviewApproved && !window.confirm('Updating reloads the app and ends this review session. Saved reviews are kept. Update now?')) return;
    if (!waiting) { this.reload(); return; }
    this.busy.set(true);
    this.message.set('Updating…');
    this.controllerBeforeUpdate = this.workers.controller;
    try {
      waiting.postMessage({ type: 'APPLY_UPDATE' });
      this.activationTimer = timer(15_000).pipe(takeUntilDestroyed(this.destroy)).subscribe(() => {
        this.busy.set(false);
        this.message.set('The update timed out. Try again.');
        this.reportVersion();
      });
    } catch {
      this.busy.set(false);
      this.message.set('Couldn’t apply the update. Try again.');
    }
  }

  private reload(): void {
    if (this.reloading) return;
    this.activationTimer?.unsubscribe();
    this.busy.set(false);
    const blocker = this.blocker();
    if (blocker || this.visibility.hidden() || (this.hasActiveReview() && !this.reviewApproved)) {
      this.message.set(blocker || 'Update ready. Tap Update to reload.');
      return;
    }
    this.reloading = true;
    window.location.reload();
  }
}
