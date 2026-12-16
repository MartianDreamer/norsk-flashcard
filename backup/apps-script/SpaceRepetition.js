// import { VOCAB_SHEETS, shuffleArray_ } from './Config.js';
// import { Storage } from './SheetStorage.js';

/* ------------------------------------------------------------------
 * FSRS-lite scheduling & study queue ordering
 *
 * Each word keeps a small FSRS state:
 *   reps, difficulty (1..10), stability (days), lastDttmMs, lastScore.
 * `FsrsScheduler.applyReview` is the only place the state changes, so a
 * normal rating (O(1) update) and a full rebuild give identical results.
 * ------------------------------------------------------------------ */

class FsrsScheduler {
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

  /** Reads the state columns (G:K) of one suggestion row. */
  static readState(vals) {
    const reps = Number(vals[6]) || 0;
    if (reps === 0) return FsrsScheduler.emptyState();
    return {
      reps,
      avgScore: Number(vals[4]) || 0,
      difficulty: Number(vals[7]) || 5.0,
      stability: Number(vals[8]) || 1.0,
      lastDttmMs: Number(vals[9]) || 0,
      lastScore: Number(vals[10]) || 0
    };
  }

  /**
   * Metrics for one suggestion row.
   * cde = values for columns C:E (bucket, overdueRatio, avgScore)
   * gk  = values for columns G:K (reps, difficulty, stability, lastDttmMs, lastScore)
   */
  static metrics(state, nowMs) {
    if (!state || state.reps === 0) {
      return { cde: ['new', 'new', 0], gk: [0, '', '', '', ''] };
    }
    const overdue = FsrsScheduler.overdueRatio(state, nowMs);
    const bucket = overdue < 1.0
      ? 'ahead'
      : (state.avgScore >= 3.0 && state.lastScore >= 3 ? 'learned' : 'due');

    return {
      cde: [bucket, Math.round(overdue * 100) / 100, state.avgScore],
      gk: [state.reps, state.difficulty, state.stability, state.lastDttmMs, state.lastScore]
    };
  }

  /** Full 11-column suggestion row (A:K), with `rate` left blank. */
  static formatSuggestionRow(sheetName, rowNum, state, nowMs = Date.now()) {
    const { cde, gk } = FsrsScheduler.metrics(state, nowMs);
    return [sheetName, Number(rowNum), ...cde, '', ...gk];
  }

  /**
   * Shared weighted-deficit queue interleaver.
   * Each entry: { orderId, bucket, isNew, overdueRatio, avgScore, payload }.
   */
  static orderStudyEntries_(entries) {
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
    shuffleArray_(unseenNew);

    const pools = [
      { items: dueStruggling, weight: 0.45, deficit: 0 },
      { items: unseenNew,     weight: 0.25, deficit: 0 },
      { items: dueLearned,    weight: 0.15, deficit: 0 },
      { items: aheadReview,   weight: 0.15, deficit: 0 }
    ];
    const tieOrder = [0, 2, 3, 1];
    const output = [];

    for (let step = 0; step < total; step++) {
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

  /**
   * Orders normalized progress records into study order.
   */
  static sortProgressRecords(records) {
    if (!Array.isArray(records) || records.length === 0) return [];
    const entries = records.map((rec, idx) => {
      const isNew = rec.bucket === 'new' || rec.overdueRatio === 'new';
      const overdueRatio = isNew ? 0 : (Number.isFinite(Number(rec.overdueRatio)) ? Number(rec.overdueRatio) : 0);
      const avgScore = Number.isFinite(Number(rec.avgScore)) ? Number(rec.avgScore) : 0;
      return {
        orderId: rec.storageHint || (idx + 2),
        bucket: rec.bucket,
        isNew,
        overdueRatio,
        avgScore,
        payload: rec
      };
    });
    return FsrsScheduler.orderStudyEntries_(entries).map((e) => e.payload);
  }

  /**
   * Orders the study queue from a raw 2D `suggestion` range: returns 1-based
   * `suggestion` row numbers in study order (used by the SORT_SUGGESTION_ROWS custom function).
   */
  static sortSuggestionRows(suggestionRange) {
    if (!Array.isArray(suggestionRange) || suggestionRange.length === 0) {
      return [['']];
    }

    const first = suggestionRange[0] ?? [];
    const hasHeader =
      String(first[0] ?? '').trim().toLowerCase() === 'sheet' &&
      String(first[1] ?? '').trim().toLowerCase() === 'row';

    const startIdx = hasHeader ? 1 : 0;
    const rowOffset = hasHeader ? 1 : 2;
    const entries = [];

    for (let i = startIdx; i < suggestionRange.length; i++) {
      const r = suggestionRange[i];
      if (!r) continue;

      const sheetName = String(r[0] ?? '').trim();
      const vocabRow = Number(r[1]);
      if (!sheetName || !Number.isFinite(vocabRow) || vocabRow < 2) continue;

      const bucket = String(r[2] ?? '').trim().toLowerCase();
      const isNew = bucket === 'new' || String(r[3] ?? '').trim().toLowerCase() === 'new';
      const rawRatio = parseFloat(r[3]);
      const overdueRatio = Number.isFinite(rawRatio) ? rawRatio : 0;
      const rawAvg = parseFloat(r[4]);
      const avgScore = Number.isFinite(rawAvg) ? rawAvg : 0;
      const suggestionRow = i + rowOffset;

      entries.push({
        orderId: suggestionRow,
        bucket,
        isNew,
        overdueRatio,
        avgScore,
        payload: suggestionRow
      });
    }

    const ordered = FsrsScheduler.orderStudyEntries_(entries);
    return ordered.length > 0 ? ordered.map((e) => [e.payload]) : [['']];
  }

  /**
   * Recomputes all stored progress metrics from each row's FSRS state,
   * preserving `rate`, then invalidates the deck cache.
   */
  static recomputeAll() {
    const nowMs = Date.now();
    FsrsScheduler.syncMissingWords(nowMs);

    Storage.progress.rewriteAllMetrics((rec, rawRow) => {
      const st = rec ? rec.state : FsrsScheduler.readState(rawRow);
      return FsrsScheduler.metrics(st, nowMs);
    });

    Storage.invalidateDeckCache();
  }

  /**
   * Resets all progress rows to 'new' (empty FSRS state), preserving `rate`.
   */
  static resetAllProgress() {
    const nowMs = Date.now();
    const emptyMetrics = FsrsScheduler.metrics(null, nowMs);
    Storage.progress.rewriteAllMetrics(() => ({
      cde: [...emptyMetrics.cde],
      gk: [...emptyMetrics.gk]
    }));
    Storage.invalidateDeckCache();
  }

  static appendWordIfMissing(sheetName, rowNum) {
    Storage.progress.ensureEntry(
      sheetName,
      rowNum,
      FsrsScheduler.formatSuggestionRow(sheetName, rowNum, null)
    );
  }

  /**
   * Adds a progress entry for every vocabulary item that doesn't have one yet.
   */
  static syncMissingWords(nowMs) {
    const now = nowMs ?? Date.now();
    const vocabKeys = Storage.vocab.listAllKeys(VOCAB_SHEETS);
    const added = Storage.progress.syncMissingEntries(
      vocabKeys,
      (sheetName, rowNum) => FsrsScheduler.formatSuggestionRow(sheetName, rowNum, null, now)
    );
    if (added > 0) {
      Storage.invalidateDeckCache();
    }
  }
}

FsrsScheduler.DAY_MS = 24 * 60 * 60 * 1000;
FsrsScheduler.MAX_STABILITY = 365;
// First-review stability (days) and difficulty, indexed by grade 1..4.
FsrsScheduler.INIT_S = [0, 0.4, 1.2, 3.2, 7.5];
FsrsScheduler.INIT_D = [0, 7.2, 5.8, 4.5, 3.0];

/**
 * Custom sheet function / queue sorter entry point.
 * @param {Array<Array<*>>} suggestionRange Values from `suggestion` (header row optional).
 * @return {Array<Array<number>>} Sorted 1-based row numbers in `suggestion`.
 */
function SORT_SUGGESTION_ROWS(suggestionRange) {
  return FsrsScheduler.sortSuggestionRows(suggestionRange);
}

function refreshSuggestionAndNextSection() {
  FsrsScheduler.recomputeAll();
  SpreadsheetApp.getActiveSpreadsheet().toast('Suggestion updated.', 'Flashcards Ready', 3);
}

function onEdit(e) {
  if (!e?.range) return;

  const sheet = e.range.getSheet();
  const sheetName = sheet.getName();
  if (!VOCAB_SHEETS.includes(sheetName)) return;

  const startRow = Math.max(2, e.range.getRow());
  const endRow = e.range.getRow() + e.range.getNumRows() - 1;
  if (endRow < 2) return;

  for (let row = startRow; row <= endRow; row++) {
    FsrsScheduler.appendWordIfMissing(sheetName, row);
  }
  Storage.invalidateDeckCache();
}

function syncMissingWordsToSuggestion(nowMs) {
  FsrsScheduler.syncMissingWords(nowMs);
}
