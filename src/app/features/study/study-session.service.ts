import { DestroyRef, Injectable, computed, effect, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subject, switchMap, timer, type Subscription } from 'rxjs';
import { wordId } from '../../../backend/cards';
import { shuffle } from '../../../backend/config.ts';
import { AppState } from '../../data/app-state.service';
import { ReviewQueue } from '../../data/review-queue.service';
import type { Card, Score, WordKey } from '../../../backend/models';
import { errorMessage } from '../../shared/errors';

@Injectable({ providedIn: 'root' })
export class StudySession {
  private readonly destroy = inject(DestroyRef);
  private readonly app = inject(AppState);
  readonly reviews = inject(ReviewQueue);
  private readonly moved = new Subject<{ previousId: string; card: Card }>();
  readonly wordMoves = this.moved.asObservable();
  readonly deck = signal<Card[]>([]);
  readonly index = signal(0);
  readonly started = signal(false);
  readonly loading = signal(true);
  readonly error = signal('');
  readonly revealed = signal(false);
  readonly exit = signal<Score | null>(null);
  readonly card = computed(() => this.deck()[this.index()] ?? null);
  readonly norwegian = computed(() => this.fronts()[this.index()] ?? false);
  readonly active = computed(() => this.started() && !!this.card());
  private readonly fronts = signal<boolean[]>([]);
  private next: Card[] | null = null;
  private prefetchRequested = false;
  private prefetchGeneration = 0;
  private exitTimer?: Subscription;

  constructor() {
    this.app.badge('study', 'syncing', 'Loading…');
    this.app.initial.pipe(takeUntilDestroyed()).subscribe({
      next: result => {
        this.setDeck(result.cards);
        this.app.badge('study', 'saved', 'Synced');
      },
      error: error => this.fail(error)
    });
    let lastPercent: string;
    let lastLimit: string;
    effect(() => {
      const { norskFrontPercent, cardLimit } = this.app.settings();
      if (lastPercent !== norskFrontPercent) this.assignFronts(norskFrontPercent);
      if (lastLimit !== undefined && lastLimit !== cardLimit) {
        this.next = null;
        this.prefetchRequested = false;
        this.prefetchGeneration++;
      }
      lastPercent = norskFrontPercent;
      lastLimit = cardLimit;
    });
  }

  setDeck(cards: Card[]): void {
    this.exitTimer?.unsubscribe();
    this.next = null;
    this.prefetchRequested = false;
    this.prefetchGeneration++;
    this.index.set(0);
    this.revealed.set(false);
    this.exit.set(null);
    this.deck.set(cards);
    this.assignFronts(this.app.settings().norskFrontPercent);
    this.loading.set(false);
    this.error.set('');
  }

  private assignFronts(percent: string): void {
    const cards = this.deck();
    const start = this.index();
    const indexes = shuffle(cards.slice(start).map((_, index) => index + start));
    const norwegian = new Set(indexes.slice(0, Math.round(indexes.length * Number(percent) / 100)));
    const previous = this.fronts();
    this.fronts.set(cards.map((card, index) => index < start ? previous[index] :
      norwegian.has(index) && !!card.norsk));
  }

  vocabularyChanged(): void {
    this.next = null;
    this.prefetchRequested = false;
    this.prefetchGeneration++;
    if (!this.started() || !this.deck().length) this.refreshQueue();
  }

  wordEdited(original: WordKey, updated: Card): void {
    const previousId = wordId(original);
    this.deck.update(cards => cards.map(card => wordId(card) === previousId
      ? { ...card, sheet: updated.sheet, row: updated.row, english: updated.english, norsk: updated.norsk, details: updated.details } : card));
    if (previousId !== wordId(updated)) this.moved.next({ previousId, card: updated });
    this.vocabularyChanged();
  }

  wordDeleted(deleted: Card): void {
    const cards = this.deck();
    const removed = cards.findIndex(card => card.sheet === deleted.sheet && card.row === deleted.row);
    if (removed >= 0) {
      this.deck.set(cards.filter((_, index) => index !== removed));
      this.fronts.update(fronts => fronts.filter((_, index) => index !== removed));
      if (removed < this.index()) this.index.update(index => index - 1);
      else if (this.index() >= this.deck().length) this.index.set(Math.max(0, this.deck().length - 1));
    }
    this.vocabularyChanged();
  }

  nextDeck(): void {
    if (this.loading() || this.reviews.saving()) return;
    if (this.next) {
      this.setDeck(this.next);
      return;
    }
    this.refreshQueue();
  }

  refreshQueue(): void {
    this.error.set('');
    this.loading.set(true);
    this.app.badge('study', 'syncing', 'Loading cards…');
    this.reviews.flushBeforeWrite().pipe(
      switchMap(() => this.app.data.queue(this.app.settings().cardLimit)),
      takeUntilDestroyed(this.destroy)
    ).subscribe({
      next: cards => {
        this.setDeck(cards);
        this.app.badge('study', 'saved', 'Synced');
      },
      error: error => this.fail(error)
    });
  }

  rate(score: Score): void {
    const card = this.card();
    if (!card || !this.revealed() || this.exit()) return;
    if (!this.reviews.add(card, score, 'study')) return;
    this.exit.set(score);
    this.revealed.set(false);
    this.exitTimer = timer(Math.round(150 * this.app.scale())).pipe(takeUntilDestroyed(this.destroy)).subscribe(() => {
      this.index.update(index => index + 1);
      this.exit.set(null);
      const remaining = this.deck().length - this.index();
      const limit = Number(this.app.settings().cardLimit) || 10;
      const prefetch = remaining <= 3 && !this.prefetchRequested;
      if (prefetch) this.prefetchRequested = true;
      const generation = this.prefetchGeneration;
      this.reviews.flush(prefetch ? String(limit + remaining) : undefined).pipe(takeUntilDestroyed(this.destroy)).subscribe(cards => {
        if (!cards || generation !== this.prefetchGeneration) return;
        const keys = new Set(this.deck().slice(this.index()).map(card => `${card.sheet}:${card.row}`));
        const filtered = cards.filter(card => !keys.has(`${card.sheet}:${card.row}`));
        this.next = (filtered.length ? filtered : cards).slice(0, limit);
      });
    });
  }

  private fail(error: unknown): void {
    this.app.badge('study', 'error', 'Failed to load cards');
    this.loading.set(false);
    this.error.set(errorMessage(error, 'Failed to load cards'));
  }
}
