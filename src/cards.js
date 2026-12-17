import { categories, fields } from './config.js';
import { FsrsScheduler } from './scheduler.js';
import { read, write } from './db.js';
import { localDay, recordDailyActivity } from './achievements.js';
import { imperativeColumn, matchesCalculatedImperative } from './imperative.js';

export const wordKey = word => [word.sheet, word.row];
export const wordId = word => wordKey(word).join(':');

export function asCard(word, now = Date.now()) {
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

const categoryRange = sheet => IDBKeyRange.bound([sheet, 2], [sheet, Number.MAX_SAFE_INTEGER]);

export function listWords(category) {
  return read(['words'], async ({ words }) => {
    const selected = categories.includes(category) ? [category] : categories;
    const groups = await Promise.all(selected.map(sheet => words.getAll(categoryRange(sheet))));
    return groups.flat();
  });
}

export async function addWord(sheet, input, { imperative } = {}) {
  if (!categories.includes(sheet)) throw new Error('Unknown category.');
  const values = fields[sheet].map((_, i) => String(input?.[i] ?? '').trim());
  if (!values[0] || !values[1]) throw new Error('Enter both English and Norwegian.');
  const imperativeOverride = sheet === 'verb' ? String(imperative ?? '').trim() : '';
  const day = localDay();
  return write(['words', 'settings', 'dailyChallenges'], async db => {
    const { words } = db;
    const last = await words.openKeyCursor(categoryRange(sheet), 'prev');
    const row = last ? last.key[1] + 1 : 2;
    const word = { sheet, row, values, rate: null, state: FsrsScheduler.emptyState() };
    if (imperativeOverride && !matchesCalculatedImperative(imperativeOverride, values[1])) {
      word.imperative = imperativeOverride;
    }
    await words.add(word);
    await recordDailyActivity(db, day, { added: 1 });
    return { sheet, row };
  });
}

export async function getWord(words, key) {
  const word = await words.get(key);
  if (!word) throw new Error('This card no longer exists. Reload to update your deck.');
  return word;
}

export function saveRate(sheet, row, rate) {
  return write(['words'], async ({ words }) => {
    const word = await getWord(words, [sheet, row]);
    word.rate = Number(rate) > 0 && Number.isFinite(Number(rate)) ? Number(rate) : null;
    await words.put(word);
    return true;
  });
}
