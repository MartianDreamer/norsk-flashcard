import { stores, read, write } from './db.js';
import { categories } from './config.js';
import { FsrsScheduler } from './scheduler.js';
import { isValidDailyChallenge } from './achievements.js';

export async function readBackup(db) {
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

const recordStores = { word: 'words', archive: 'archives', text: 'texts', choice: 'choices', dailyChallenge: 'dailyChallenges' };
const requiredRecordStores = Object.values(recordStores).filter(name => name !== 'dailyChallenges');

export async function encodeBackup(data) {
  if (!globalThis.CompressionStream) throw new Error('This browser does not support compressed backups.');
  const records = Object.entries(recordStores).filter(([, name]) => name !== 'dailyChallenges' || data.dailyChallenges !== undefined);
  const counts = Object.fromEntries(records.map(([, name]) => [name, data[name].length]));
  const lines = [JSON.stringify({ type: 'metadata', format: 'norsk-flashkort-jsonl', version: 1, counts }),
    JSON.stringify({ type: 'settings', data: data.settings })];
  for (const [type, store] of records) {
    for (const item of data[store]) lines.push(JSON.stringify({ type, data: item }));
  }
  const compressed = new Blob([lines.join('\n') + '\n']).stream().pipeThrough(new CompressionStream('gzip'));
  return new Blob([await new Response(compressed).arrayBuffer()], { type: 'application/gzip' });
}

export async function decodeBackup(blob) {
  if (!globalThis.DecompressionStream) throw new Error('This browser does not support compressed backups.');
  const data = { format: 'norsk-flashkort', version: 1, words: [], archives: [], texts: [], choices: [], settings: null };
  const stream = blob.stream().pipeThrough(new DecompressionStream('gzip')).pipeThrough(new TextDecoderStream('utf-8', { fatal: true }));
  let buffer = '', metadata = null, lineNumber = 0;
  const readLine = line => {
    lineNumber++;
    if (!line.trim()) throw new Error(`Invalid empty backup record on line ${lineNumber}.`);
    let record;
    try { record = JSON.parse(line); } catch { throw new Error(`Invalid backup record on line ${lineNumber}.`); }
    if (!record || typeof record !== 'object' || Array.isArray(record)) throw new Error('Invalid backup record.');
    if (lineNumber === 1) {
      if (record.type !== 'metadata' || record.format !== 'norsk-flashkort-jsonl' || record.version !== 1 || !record.counts || typeof record.counts !== 'object') throw new Error('Unsupported backup format.');
      metadata = record;
      if (Object.hasOwn(metadata.counts, 'dailyChallenges')) data.dailyChallenges = [];
    } else if (record.type === 'settings' && data.settings === null) {
      data.settings = record.data;
    } else if (Object.hasOwn(recordStores, record.type) && Array.isArray(data[recordStores[record.type]])) {
      data[recordStores[record.type]].push(record.data);
    } else {
      throw new Error(`Invalid backup record on line ${lineNumber}.`);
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
  if (!metadata || data.settings === null || Object.values(recordStores).some(name =>
    Array.isArray(data[name]) && (!Number.isSafeInteger(metadata.counts[name]) || metadata.counts[name] !== data[name].length))) throw new Error('Incomplete backup file.');
  validateBackup(data);
  return data;
}

function validateBackup(data) {
  if (data?.format !== 'norsk-flashkort' || data.version !== 1 ||
      !requiredRecordStores.every(name => Array.isArray(data[name])) ||
      !data.settings || typeof data.settings !== 'object' || Array.isArray(data.settings)) throw new Error('Invalid backup file.');
  const unique = (items, key) => {
    const keys = items.map(key);
    return keys.every(value => typeof value === 'string' && value.length > 0) && new Set(keys).size === keys.length;
  };
  for (const word of data.words) {
    if (!word || !categories.includes(word.sheet) || !Number.isSafeInteger(word.row) || word.row < 2 ||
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

export function workbookData(sheets) {
  const map = new Map(sheets.map(({ sheet, data }) => [String(sheet).trim().toLowerCase(), data]));
  const header = value => String(value ?? '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');
  const valid = (rows, expected, rowValid = () => true) => Array.isArray(rows) &&
    Array.isArray(rows[0]) && expected.every((names, i) => names.includes(header(rows[0][i]))) &&
    rows.slice(1).every(row => Array.isArray(row) && (!row.some(value => value != null && value !== '') || rowValid(row)));
  const required = value => value != null && String(value).trim() !== '';
  const unique = (rows, index) => {
    const keys = rows.slice(1).filter(row => required(row[index])).map(row => String(row[index]));
    return new Set(keys).size === keys.length;
  };
  const words = [];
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
  let settings = {}, texts = [], choices = [];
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

export async function replaceBackup(db, data) {
  validateBackup(data);
  await Promise.all(stores.map(name => db[name].clear()));
  await db.settings.put(data.settings, 'app');
  for (const name of stores.filter(name => name !== 'settings')) {
    for (const item of data[name] ?? []) {
      if (name === 'words' && item.state.version !== 2) item.state = FsrsScheduler.emptyState();
      if (name === 'archives' && item.entries.some(entry => entry.state?.version !== 2)) continue;
      await db[name].add(item);
    }
  }
}

export function restoreData(data) {
  return write(stores, db => replaceBackup(db, data));
}

export function initBackupControls() {
  const input = document.getElementById('data-file');
  const toast = document.getElementById('data-toast');
  let toastTimer;
  let toastFade;
  const hideToast = () => {
    toast.classList.add('hidden');
    toast.textContent = '';
  };
  const show = (message, error = false) => {
    clearTimeout(toastTimer);
    toastFade?.cancel();
    toastFade = null;
    toast.textContent = message;
    toast.className = 'toast ' + (error ? 'toast-err' : 'toast-ok');
    if (!error) {
      toastTimer = setTimeout(() => {
        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
          hideToast();
          return;
        }
        const speed = Number(getComputedStyle(toast).getPropertyValue('--anim-scale')) || 1.55;
        const fade = toast.animate({ opacity: [1, 0] }, {
          duration: 180 * speed,
          easing: 'ease-in-out',
          fill: 'forwards'
        });
        toastFade = fade;
        fade.onfinish = () => {
          if (toastFade !== fade) return;
          hideToast();
          fade.cancel();
          toastFade = null;
        };
      }, 4000);
    }
  };
  document.getElementById('export-data').addEventListener('click', async () => {
    try {
      const blob = await encodeBackup(await exportData());
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'norsk-flashkort-' + new Date().toISOString().slice(0, 10) + '.jsonl.gz';
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      show('Backup exported.');
    } catch (error) { show(error.message, true); }
  });
  document.getElementById('import-data').addEventListener('click', () => input.click());
  input.addEventListener('change', async () => {
    const file = input.files[0];
    if (!file) return;
    try {
      const name = file.name.toLowerCase();
      const data = name.endsWith('.xlsx')
        ? workbookData(await (await import('read-excel-file/universal-single-thread')).default(file))
        : name.endsWith('.jsonl.gz') ? await decodeBackup(file) : JSON.parse(await file.text());
      validateBackup(data);
      if (!window.confirm('Importing replaces all local words, progress, texts and settings. Export a backup first if needed. Continue?')) return;
      await restoreData(data);
      window.location.reload();
    } catch (error) { show(error.message || 'Import failed.', true); }
    finally { input.value = ''; }
  });
}
