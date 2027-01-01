import { signal } from '@angular/core';
import { firstValueFrom, of, Subject, throwError, type Observable } from 'rxjs';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppState } from './app-state.service';
import type { Card, Review } from '../../backend/models';
import { ReviewQueue } from './review-queue.service';

const card: Card = {
  sheet: 'noun', row: 2, english: 'city', norsk: 'en by', details: [],
  lastScore: 0, avgScore: 0, daysSinceVisit: 99999, isOverdue: false, customRate: null
};

describe('ReviewQueue', () => {
  const review = vi.fn<(batch: Review[], limit?: string) => Observable<{ nextCards: Card[] | null; reviewedCards: Card[] }>>();
  const badge = vi.fn();
  const app = { data: { review }, badge, activityRevision: signal(0), vocabularyRevision: signal(0) };
  let queue: ReviewQueue;

  beforeEach(() => {
    vi.useFakeTimers();
    review.mockReset();
    badge.mockReset();
    TestBed.configureTestingModule({ providers: [{ provide: AppState, useValue: app }] });
    queue = TestBed.inject(ReviewQueue);
  });
  afterEach(() => vi.useRealTimers());

  it('retries uncommitted reviews without marking them as saved', async () => {
    const updated = { ...card, lastScore: 3 };
    review.mockReturnValueOnce(throwError(() => new Error('Storage unavailable')))
      .mockReturnValueOnce(of({ reviewedCards: [updated], nextCards: null }));
    queue.add(card, 3, 'read');
    await firstValueFrom(queue.flush());
    expect(queue.saving()).toBe(true);
    expect(badge).toHaveBeenLastCalledWith('read', 'error', 'Retry pending');

    await vi.advanceTimersByTimeAsync(2000);
    expect(review).toHaveBeenCalledTimes(2);
    expect(review.mock.calls[0][0]).toEqual(review.mock.calls[1][0]);
    expect(queue.saving()).toBe(false);
    expect(queue.reviewed()).toEqual([updated]);
  });

  it('serializes reviews added while a previous transaction is in flight', async () => {
    const transaction = new Subject<{ reviewedCards: Card[]; nextCards: Card[] | null }>();
    review.mockReturnValueOnce(transaction).mockReturnValueOnce(of({ reviewedCards: [card], nextCards: [card] }));

    queue.add(card, 2, 'read');
    const first = firstValueFrom(queue.flush());
    queue.add(card, 4, 'study');
    const second = firstValueFrom(queue.flush('10'));
    expect(review).toHaveBeenCalledTimes(1);
    transaction.next({ reviewedCards: [card], nextCards: null });
    transaction.complete();
    await first;
    expect(await second).toEqual([card]);
    expect(review.mock.calls[1]).toEqual([[expect.objectContaining({ score: 4 })], '10']);
    expect(badge).toHaveBeenCalledWith('study', 'saved', 'Saved');
  });

  it('drains queued reviews before moving a card and blocks new ratings for its old key during the move', async () => {
    const transaction = new Subject<{ reviewedCards: Card[]; nextCards: Card[] | null }>();
    const disposition = new Subject<Card>();
    const move = vi.fn(() => disposition);
    review.mockReturnValueOnce(transaction);
    queue.add(card, 3, 'study');

    const result = firstValueFrom(queue.moveCard(card, move));
    expect(move).not.toHaveBeenCalled();
    expect(queue.add(card, 4, 'read')).toBe(false);
    transaction.next({ reviewedCards: [card], nextCards: null });
    transaction.complete();
    expect(move).toHaveBeenCalledTimes(1);
    expect(queue.add(card, 4, 'read')).toBe(false);

    const moved: Card = { ...card, sheet: 'misc' };
    disposition.next(moved);
    disposition.complete();
    expect(await result).toEqual(moved);
    expect(queue.add(moved, 4, 'read')).toBe(true);
  });
});
