import { stores, read, write, type Stores } from './db.ts';
import { categories, isCategory } from './config.ts';
import { FsrsScheduler } from './scheduler.ts';
import { isValidDailyChallenge } from './achievements.ts';

import type { Archive, DailyChallenge, SavedText, Word, WordChoice } from './models.ts';

export interface Backup {
  format: 'norsk-flashkort';
  version: 1;
  words: Word[];
  settings: Record<string, unknown>;
  archives: Archive[];
  texts: SavedText[];
  choices: WordChoice[];
  dailyChallenges?: DailyChallenge[];
}

export async function readBackup(db: Stores<typeof stores[number], 'readonly' | 'readwrite'>): Promise<Backup> {
  return {
    format: 'norsk-flashkort', version: 1,
    words: await db.words.getAll(),
    settings: await db.settings.get('app') ?? {},
    archives: await db.archives.getAll(),
    texts: await db.texts.getAll(),
    choices: await db.choices.getAll(),
    dailyChallenges: await db.dailyChallenges.getAll()
  };
}

export function exportData() {
  return read(stores, readBackup);
}

const recordStores = { word: 'words', archive: 'archives', text: 'texts', choice: 'choices', dailyChallenge: 'dailyChallenges' } as const;
type RecordStore = (typeof recordStores)[keyof typeof recordStores];
const requiredRecordStores = Object.values(recordStores).filter(name => name !== 'dailyChallenges');

export async function encodeBackup(data: Backup) {
  if (!globalThis.CompressionStream) throw new Error('This browser does not support compressed backups.');
  const records = Object.entries(recordStores).filter(([, name]) => name !== 'dailyChallenges' || data.dailyChallenges !== undefined);
  const counts = Object.fromEntries(records.map(([, name]) => [name, data[name]?.length]));
  const lines = [JSON.stringify({ type: 'metadata', format: 'norsk-flashkort-jsonl', version: 1, counts }),
    JSON.stringify({ type: 'settings', data: data.settings })];
  for (const [type, store] of records) {
    for (const item of data[store] ?? []) lines.push(JSON.stringify({ type, data: item }));
  }
  const compressed = new Blob([lines.join('\n') + '\n']).stream().pipeThrough(new CompressionStream('gzip'));
  return new Blob([await new Response(compressed).arrayBuffer()], { type: 'application/gzip' });
}

export async function decodeBackup(blob: Blob) {
  if (!globalThis.DecompressionStream) throw new Error('This browser does not support compressed backups.');
  const data: Partial<Record<RecordStore, unknown[]>> & { format: string; version: number; settings: unknown } = { format: 'norsk-flashkort', version: 1, words: [], archives: [], texts: [], choices: [], settings: null };
  const stream = blob.stream().pipeThrough(new DecompressionStream('gzip')).pipeThrough(new TextDecoderStream('utf-8', { fatal: true }));
  let buffer = '', lineNumber = 0;
  let counts: Record<string, unknown> | undefined;
  const readLine = (line: string) => {
    lineNumber++;
    if (!line.trim()) throw new Error(`Invalid empty backup record on line ${lineNumber}.`);
    let record: { type: string; format?: string; version?: number; counts?: Record<string, unknown>; data?: unknown };
    try { record = JSON.parse(line); } catch { throw new Error(`Invalid backup record on line ${lineNumber}.`); }
    if (!record || typeof record !== 'object' || Array.isArray(record)) throw new Error('Invalid backup record.');
    if (lineNumber === 1) {
      if (record.type !== 'metadata' || record.format !== 'norsk-flashkort-jsonl' || record.version !== 1 || !record.counts || typeof record.counts !== 'object') throw new Error('Unsupported backup format.');
      counts = record.counts;
      if (Object.hasOwn(counts, 'dailyChallenges')) data.dailyChallenges = [];
    } else if (record.type === 'settings' && data.settings === null) {
      data.settings = record.data;
    } else {
      const store = Object.hasOwn(recordStores, record.type) ? recordStores[record.type as keyof typeof recordStores] : undefined;
      const items = store ? data[store] : undefined;
      if (!items) throw new Error(`Invalid backup record on line ${lineNumber}.`);
      items.push(record.data);
    }
  };
  const reader = stream.getReader();
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += value;
    let newline;
    while ((newline = buffer.indexOf('\n')) >= 0) {
      readLine(buffer.slice(0, newline).replace(/\r$/, ''));
      buffer = buffer.slice(newline + 1);
    }
  }
  if (buffer) readLine(buffer.replace(/\r$/, ''));
  if (!counts || data.settings === null || Object.values(recordStores).some(name =>
    Array.isArray(data[name]) && (!Number.isSafeInteger(counts?.[name]) || counts?.[name] !== data[name]?.length))) throw new Error('Incomplete backup file.');
  validateBackup(data);
  return data;
}

export function validateBackup(value: unknown): asserts value is Backup {
  const data = value as Backup;
  if (data?.format !== 'norsk-flashkort' || data.version !== 1 ||
      !requiredRecordStores.every(name => Array.isArray(data[name])) ||
      !data.settings || typeof data.settings !== 'object' || Array.isArray(data.settings)) throw new Error('Invalid backup file.');
  const unique = <T>(items: T[], key: (item: T) => string) => {
    const keys = items.map(key);
    return keys.every(value => typeof value === 'string' && value.length > 0) && new Set(keys).size === keys.length;
  };
  for (const word of data.words) {
    if (!word || !isCategory(word.sheet) || !Number.isSafeInteger(word.row) || word.row < 2 ||
        !Array.isArray(word.values) || typeof word.values[0] !== 'string' || typeof word.values[1] !== 'string' ||
        !word.state || !Number.isFinite(word.state.reps)) throw new Error('Invalid word in backup.');
  }
  if (!unique(data.words, word => `${word.sheet}:${word.row}`) ||
      !data.archives.every(item => item && typeof item.sheetName === 'string' && Array.isArray(item.entries) && item.entries.every(entry => entry && entry.state)) ||
      !unique(data.archives, item => item.sheetName) ||
      !data.texts.every(item => item && typeof item.id === 'string') || !unique(data.texts, item => item.id) ||
      !data.choices.every(item => item && typeof item.choiceKey === 'string' && typeof item.cardKey === 'string') || !unique(data.choices, item => item.choiceKey)) throw new Error('Invalid or duplicate backup records.');
  if (data.dailyChallenges !== undefined && (!Array.isArray(data.dailyChallenges) ||
      !data.dailyChallenges.every(isValidDailyChallenge) || !unique(data.dailyChallenges, item => item.day))) {
    throw new Error('Invalid or duplicate daily challenges in backup.');
  }
}

export function workbookData(sheets: readonly { sheet: string; data: unknown[][] }[]): Backup {
  const map = new Map(sheets.map(({ sheet, data }) => [String(sheet).trim().toLowerCase(), data]));
  const header = (value: unknown) => String(value ?? '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');
  const valid = (rows: unknown[][] | undefined, expected: string[][], rowValid: (row: unknown[]) => boolean = () => true): rows is unknown[][] => Array.isArray(rows) &&
    Array.isArray(rows[0]) && expected.every((names, i) => names.includes(header(rows[0][i]))) &&
    rows.slice(1).every(row => Array.isArray(row) && (!row.some(value => value != null && value !== '') || rowValid(row)));
  const required = (value: unknown) => value != null && String(value).trim() !== '';
  const unique = (rows: unknown[][], index: number) => {
    const keys = rows.slice(1).filter(row => required(row[index])).map(row => String(row[index]));
    return new Set(keys).size === keys.length;
  };
  const words: Word[] = [];
  let accepted = 0;
  const secondHeaders = {
    noun: ['indefinitesingular'], verb: ['infinitive'],
    adjective: ['basemf', 'basemasculinefeminine'], misc: ['norwegian']
  };
  for (const sheet of categories) {
    const rows = map.get(sheet);
    if (!valid(rows, [['english'], secondHeaders[sheet]], row => required(row[0]) && required(row[1]))) continue;
    accepted++;
    const labels = rows[0].map(x => String(x ?? ''));
    const rateIndex = labels.findIndex((label, i) => i >= 2 && /rate|speed/i.test(label));
    rows.slice(1).forEach((row, i) => {
      if (!required(row[0]) && !required(row[1])) return;
      const values = row.map(value => String(value ?? ''));
      const rate = rateIndex >= 0 ? Number(values[rateIndex]) || null : null;
      if (rateIndex >= 0) values.splice(rateIndex, 1);
      words.push({ sheet, row: i + 2, values, labels: labels.filter((_, index) => index !== rateIndex), rate, state: FsrsScheduler.emptyState() });
    });
  }
  let settings: Backup['settings'] = {};
  let texts: SavedText[] = [];
  let choices: WordChoice[] = [];
  const settingRows = map.get('settings');
  if (valid(settingRows, [['key'], ['value']], row => required(row[0]))) {
    accepted++;
    settings = Object.fromEntries(settingRows.slice(1).filter(row => required(row[0])).map(row => [String(row[0]), row[1]]));
  }
  const textRows = map.get('read_texts');
  if (valid(textRows, [['id'], ['title'], ['text']], row => required(row[0]) && required(row[2])) && unique(textRows, 0)) {
    accepted++;
    texts = textRows.slice(1).filter(row => required(row[0])).map(row => ({
      id: String(row[0]), title: String(row[1] ?? ''), text: String(row[2]),
      createdAtMs: Number(row[3]) || 0, lastVisitedAtMs: Number(row[4]) || Number(row[3]) || 0,
      matchedWords: Number(row[5]) || 0, uniqueWords: Number(row[6]) || 0
    }));
  }
  const choiceRows = map.get('read_word_choices');
  if (valid(choiceRows, [['choicekey'], ['cardkey']], row => required(row[0]) && required(row[1])) && unique(choiceRows, 0)) {
    accepted++;
    choices = choiceRows.slice(1).filter(row => required(row[0])).map(row => ({
      choiceKey: String(row[0]), cardKey: String(row[1]), updatedAtMs: Number(row[2]) || 0
    }));
  }
  if (!accepted) throw new Error('Workbook has no compatible sheets.');
  return { format: 'norsk-flashkort', version: 1, words, settings, archives: [], texts, choices };
}

export async function replaceBackup(db: Stores, data: unknown) {
  validateBackup(data);
  await Promise.all(stores.map(name => db[name].clear()));
  await db.settings.put(data.settings, 'app');
  for (const word of data.words) {
    if (word.state.version !== 2) word.state = FsrsScheduler.emptyState();
    await db.words.add(word);
  }
  for (const archive of data.archives) {
    if (archive.entries.every(entry => entry.state?.version === 2)) await db.archives.add(archive);
  }
  for (const text of data.texts) await db.texts.add(text);
  for (const choice of data.choices) await db.choices.add(choice);
  for (const challenge of data.dailyChallenges ?? []) await db.dailyChallenges.add(challenge);
}

export function restoreData(data: unknown) {
  return write(stores, db => replaceBackup(db, data));
}
