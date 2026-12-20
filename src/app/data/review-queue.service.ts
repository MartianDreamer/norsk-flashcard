import { DestroyRef, Injectable, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { catchError, defer, map, of, shareReplay, switchMap, tap, timer, type Observable, type Subscription } from 'rxjs';
import { AppState } from './app-state.service';
import type { Card, Review, Score } from '../../backend/models';

type ReviewTab = 'study' | 'read';

@Injectable({ providedIn: 'root' })
export class ReviewQueue {
  private readonly state = inject(AppState);
  private readonly destroy = inject(DestroyRef);
  private readonly pending: Review[] = [];
  private readonly sources = new Set<ReviewTab>();
  private running?: Observable<Card[] | null>;
  private retry?: Subscription;
  readonly saving = signal(false);
  readonly reviewed = signal<Card[]>([]);

  add(card: Card, score: Score, source: ReviewTab): void {
    this.sources.add(source);
    this.pending.push({ sheet: card.sheet, row: card.row, score, dttmMs: Date.now() });
    this.saving.set(true);
    this.state.badge(source, 'syncing', `Syncing (${this.pending.length})`);
  }

  flush(limit?: string): Observable<Card[] | null> {
    return defer(() => {
      this.retry?.unsubscribe();
      if (this.running) return this.running.pipe(switchMap(() => this.flush(limit)));
      if (!this.pending.length) return of(null);
      const batch = this.pending.splice(0);
      this.running = this.state.data.review(batch, limit).pipe(
        tap(result => {
          this.reviewed.set(result.reviewedCards);
          this.state.vocabularyRevision.update(n => n + 1);
          this.state.activityRevision.update(n => n + 1);
          if (!this.pending.length) {
            this.saving.set(false);
            for (const tab of this.sources) this.state.badge(tab, 'saved', 'Saved');
            this.sources.clear();
          }
        }),
        map(result => result.nextCards),
        catchError(() => {
          this.pending.unshift(...batch);
          for (const tab of this.sources) this.state.badge(tab, 'error', 'Retry pending');
          this.retry = timer(2000).pipe(
            tap(() => { this.retry = undefined; }),
            switchMap(() => this.flush(limit)),
            takeUntilDestroyed(this.destroy)
          ).subscribe();
          return of(null);
        }),
        tap(() => { this.running = undefined; }),
        shareReplay(1)
      );
      return this.running;
    });
  }

  flushBeforeWrite(): Observable<Card[] | null> {
    return this.flush().pipe(tap(() => {
      if (this.saving()) throw new Error('Wait for your study results to save, then try again.');
    }));
  }
}
