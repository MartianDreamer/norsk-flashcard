import type { ReviewState, Score } from './models.ts';
import { DefaultScheduler } from 'ts-fsrs';
import { shuffle } from './config.ts';

const schedulerReady = DefaultScheduler();
let scheduler: Awaited<typeof schedulerReady> | undefined;

export class FsrsScheduler {
  static DAY_MS = 24 * 60 * 60 * 1000;

  static async prepare() {
    scheduler ??= await schedulerReady;
  }

  static emptyState(): ReviewState {
    return { version: 2, reps: 0, avgScore: 0, lastScore: 0, lastDttmMs: 0, card: null };
  }

  static applyReview(state: ReviewState, score: number, dttmMs: number): ReviewState {
    if (!scheduler) throw new Error('Scheduler has not been initialized.');
    const previous = state?.version === 2 ? state : FsrsScheduler.emptyState();
    const grade = Math.min(4, Math.max(1, Math.round(Number(score)) || 1)) as Score;
    const now = new Date(dttmMs);
    const saved = previous.card;
    const card = saved ? { ...saved, dueAt: new Date(saved.dueAt), lastReviewAt: saved.lastReviewAt ? new Date(saved.lastReviewAt) : null } : scheduler.newCard({ now });
    const result = scheduler.review({ card, grade, now });
    return {
      version: 2, card: result.card, reps: result.card.reps,
      avgScore: Math.round((previous.reps ? previous.avgScore * 0.65 + grade * 0.35 : grade) * 10) / 10,
      lastScore: grade, lastDttmMs: dttmMs
    };
  }

  static metrics(state: ReviewState, nowMs: number) {
    if (!state?.reps || !state.card) return { bucket: 'new', overdueRatio: 0 };
    const due = new Date(state.card.dueAt).getTime();
    return { bucket: due <= nowMs ? 'due' : 'ahead', overdueRatio: due <= nowMs ? 1.2 : 0 };
  }

  static order<T extends { state: ReviewState }>(words: T[], limit: number, nowMs: number) {
    const due: T[] = [], fresh: T[] = [], ahead: T[] = [];
    for (const word of words) {
      const bucket = FsrsScheduler.metrics(word.state, nowMs).bucket;
      (bucket === 'new' ? fresh : bucket === 'due' ? due : ahead).push(word);
    }
    const byDue = (a: T, b: T) => new Date(a.state.card!.dueAt).getTime() - new Date(b.state.card!.dueAt).getTime();
    due.sort(byDue);
    ahead.sort(byDue);
    // Show upcoming cards only when there are no due or new cards.
    return (due.length || fresh.length ? [...due, ...shuffle(fresh)] : ahead).slice(0, limit);
  }
}
