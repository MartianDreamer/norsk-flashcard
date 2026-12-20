import type { Archive, Progress, Review, ReviewState, Word } from './models.ts';
import { read, write, type Stores } from './db.ts';
import { asCard, getWord, wordId, wordKey } from './cards.ts';
import { SettingsStore } from './settings.ts';
import { FsrsScheduler } from './scheduler.ts';
import { localDay, recordDailyActivity } from './achievements.ts';

const studyStores = ['settings', 'words', 'archives'] as const;

function queue(words: Word[], limit?: number | string) {
  const now = Date.now();
  const ordered = FsrsScheduler.order(words, Number(limit) || 10, now);
  return ordered.map(word => asCard(word, now));
}

export function getQueue(limit?: number | string) {
  return read(['words'], async ({ words }) => queue(await words.getAll(), limit));
}

export async function logBatch(batch: Review[], prefetchLimit?: number | string) {
  await FsrsScheduler.prepare();
  return write(['words', 'settings', 'dailyChallenges'], async db => {
    const { words } = db;
    const touched = new Map<string, Word>();
    const reviewedByDay = new Map<string, Set<string>>();
    const items = [...batch].sort((a, b) => a.dttmMs - b.dttmMs);
    for (const item of items) {
      const key = wordId(item);
      const word = touched.get(key) ?? await getWord(words, wordKey(item));
      const timestamp = Number(item.dttmMs) || Date.now();
      word.state = FsrsScheduler.applyReview(word.state, item.score, timestamp);
      touched.set(key, word);
      const day = localDay(timestamp);
      const reviewed = reviewedByDay.get(day) ?? new Set<string>();
      reviewed.add(key);
      reviewedByDay.set(day, reviewed);
    }
    await Promise.all([...touched.values()].map(word => words.put(word)));
    for (const [day, reviewed] of reviewedByDay) {
      await recordDailyActivity(db, day, { reviewed });
    }
    const nextCards = prefetchLimit ? queue(await words.getAll(), prefetchLimit) : null;
    return { ok: true, nextCards, reviewedCards: [...touched.values()].map(word => asCard(word)) };
  });
}

export const reviewCount = (entries: readonly { state: ReviewState }[]) => entries.reduce((sum, entry) => sum + entry.state.reps, 0);

function summary(words: Word[], archives: Archive[]): Progress {
  return {
    activeReviews: reviewCount(words),
    archives: archives.map(({ sheetName, label, entries }) => ({
      sheetName, label, reviewCount: reviewCount(entries)
    })).sort((a, b) => b.sheetName.localeCompare(a.sheetName))
  };
}

export function getProgressSummary() {
  return read(['words', 'archives'], async db =>
    summary(await db.words.getAll(), await db.archives.getAll()));
}

export function getInitialState() {
  return read(studyStores, async db => {
    const settings = SettingsStore.normalize(await db.settings.get('app'));
    const words = await db.words.getAll();
    const progressSummary = summary(words, await db.archives.getAll());
    return { settings, cards: queue(words, settings.cardLimit), progressSummary };
  });
}

export function archiveLabel(name: string) {
  const suffix = name.slice('archive_'.length);
  const m = suffix.match(/^(\d{4}-\d{2}-\d{2})_(\d{2})(\d{2})\d{2}(?:_(.*))?$/);
  if (!m) return suffix;
  return m[4] ? m[4].replaceAll('_', ' ') : `Backup · ${m[1]} ${m[2]}:${m[3]}`;
}

async function refreshed(db: Stores<'settings' | 'archives'>, words: Word[]) {
  const settings = SettingsStore.normalize(await db.settings.get('app'));
  return { cards: queue(words, settings.cardLimit), summary: summary(words, await db.archives.getAll()) };
}

export function archiveProgress(customLabel?: string) {
  return write(studyStores, async db => {
    const words = await db.words.getAll();
    const reviewed = words.filter(word => word.state.reps);
    if (!reviewed.length) throw new Error('No active progress to archive.');
    const entries = reviewed.map(({ sheet, row, state }) => ({ sheet, row, state }));
    const now = new Date();
    const local = new Date(now.getTime() - now.getTimezoneOffset() * 60000);
    const stamp = local.toISOString().slice(0, 19).replace('T', '_').replaceAll(':', '');
    const label = String(customLabel ?? '').trim().slice(0, 45);
    const base = 'archive_' + stamp + (label ? '_' + label.replace(/\s+/g, '_') : '');
    let archiveName = base;
    for (let n = 2; await db.archives.getKey(archiveName); n++) archiveName = base + '_' + n;
    await db.archives.add({ sheetName: archiveName, label: label || archiveLabel(base), entries });
    await Promise.all(reviewed.map(word => {
      word.state = FsrsScheduler.emptyState();
      return db.words.put(word);
    }));
    return { archiveName, archivedCount: reviewCount(entries), ...await refreshed(db, words) };
  });
}

export async function restoreProgressArchive(name: string, mode: 'replace' | 'merge') {
  if (!['replace', 'merge'].includes(mode)) throw new Error('Invalid restore mode.');
  return write(studyStores, async db => {
    const archive = await db.archives.get(name);
    if (!archive) throw new Error('Archive no longer exists.');
    const states = new Map(archive.entries.map(entry => [wordId(entry), entry.state]));
    const words = await db.words.getAll();
    await Promise.all(words.map(word => {
      const saved = states.get(wordId(word));
      const current = word.state;
      if (mode === 'merge' && (!saved || saved.reps < current.reps ||
          (saved.reps === current.reps && saved.lastDttmMs <= current.lastDttmMs))) return;
      word.state = saved ?? FsrsScheduler.emptyState();
      return db.words.put(word);
    }));
    return { restoredCount: reviewCount(archive.entries), ...await refreshed(db, words) };
  });
}

export function deleteProgressArchive(name: string) {
  return write(['words', 'archives'], async db => {
    await db.archives.delete(name);
    return { summary: summary(await db.words.getAll(), await db.archives.getAll()) };
  });
}
