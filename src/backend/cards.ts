import type { Card, Category, Word, WordKey } from './models.ts';
import { categories, fields, isCategory } from './config.ts';
import { FsrsScheduler } from './scheduler.ts';
import { read, write, type Store } from './db.ts';
import { localDay, recordDailyActivity } from './achievements.ts';
import { imperativeColumn, matchesCalculatedImperative } from './imperative.ts';

export const wordKey = (word: WordKey): [Category, number] => [word.sheet, word.row];
export const wordId = (word: WordKey) => wordKey(word).join(':');

export function asCard(word: Word, now = Date.now()): Card {
  const { sheet, row, values, state, rate } = word;
  const labels = word.labels ?? fields[sheet];
  const details = [];
  const hiddenColumn = imperativeColumn(word);
  for (let i = 2; i < values.length; i++) {
    if (i !== hiddenColumn && values[i]) details.push({ label: labels[i] || `Field ${i + 1}`, value: values[i] });
  }
  return {
    sheet, row, english: values[0], norsk: values[1], details,
    avgScore: state.avgScore, lastScore: state.lastScore,
    daysSinceVisit: state.lastDttmMs
      ? Math.max(0, Math.floor((now - state.lastDttmMs) / FsrsScheduler.DAY_MS)) : 99999,
    isOverdue: FsrsScheduler.metrics(state, now).overdueRatio >= 1.2,
    customRate: rate
  };
}

const categoryRange = (sheet: Category) => IDBKeyRange.bound([sheet, 2], [sheet, Number.MAX_SAFE_INTEGER]);

export function listWords(category?: string) {
  return read(['words'], async ({ words }) => {
    const selected = isCategory(category) ? [category] : categories;
    const groups = await Promise.all(selected.map(sheet => words.getAll(categoryRange(sheet))));
    return groups.flat();
  });
}

export async function addWord(sheet: string, input: readonly unknown[], { imperative }: { imperative?: unknown } = {}) {
  if (!isCategory(sheet)) throw new Error('Unknown category.');
  const values = fields[sheet].map((_, i) => String(input?.[i] ?? '').trim());
  if (!values[0] || !values[1]) throw new Error('Enter both English and Norwegian.');
  const imperativeOverride = sheet === 'verb' ? String(imperative ?? '').trim() : '';
  const day = localDay();
  return write(['words', 'settings', 'dailyChallenges'], async db => {
    const { words } = db;
    const last = await words.openKeyCursor(categoryRange(sheet), 'prev');
    const row = last ? last.key[1] + 1 : 2;
    const word: Word = { sheet, row, values, rate: null, state: FsrsScheduler.emptyState() };
    if (imperativeOverride && !matchesCalculatedImperative(imperativeOverride, values[1])) {
      word.imperative = imperativeOverride;
    }
    await words.add(word);
    await recordDailyActivity(db, day, { added: 1 });
    return { sheet, row };
  });
}

export async function getWord(words: Store<'words'> | Store<'words', 'readonly'>, key: [Category, number]) {
  const word = await words.get(key);
  if (!word) throw new Error('This card no longer exists. Reload to update your deck.');
  return word;
}

export function readWord(sheet: Category, row: number) {
  return read(['words'], ({ words }) => getWord(words, [sheet, row]));
}

export function deleteWord(sheet: Category, row: number) {
  return write(['words'], async ({ words }) => {
    await getWord(words, [sheet, row]);
    await words.delete([sheet, row]);
  });
}

export function updateWord(sheet: Category, row: number, input: readonly string[], imperative?: string) {
  if (!isCategory(sheet)) throw new Error('Unknown category.');
  if (!input[0]?.trim() || !input[1]?.trim()) throw new Error('Enter both English and Norwegian.');
  return write(['words'], async ({ words }) => {
    const word = await getWord(words, [sheet, row]);
    const values = [...word.values];
    for (let i = 0; i < input.length; i++) values[i] = String(input[i] ?? '');
    word.values = values;
    if (sheet === 'verb' && imperative !== undefined) {
      const value = imperative.trim();
      if (value) word.imperative = value;
      else delete word.imperative;
    }
    await words.put(word);
    return asCard(word);
  });
}

export function saveRate(sheet: Category, row: number, rate: number | null) {
  return write(['words'], async ({ words }) => {
    const word = await getWord(words, [sheet, row]);
    word.rate = Number(rate) > 0 && Number.isFinite(Number(rate)) ? Number(rate) : null;
    await words.put(word);
    return true;
  });
}
