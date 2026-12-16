import { shuffle } from './config.js';

/* ------------------------------------------------------------------
 * FSRS-lite scheduling & study queue ordering
 *
 * Each word keeps a small FSRS state:
 *   reps, difficulty (1..10), stability (days), lastDttmMs, lastScore.
 * `FsrsScheduler.applyReview` is the only place the state changes, so a
 * normal rating (O(1) update) and a full rebuild give identical results.
 * ------------------------------------------------------------------ */

export class FsrsScheduler {
  static clamp(val, min, max) {
    return Math.min(max, Math.max(min, val));
  }

  static emptyState() {
    return {
      reps: 0,
      avgScore: 0,
      difficulty: 0,
      stability: 0,
      lastScore: 0,
      lastDttmMs: 0
    };
  }

  /**
   * Pure transition: (state, grade 1..4, dttmMs) -> next state.
   * Grades: 1 Hard, 2 Normal, 3 Easy, 4 Mastered.
   */
  static applyReview(state, score, dttmMs) {
    const grade = Math.min(4, Math.max(1, Math.round(Number(score)) || 1));
    const reps = Number(state.reps) || 0;
    const prevAvg = Number(state.avgScore) || 0;
    const nextAvg = reps === 0 ? grade : prevAvg * 0.65 + grade * 0.35;

    const next = {
      reps: reps + 1,
      avgScore: Math.round(nextAvg * 10) / 10,
      lastScore: grade,
      lastDttmMs: dttmMs,
      difficulty: 0,
      stability: 0
    };

    if (reps === 0) {
      next.difficulty = FsrsScheduler.INIT_D[grade];
      next.stability = FsrsScheduler.INIT_S[grade];
      return next;
    }

    const D = Number(state.difficulty) || 5.0;
    const S = Math.max(0.1, Number(state.stability) || 1.0);
    const elapsedDays = state.lastDttmMs > 0
      ? Math.max(0, (dttmMs - state.lastDttmMs) / FsrsScheduler.DAY_MS)
      : S;

    // Retrievability: probability of recall right now (1.0 = just reviewed).
    const R = 1 / (1 + elapsedDays / (9 * S));

    // Difficulty drifts with the grade and is pulled slightly toward the mean.
    let nextD = FsrsScheduler.clamp(D - 0.8 * (grade - 3), 1, 10);
    nextD = 0.9 * nextD + 0.1 * 4.5;

    let nextS;
    if (grade === 1) {
      // Lapse: stability shrinks, more so if the word was already forgotten.
      nextS = 0.25 * Math.pow(S, 0.45) * Math.exp(0.8 * (1 - R));
      nextS = Math.min(Math.max(0.25, nextS), S);
    } else {
      // Successful recall: bigger gain when recall was harder (spacing effect),
      // almost none when the word was reviewed right after the last review.
      const gradeMult = grade === 2 ? 0.6 : (grade === 3 ? 1.0 : 1.45);
      const gain = Math.exp(0.95) * (11 - nextD) * Math.pow(S, -0.18) *
        (Math.exp(1.1 * (1 - R)) - 1) * gradeMult;
      nextS = S * (1 + gain);
    }

    next.difficulty = Math.round(nextD * 100) / 100;
    next.stability = Math.min(FsrsScheduler.MAX_STABILITY, Math.round(nextS * 100) / 100);
    return next;
  }

  /** Days since last review divided by stability. 1.0 means recall is at ~90%. */
  static overdueRatio(state, nowMs) {
    const elapsedDays = Math.max(0, (nowMs - state.lastDttmMs) / FsrsScheduler.DAY_MS);
    return elapsedDays / Math.max(0.1, state.stability);
  }

  static metrics(state, nowMs) {
    if (!state?.reps) return { bucket: 'new', overdueRatio: 0 };
    const overdueRatio = FsrsScheduler.overdueRatio(state, nowMs);
    const bucket = overdueRatio < 1
      ? 'ahead'
      : (state.avgScore >= 3 && state.lastScore >= 3 ? 'learned' : 'due');
    return { bucket, overdueRatio };
  }

  static order(words, limit, nowMs) {
    const entries = words.map((word, orderId) => ({
      orderId,
      ...FsrsScheduler.metrics(word.state, nowMs),
      isNew: !word.state.reps,
      avgScore: word.state.avgScore,
      payload: word
    }));
    return FsrsScheduler.orderStudyEntries_(entries, limit).map(entry => entry.payload);
  }

  /**
   * Shared weighted-deficit queue interleaver.
   * Each entry: { orderId, bucket, isNew, overdueRatio, avgScore, payload }.
   */
  static orderStudyEntries_(entries, limit) {
    const dueStruggling = [];
    const unseenNew = [];
    const dueLearned = [];
    const aheadReview = [];

    for (const entry of entries) {
      if (entry.isNew) {
        unseenNew.push(entry);
      } else if (entry.bucket === 'due') {
        dueStruggling.push(entry);
      } else if (entry.bucket === 'learned') {
        dueLearned.push(entry);
      } else {
        aheadReview.push(entry);
      }
    }

    const total = dueStruggling.length + unseenNew.length + dueLearned.length + aheadReview.length;
    if (total === 0) return [];

    const byUrgency = (a, b) =>
      b.overdueRatio !== a.overdueRatio
        ? b.overdueRatio - a.overdueRatio
        : a.orderId - b.orderId;

    dueStruggling.sort(byUrgency);
    dueLearned.sort(byUrgency);
    aheadReview.sort((a, b) => {
      if (a.avgScore !== b.avgScore) return a.avgScore - b.avgScore;
      if (b.overdueRatio !== a.overdueRatio) return b.overdueRatio - a.overdueRatio;
      return a.orderId - b.orderId;
    });
    shuffle(unseenNew);

    const pools = [
      { items: dueStruggling, weight: 0.45, deficit: 0 },
      { items: unseenNew,     weight: 0.25, deficit: 0 },
      { items: dueLearned,    weight: 0.15, deficit: 0 },
      { items: aheadReview,   weight: 0.15, deficit: 0 }
    ];
    const tieOrder = [0, 2, 3, 1];
    const output = [];

    for (let step = 0; step < Math.min(total, limit); step++) {
      let activeWeight = 0;
      for (const pool of pools) {
        if (pool.items.length > 0) activeWeight += pool.weight;
      }

      let bestIdx = -1;
      let bestDeficit = -Infinity;
      for (const idx of tieOrder) {
        const pool = pools[idx];
        if (pool.items.length === 0) continue;
        pool.deficit += pool.weight;
        if (pool.deficit > bestDeficit + 1e-9) {
          bestDeficit = pool.deficit;
          bestIdx = idx;
        }
      }

      if (bestIdx === -1) break;
      const chosen = pools[bestIdx];
      chosen.deficit -= activeWeight;
      output.push(chosen.items.shift());
    }

    return output;
  }

}

FsrsScheduler.DAY_MS = 24 * 60 * 60 * 1000;
FsrsScheduler.MAX_STABILITY = 365;
// First-review stability (days) and difficulty, indexed by grade 1..4.
FsrsScheduler.INIT_S = [0, 0.4, 1.2, 3.2, 7.5];
FsrsScheduler.INIT_D = [0, 7.2, 5.8, 4.5, 3.0];
