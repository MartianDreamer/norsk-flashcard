import { stores, read, write } from './db.js';
import { categories, fields } from './config.js';
import { FsrsScheduler } from './scheduler.js';
import { archiveLabel } from './study.js';

export async function exportData() {
  return read(stores, async db => ({
    format: 'norsk-flashkort', version: 1,
    words: await db.words.getAll(),
    settings: await db.settings.get('app') ?? {},
    archives: await db.archives.getAll(),
    texts: await db.texts.getAll(),
    choices: await db.choices.getAll()
  }));
}

export function workbookData(sheets) {
  const map = new Map(sheets.map(({ sheet, data }) => [sheet.toLowerCase(), data]));
  if (!categories.some(name => map.has(name))) throw new Error('Workbook has no vocabulary sheets.');
  const words = [];
  for (const sheet of categories) {
    const rows = map.get(sheet) ?? [];
    const labels = (rows[0] ?? fields[sheet]).map(x => String(x ?? ''));
    const rateIndex = labels.findIndex((label, i) => i >= 2 && /rate|speed/i.test(label));
    rows.slice(1).forEach((row, i) => {
      if (!row?.[0] && !row?.[1]) return;
      const values = row.map(value => String(value ?? ''));
      let rate = null;
      if (rateIndex >= 0) {
        rate = Number(values[rateIndex]) || null;
        values.splice(rateIndex, 1);
      }
      const cleanLabels = labels.filter((_, index) => index !== rateIndex);
      words.push({ sheet, row: i + 2, values, labels: cleanLabels, rate, state: FsrsScheduler.emptyState() });
    });
  }
  const byKey = new Map(words.map(word => [word.sheet + ':' + word.row, word]));
  const parseState = row => ({
    reps: Number(row[6]) || 0, avgScore: Number(row[4]) || 0,
    difficulty: Number(row[7]) || 0, stability: Number(row[8]) || 0,
    lastDttmMs: Number(row[9]) || 0, lastScore: Number(row[10]) || 0
  });
  for (const row of (map.get('suggestion') ?? []).slice(1)) {
    const word = byKey.get(String(row[0]).trim() + ':' + Number(row[1]));
    if (word) {
      word.state = parseState(row);
      word.rate = Number(row[5]) || word.rate;
    }
  }
  const archives = [];
  for (const [name, rows] of map) {
    if (!name.startsWith('archive_')) continue;
    const entries = [];
    if (String(rows[0]?.[6]).toLowerCase() === 'reps') {
      for (const row of rows.slice(1)) {
        if (byKey.has(String(row[0]).trim() + ':' + Number(row[1]))) entries.push({ sheet: String(row[0]).trim(), row: Number(row[1]), state: parseState(row) });
      }
    } else {
      const grouped = new Map();
      for (const row of rows.slice(1)) {
        const key = String(row[0]).trim() + ':' + Number(row[1]);
        if (!byKey.has(key)) continue;
        if (!grouped.has(key)) grouped.set(key, []);
        grouped.get(key).push(row);
      }
      for (const [key, records] of grouped) {
        const word = byKey.get(key);
        const state = records.sort((a, b) => new Date(a[2]).getTime() - new Date(b[2]).getTime())
          .reduce((state, row) => FsrsScheduler.applyReview(state, Number(row[3]), row[2] instanceof Date ? row[2].getTime() : Number(row[2])), FsrsScheduler.emptyState());
        entries.push({ sheet: word.sheet, row: word.row, state });
      }
    }
    archives.push({ sheetName: name, label: archiveLabel(name), entries });
  }
  const settings = Object.fromEntries((map.get('settings') ?? []).slice(1).filter(row => row[0]).map(row => [String(row[0]), row[1]]));
  const texts = (map.get('read_texts') ?? []).slice(1).filter(row => row[0]).map(row => ({
    id: String(row[0]), title: String(row[1] ?? ''), text: String(row[2] ?? ''),
    createdAtMs: Number(row[3]) || 0, lastVisitedAtMs: Number(row[4]) || Number(row[3]) || 0,
    matchedWords: Number(row[5]) || 0, uniqueWords: Number(row[6]) || 0
  }));
  const choices = (map.get('read_word_choices') ?? []).slice(1).filter(row => row[0] && row[1]).map(row => ({
    choiceKey: String(row[0]), cardKey: String(row[1]), updatedAtMs: Number(row[2]) || 0
  }));
  return { format: 'norsk-flashkort', version: 1, words, settings, archives, texts, choices };
}

export async function restoreData(data) {
  if (data?.format !== 'norsk-flashkort' || data.version !== 1 ||
      !stores.filter(name => name !== 'settings').every(name => Array.isArray(data[name])) ||
      !data.settings || typeof data.settings !== 'object') throw new Error('Invalid backup file.');
  for (const word of data.words) {
    if (!categories.includes(word.sheet) || !Number.isSafeInteger(word.row) || word.row < 2 ||
        !Array.isArray(word.values) || typeof word.values[0] !== 'string' || typeof word.values[1] !== 'string' ||
        !word.state || !Number.isFinite(word.state.reps)) throw new Error('Invalid word in backup.');
  }
  return write(stores, async db => {
    await Promise.all(stores.map(name => db[name].clear()));
    await db.settings.put(data.settings, 'app');
    for (const name of stores.filter(name => name !== 'settings')) {
      for (const item of data[name]) await db[name].add(item);
    }
  });
}

export function initBackupControls() {
  const input = document.getElementById('data-file');
  const toast = document.getElementById('data-toast');
  const show = (message, error = false) => {
    toast.textContent = message;
    toast.className = 'toast ' + (error ? 'toast-err' : 'toast-ok');
  };
  document.getElementById('export-data').addEventListener('click', async () => {
    try {
      const blob = new Blob([JSON.stringify(await exportData(), null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'norsk-flashkort-' + new Date().toISOString().slice(0, 10) + '.json';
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
      const data = file.name.toLowerCase().endsWith('.xlsx')
        ? workbookData(await (await import('read-excel-file/universal-single-thread')).default(file))
        : JSON.parse(await file.text());
      if (!window.confirm('Importing replaces all local words, progress, texts and settings. Export a backup first if needed. Continue?')) return;
      await restoreData(data);
      window.location.reload();
    } catch (error) { show(error.message || 'Import failed.', true); }
    finally { input.value = ''; }
  });
}
