// import {
//   VOCAB_SHEETS,
//   VOCAB_SHEET_HEADERS,
//   ARCHIVE_PREFIX,
//   DECK_CACHE_KEY,
//   VOCAB_SHEETS_INIT_KEY,
//   SUGGESTION_HEADERS,
//   READ_TEXTS_SHEET,
//   READ_TEXTS_HEADERS,
//   READ_WORD_CHOICES_SHEET,
//   READ_WORD_CHOICES_HEADERS
// } from './Config.js';
// import { FsrsScheduler } from './SpaceRepetition.js';

/**
 * Google Sheets Storage Adapter (`Storage`)
 *
 * Isolates all Google Apps Script persistence and runtime primitives
 * (`SpreadsheetApp`, `CacheService`, `LockService`, `PropertiesService`,
 * `Session`, `Utilities`) behind a domain-level repository interface.
 *
 * To migrate persistence away from Google Sheets (e.g. to IndexedDB),
 * implement this same `Storage` contract without modifying domain services.
 */
const Storage = (() => {
  const VOCAB_INDEX_CACHE_PREFIX = 'vocab_idx_v1_';
  const VOCAB_INDEX_CACHE_TTL = 300; // 5 minutes

  const getSpreadsheet_ = () => SpreadsheetApp.getActiveSpreadsheet();

  const getOrCreateVocabSheet_ = (ss, category) => {
    const name = String(category ?? '').trim().toLowerCase();
    if (!VOCAB_SHEETS.includes(name)) {
      throw new Error(`Unknown category "${category}".`);
    }
    let sheet = ss.getSheetByName(name);
    if (!sheet) {
      sheet = ss.insertSheet(name);
    }
    if (sheet.getLastRow() === 0) {
      const headers = VOCAB_SHEET_HEADERS[name] ?? ['English', 'Norwegian'];
      sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    }
    return sheet;
  };

  const getOrCreateSuggestionSheet_ = (ss) => {
    let sugSheet = ss.getSheetByName('suggestion');
    if (!sugSheet) {
      sugSheet = ss.insertSheet('suggestion');
    }
    // Also upgrades sheets created before the FSRS state columns existed.
    if (sugSheet.getLastColumn() < SUGGESTION_HEADERS.length) {
      sugSheet.getRange(1, 1, 1, SUGGESTION_HEADERS.length).setValues([SUGGESTION_HEADERS]);
    }
    return sugSheet;
  };

  const getOrCreateReadTextsSheet_ = (ss) => {
    let sheet = ss.getSheetByName(READ_TEXTS_SHEET);
    if (!sheet) {
      sheet = ss.insertSheet(READ_TEXTS_SHEET);
    }
    if (sheet.getLastRow() === 0 || sheet.getLastColumn() < READ_TEXTS_HEADERS.length) {
      sheet.getRange(1, 1, 1, READ_TEXTS_HEADERS.length).setValues([READ_TEXTS_HEADERS]);
    }
    return sheet;
  };

  const getOrCreateReadWordChoicesSheet_ = (ss) => {
    let sheet = ss.getSheetByName(READ_WORD_CHOICES_SHEET);
    if (!sheet) {
      sheet = ss.insertSheet(READ_WORD_CHOICES_SHEET);
    }
    if (sheet.getLastRow() === 0 || sheet.getLastColumn() < READ_WORD_CHOICES_HEADERS.length) {
      sheet.getRange(1, 1, 1, READ_WORD_CHOICES_HEADERS.length).setValues([READ_WORD_CHOICES_HEADERS]);
    }
    return sheet;
  };

  const findRateColIdx_ = (headers) =>
    headers.findIndex((h, idx) => {
      if (idx < 2) return false;
      const low = h.toLowerCase();
      return low.includes('rate') || low.includes('speed');
    });

  const parseProgressRow_ = (vals, sugRowNum) => {
    const sheetName = String(vals[0] ?? '').trim();
    const rowNum = Number(vals[1]);
    if (!sheetName || !Number.isFinite(rowNum) || rowNum < 2) return null;

    const rawBucket = String(vals[2] ?? '').trim().toLowerCase();
    const rawRatioStr = String(vals[3] ?? '').trim().toLowerCase();
    const parsedRatio = parseFloat(vals[3]);
    const isNew = rawBucket === 'new' || rawRatioStr === 'new';
    const rawAvg = Number(vals[4]);
    const avgScore = Number.isFinite(rawAvg) ? rawAvg : 0;

    return {
      sheet: sheetName,
      row: rowNum,
      key: `${sheetName}:${rowNum}`,
      storageHint: sugRowNum,
      bucket: rawBucket,
      overdueRatio: isNew ? 'new' : (Number.isFinite(parsedRatio) ? parsedRatio : 0),
      avgScore,
      rate: vals[5],
      state: FsrsScheduler.readState(vals)
    };
  };

  const buildSuggestionKeyMap_ = (sugSheet) => {
    const map = new Map();
    const last = sugSheet.getLastRow();
    if (last > 1) {
      const keys = sugSheet.getRange(2, 1, last - 1, 2).getValues();
      keys.forEach(([s, r], i) => {
        map.set(`${String(s).trim()}:${Number(r)}`, i + 2);
      });
    }
    return map;
  };

  const isSuggestionArchive_ = (sheet) => {
    if (!sheet || sheet.getLastRow() < 1 || sheet.getLastColumn() < SUGGESTION_HEADERS.length) {
      return false;
    }
    const headers = sheet.getRange(1, 1, 1, SUGGESTION_HEADERS.length).getValues()[0];
    return String(headers[0]).trim() === 'sheet' && String(headers[6]).trim() === 'reps';
  };

  const countReviewsInSuggestionSheet_ = (sheet) => {
    if (!sheet || sheet.getLastRow() < 2 || sheet.getLastColumn() < 7) return 0;
    const repsCol = sheet.getRange(2, 7, sheet.getLastRow() - 1, 1).getValues();
    let total = 0;
    for (const [val] of repsCol) {
      const n = Number(val);
      if (Number.isFinite(n) && n > 0) total += n;
    }
    return total;
  };

  const cache = {
    get(key) {
      try {
        return CacheService.getScriptCache().get(key);
      } catch (_) {
        return null;
      }
    },
    set(key, value, ttlSec) {
      try {
        CacheService.getScriptCache().put(key, value, ttlSec);
      } catch (_) {}
    },
    remove(key) {
      try {
        CacheService.getScriptCache().remove(key);
      } catch (_) {}
    }
  };

  const invalidateDeckCache = () => {
    cache.remove(DECK_CACHE_KEY);
  };

  const withLock = (fn, timeoutMs = 15000) => {
    const lock = LockService.getScriptLock();
    lock.waitLock(timeoutMs);
    try {
      return fn();
    } finally {
      lock.releaseLock();
    }
  };

  const formatTimestamp = (date = new Date()) => {
    const ss = getSpreadsheet_();
    const tz = ss.getSpreadsheetTimeZone() || Session.getScriptTimeZone() || 'UTC';
    return Utilities.formatDate(date, tz, 'yyyy-MM-dd_HHmmss');
  };

  const vocab = {
    ensureInitialized() {
      const ss = getSpreadsheet_();
      let props = null;
      try {
        props = PropertiesService.getDocumentProperties();
        if (props.getProperty(VOCAB_SHEETS_INIT_KEY)) return;
      } catch (_) {}

      for (const name of VOCAB_SHEETS) {
        getOrCreateVocabSheet_(ss, name);
      }

      if (props) {
        try {
          props.setProperty(VOCAB_SHEETS_INIT_KEY, '1');
        } catch (_) {}
      }
    },

    invalidateIndexCache(category) {
      cache.remove(`${VOCAB_INDEX_CACHE_PREFIX}${category}`);
    },

    listSummaries(categories) {
      const ss = getSpreadsheet_();
      const results = [];

      for (const sheetName of categories) {
        const cacheKey = `${VOCAB_INDEX_CACHE_PREFIX}${sheetName}`;
        let rows = null;
        try {
          const raw = cache.get(cacheKey);
          if (raw) {
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed)) rows = parsed;
          }
        } catch (_) {}

        if (!rows) {
          rows = [];
          const sheet = ss.getSheetByName(sheetName);
          if (sheet) {
            const lastRow = sheet.getLastRow();
            if (lastRow >= 2) {
              const abValues = sheet.getRange(2, 1, lastRow - 1, 2).getValues();
              for (let r = 0; r < abValues.length; r++) {
                const eng = String(abValues[r][0] ?? '').trim();
                const nor = String(abValues[r][1] ?? '').trim();
                if (!eng && !nor) continue;
                rows.push([r + 2, eng, nor]);
              }
            }
          }
          try {
            const serialized = JSON.stringify(rows);
            if (serialized.length < 95000) {
              cache.set(cacheKey, serialized, VOCAB_INDEX_CACHE_TTL);
            }
          } catch (_) {}
        }

        for (const [rowNum, eng, nor] of rows) {
          results.push({ sheet: sheetName, row: rowNum, english: eng, norsk: nor });
        }
      }

      return results;
    },

    listAllKeys(categories = VOCAB_SHEETS) {
      const ss = getSpreadsheet_();
      const keys = [];
      for (const sheetName of categories) {
        const sheet = ss.getSheetByName(sheetName);
        if (!sheet) continue;
        const lastRow = sheet.getLastRow();
        for (let rowNum = 2; rowNum <= lastRow; rowNum++) {
          keys.push({ sheet: sheetName, row: rowNum });
        }
      }
      return keys;
    },

    getRowsBySheet(rowsBySheetMap) {
      const ss = getSpreadsheet_();
      const metaBySheet = new Map();
      const rowsByKey = new Map();

      for (const [sName, rowNums] of rowsBySheetMap.entries()) {
        const sh = ss.getSheetByName(sName);
        if (!sh || !rowNums || rowNums.length === 0) continue;

        const lastCol = Math.max(sh.getLastColumn(), 2);
        const headers = sh.getRange(1, 1, 1, lastCol).getValues()[0].map((h) => String(h ?? '').trim());
        metaBySheet.set(sName, { headers, rateColIdx: findRateColIdx_(headers) });

        let minRow = rowNums[0];
        let maxRow = rowNums[0];
        for (const r of rowNums) {
          if (r < minRow) minRow = r;
          if (r > maxRow) maxRow = r;
        }

        if (maxRow - minRow + 1 <= 500) {
          const block = sh.getRange(minRow, 1, maxRow - minRow + 1, lastCol).getValues();
          for (const r of rowNums) {
            rowsByKey.set(`${sName}:${r}`, block[r - minRow]);
          }
        } else {
          for (const r of rowNums) {
            rowsByKey.set(`${sName}:${r}`, sh.getRange(r, 1, 1, lastCol).getValues()[0]);
          }
        }
      }

      return { metaBySheet, rowsByKey };
    },

    getFullSheets(sheetNames) {
      const ss = getSpreadsheet_();
      const out = new Map();

      for (const sheetName of sheetNames) {
        const sh = ss.getSheetByName(sheetName);
        if (!sh) continue;
        const lastRow = sh.getLastRow();
        if (lastRow < 2) continue;

        const lastCol = Math.max(sh.getLastColumn(), 2);
        const values = sh.getRange(1, 1, lastRow, lastCol).getValues();
        const headers = values[0].map((h) => String(h ?? '').trim());
        const rows = [];
        for (let r = 1; r < values.length; r++) {
          rows.push({ row: r + 1, values: values[r] });
        }
        out.set(sheetName, { headers, rateColIdx: findRateColIdx_(headers), rows });
      }

      return out;
    },

    add(category, values) {
      const ss = getSpreadsheet_();
      const sheet = getOrCreateVocabSheet_(ss, category);

      if (['noun', 'verb', 'adjective'].includes(category) && values.length >= 7) {
        const g1 = String(sheet.getRange(1, 7).getValue() ?? '').trim();
        if (!g1) sheet.getRange(1, 7).setValue('Example');
      } else if (category === 'misc' && values.length >= 6) {
        const f1 = String(sheet.getRange(1, 6).getValue() ?? '').trim();
        if (!f1) sheet.getRange(1, 6).setValue('Note');
      }

      const newRow = Math.max(2, sheet.getLastRow() + 1);
      sheet.getRange(newRow, 1, 1, values.length).setValues([values]);
      vocab.invalidateIndexCache(category);
      return { sheet: category, row: newRow };
    }
  };

  const progress = {
    listAll() {
      const ss = getSpreadsheet_();
      const sugSheet = getOrCreateSuggestionSheet_(ss);
      const data = sugSheet.getDataRange().getValues();
      const records = [];
      for (let i = 1; i < data.length; i++) {
        const rec = parseProgressRow_(data[i], i + 1);
        if (rec) records.push(rec);
      }
      return records;
    },

    getByKeys(keySet) {
      const map = new Map();
      if (!keySet || keySet.size === 0) return map;

      const ss = getSpreadsheet_();
      const sugSheet = ss.getSheetByName('suggestion');
      if (!sugSheet || sugSheet.getLastRow() < 2) return map;

      const sugVals = sugSheet.getDataRange().getValues();
      for (let j = 1; j < sugVals.length; j++) {
        const sRow = sugVals[j];
        const key = `${String(sRow[0] ?? '').trim()}:${Number(sRow[1])}`;
        if (!keySet.has(key)) continue;
        const rec = parseProgressRow_(sRow, j + 1);
        if (rec) map.set(key, rec);
      }
      return map;
    },

    countActiveReviews() {
      const ss = getSpreadsheet_();
      const sugSheet = ss.getSheetByName('suggestion');
      return countReviewsInSuggestionSheet_(sugSheet);
    },

    ensureEntry(sheetName, rowNum, newRowValues) {
      const ss = getSpreadsheet_();
      const sugSheet = getOrCreateSuggestionSheet_(ss);
      const lastRow = sugSheet.getLastRow();

      if (lastRow > 1) {
        const existing = sugSheet.getRange(2, 1, lastRow - 1, 2).getValues();
        const found = existing.some(
          ([s, r]) => String(s).trim() === sheetName && Number(r) === Number(rowNum)
        );
        if (found) return false;
      }

      sugSheet.appendRow(newRowValues);
      return true;
    },

    syncMissingEntries(vocabKeys, buildRowFn) {
      const ss = getSpreadsheet_();
      const sugSheet = getOrCreateSuggestionSheet_(ss);
      const existingSet = new Set();

      if (sugSheet.getLastRow() > 1) {
        const existing = sugSheet.getRange(2, 1, sugSheet.getLastRow() - 1, 2).getValues();
        for (const [rawSheet, rawRow] of existing) {
          const sName = String(rawSheet ?? '').trim();
          const rNum = Number(rawRow);
          if (sName && rNum) existingSet.add(`${sName}:${rNum}`);
        }
      }

      const toAppend = [];
      for (const { sheet, row } of vocabKeys) {
        const key = `${sheet}:${row}`;
        if (!existingSet.has(key)) {
          toAppend.push(buildRowFn(sheet, row));
        }
      }

      if (toAppend.length > 0) {
        sugSheet
          .getRange(sugSheet.getLastRow() + 1, 1, toAppend.length, SUGGESTION_HEADERS.length)
          .setValues(toAppend);
      }
      return toAppend.length;
    },

    updateSpeechRate(sheetName, rowNum, cleanRate, defaultRowValues) {
      const ss = getSpreadsheet_();
      const sugSheet = getOrCreateSuggestionSheet_(ss);
      const lastRow = sugSheet.getLastRow();

      if (lastRow > 1) {
        const existing = sugSheet.getRange(2, 1, lastRow - 1, 2).getValues();
        for (let i = 0; i < existing.length; i++) {
          if (String(existing[i][0]).trim() === sheetName && Number(existing[i][1]) === Number(rowNum)) {
            sugSheet.getRange(i + 2, 6).setValue(cleanRate);
            return true;
          }
        }
      }

      const rowToAppend = [...defaultRowValues];
      rowToAppend[5] = cleanRate;
      sugSheet.appendRow(rowToAppend);
      return true;
    },

    /**
     * Reads current FSRS states for a batch of review items, using each item's
     * optional `suggestionRow` hint to avoid scanning the sheet when possible.
     */
    readBatchStates(items) {
      const ss = getSpreadsheet_();
      const sugSheet = getOrCreateSuggestionSheet_(ss);
      const lastRow = sugSheet.getLastRow();
      const result = new Map(); // key -> { storageHint, state }
      let keyToRow = null;

      for (const item of items) {
        const sheetName = String(item.sheet ?? '').trim();
        const rNum = Number(item.row);
        const key = `${sheetName}:${rNum}`;
        if (result.has(key)) continue;

        let sugRow = 0;
        const hint = Number(item.suggestionRow);
        if (Number.isFinite(hint) && hint >= 2 && hint <= lastRow) {
          const [hintSheet, hintRow] = sugSheet.getRange(hint, 1, 1, 2).getValues()[0];
          if (String(hintSheet).trim() === sheetName && Number(hintRow) === rNum) {
            sugRow = hint;
          }
        }

        if (!sugRow) {
          if (!keyToRow) keyToRow = buildSuggestionKeyMap_(sugSheet);
          sugRow = keyToRow.get(key) ?? 0;
        }

        if (sugRow) {
          const vals = sugSheet.getRange(sugRow, 1, 1, SUGGESTION_HEADERS.length).getValues()[0];
          result.set(key, { storageHint: sugRow, state: FsrsScheduler.readState(vals) });
        } else {
          result.set(key, { storageHint: 0, state: null });
        }
      }

      return result;
    },

    writeBatchStates(entries) {
      const ss = getSpreadsheet_();
      const sugSheet = getOrCreateSuggestionSheet_(ss);

      for (const entry of entries) {
        if (entry.storageHint && entry.storageHint >= 2) {
          sugSheet.getRange(entry.storageHint, 3, 1, 3).setValues([entry.cde]);
          sugSheet.getRange(entry.storageHint, 7, 1, 5).setValues([entry.gk]);
        } else {
          sugSheet.appendRow(entry.fullRow);
        }
      }
    },

    rewriteAllMetrics(computeMetricsFn) {
      const ss = getSpreadsheet_();
      const sugSheet = getOrCreateSuggestionSheet_(ss);
      const lastRow = sugSheet.getLastRow();
      if (lastRow < 2) return;

      const numRows = lastRow - 1;
      const sugData = sugSheet.getRange(2, 1, numRows, SUGGESTION_HEADERS.length).getValues();
      const cdeRows = [];
      const gkRows = [];

      for (let i = 0; i < sugData.length; i++) {
        const row = sugData[i];
        const rec = parseProgressRow_(row, i + 2);
        const { cde, gk } = computeMetricsFn(rec, row);
        cdeRows.push(cde);
        gkRows.push(gk);
      }

      sugSheet.getRange(2, 3, numRows, 3).setValues(cdeRows);
      sugSheet.getRange(2, 7, numRows, 5).setValues(gkRows);
    }
  };

  const settings = {
    readRaw() {
      const ss = getSpreadsheet_();
      let sheet = ss.getSheetByName('settings');
      if (!sheet) {
        sheet = ss.insertSheet('settings');
        sheet.getRange(1, 1, 1, 2).setValues([['key', 'value']]);
        return {};
      }

      const data = sheet.getDataRange().getValues();
      const raw = {};
      for (const [rawKey, v] of data) {
        const k = String(rawKey ?? '').trim();
        if (!k || k.toLowerCase() === 'key') continue;
        raw[k] = v;
      }
      return raw;
    },

    writeAll(newSettings) {
      const ss = getSpreadsheet_();
      let sheet = ss.getSheetByName('settings');
      if (!sheet) {
        sheet = ss.insertSheet('settings');
      }

      const lastRow = sheet.getLastRow();
      const rowMap = new Map();

      if (lastRow === 0) {
        sheet.getRange(1, 1, 1, 2).setValues([['key', 'value']]);
      } else {
        const keys = sheet.getRange(1, 1, lastRow, 1).getValues();
        keys.forEach(([rawKey], i) => {
          const k = String(rawKey ?? '').trim();
          if (k && k.toLowerCase() !== 'key') {
            rowMap.set(k, i + 1);
          }
        });
      }

      for (const [key, val] of Object.entries(newSettings ?? {})) {
        if (rowMap.has(key)) {
          sheet.getRange(rowMap.get(key), 2).setValue(val);
        } else {
          sheet.appendRow([key, val]);
        }
      }
      return true;
    }
  };

  const archives = {
    listRawMeta() {
      const ss = getSpreadsheet_();
      const list = [];
      for (const s of ss.getSheets()) {
        const name = s.getName();
        if (!name.startsWith(ARCHIVE_PREFIX)) continue;

        const reviewCount = isSuggestionArchive_(s)
          ? countReviewsInSuggestionSheet_(s)
          : Math.max(0, s.getLastRow() - 1);
        list.push({ sheetName: name, reviewCount });
      }
      return list;
    },

    createFromReviewedProgress(baseName) {
      const ss = getSpreadsheet_();
      const sugSheet = getOrCreateSuggestionSheet_(ss);
      const lastRow = sugSheet.getLastRow();
      if (lastRow < 2) {
        throw new Error('No active progress to archive.');
      }

      const allRows = sugSheet.getRange(2, 1, lastRow - 1, SUGGESTION_HEADERS.length).getValues();
      const reviewedRows = allRows.filter((row) => (Number(row[6]) || 0) > 0);
      if (reviewedRows.length === 0) {
        throw new Error('No active progress to archive.');
      }

      const archivedCount = reviewedRows.reduce((sum, row) => sum + (Number(row[6]) || 0), 0);

      let archiveName = baseName;
      let counter = 2;
      while (ss.getSheetByName(archiveName)) {
        archiveName = `${baseName}_${counter}`;
        counter++;
      }

      const archiveSheet = ss.insertSheet(archiveName);
      archiveSheet.getRange(1, 1, 1, SUGGESTION_HEADERS.length).setValues([SUGGESTION_HEADERS]);
      archiveSheet.getRange(2, 1, reviewedRows.length, SUGGESTION_HEADERS.length).setValues(reviewedRows);

      return { archiveName, archivedCount };
    },

    readStateMap(archiveName) {
      const ss = getSpreadsheet_();
      const archiveSheet = ss.getSheetByName(archiveName);
      if (!archiveSheet) {
        throw new Error(`Archive "${archiveName}" not found.`);
      }

      const stateMap = new Map();
      const lastRow = archiveSheet.getLastRow();
      if (lastRow < 2) return { stateMap, reviewCount: 0 };

      if (isSuggestionArchive_(archiveSheet)) {
        const rows = archiveSheet.getRange(2, 1, lastRow - 1, SUGGESTION_HEADERS.length).getValues();
        let reviewCount = 0;
        for (const row of rows) {
          const sheetName = String(row[0] ?? '').trim();
          const rowNum = Number(row[1]);
          if (!sheetName || !rowNum || rowNum < 2) continue;
          const st = FsrsScheduler.readState(row);
          if (st.reps > 0) {
            stateMap.set(`${sheetName}:${rowNum}`, st);
            reviewCount += st.reps;
          }
        }
        return { stateMap, reviewCount };
      }

      // Legacy 4-column record archive: [sheet, row, dttm, score]
      const historyMap = new Map();
      const recRows = archiveSheet.getRange(2, 1, lastRow - 1, 4).getValues();
      let reviewCount = 0;
      for (const [rawSheet, rawRow, rawTs, rawScore] of recRows) {
        const sheetName = String(rawSheet ?? '').trim();
        const rowNum = Number(rawRow);
        const ts = rawTs instanceof Date ? rawTs.getTime() : Number(rawTs) || 0;
        const score = Number(rawScore) || 0;
        if (!sheetName || !rowNum || rowNum < 2 || score < 1 || score > 4) continue;

        const key = `${sheetName}:${rowNum}`;
        if (!historyMap.has(key)) historyMap.set(key, []);
        historyMap.get(key).push({ ts, score });
        reviewCount++;
      }

      for (const [key, reviews] of historyMap.entries()) {
        reviews.sort((a, b) => a.ts - b.ts);
        const finalState = reviews.reduce(
          (state, rv) => FsrsScheduler.applyReview(state, rv.score, rv.ts),
          FsrsScheduler.emptyState()
        );
        stateMap.set(key, finalState);
      }

      return { stateMap, reviewCount };
    },

    remove(archiveName) {
      const ss = getSpreadsheet_();
      const sheet = ss.getSheetByName(archiveName);
      if (sheet) {
        ss.deleteSheet(sheet);
      }
    }
  };

  const readTexts = {
    listAll() {
      const ss = getSpreadsheet_();
      const sheet = ss.getSheetByName(READ_TEXTS_SHEET);
      if (!sheet || sheet.getLastRow() <= 1) return [];

      const numRows = sheet.getLastRow() - 1;
      const values = sheet.getRange(2, 1, numRows, READ_TEXTS_HEADERS.length).getValues();
      const items = [];
      for (let i = 0; i < values.length; i++) {
        const row = values[i];
        const id = String(row[0] ?? '').trim();
        if (!id) continue;
        const text = String(row[2] ?? '');
        const createdAtMs = Number(row[3]) || 0;
        const lastVisitedAtMs = Number(row[4]) || createdAtMs;
        items.push({
          id,
          title: String(row[1] ?? '').trim(),
          text,
          createdAtMs,
          lastVisitedAtMs,
          matchedWords: Math.max(0, Math.floor(Number(row[5]) || 0)),
          uniqueWords: Math.max(0, Math.floor(Number(row[6]) || 0))
        });
      }
      return items;
    },

    upsert({ id, title, text, now, matchedWords, uniqueWords }) {
      const ss = getSpreadsheet_();
      const sheet = getOrCreateReadTextsSheet_(ss);
      const lastRow = sheet.getLastRow();

      if (id && lastRow > 1) {
        const ids = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
        for (let i = 0; i < ids.length; i++) {
          if (String(ids[i][0] ?? '').trim() === id) {
            const rowIndex = i + 2;
            const existingCreated = Number(sheet.getRange(rowIndex, 4).getValue()) || now;
            const rowValues = [id, title, text, existingCreated, now, matchedWords, uniqueWords];
            sheet.getRange(rowIndex, 1, 1, READ_TEXTS_HEADERS.length).setValues([rowValues]);
            return {
              id,
              title,
              text,
              createdAtMs: existingCreated,
              lastVisitedAtMs: now,
              matchedWords,
              uniqueWords
            };
          }
        }
      }

      const newId = `rd_${now}_${Math.random().toString(36).slice(2, 7)}`;
      const rowValues = [newId, title, text, now, now, matchedWords, uniqueWords];
      sheet.appendRow(rowValues);
      return {
        id: newId,
        title,
        text,
        createdAtMs: now,
        lastVisitedAtMs: now,
        matchedWords,
        uniqueWords
      };
    },

    updateVisit(id, { now, matchedWords, uniqueWords }) {
      const ss = getSpreadsheet_();
      const sheet = ss.getSheetByName(READ_TEXTS_SHEET);
      if (!sheet || sheet.getLastRow() <= 1) return { ok: false };

      const lastRow = sheet.getLastRow();
      const ids = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
      for (let i = 0; i < ids.length; i++) {
        if (String(ids[i][0] ?? '').trim() === id) {
          const rowIndex = i + 2;
          const current = sheet.getRange(rowIndex, 5, 1, 3).getValues()[0];
          const nextMatched = matchedWords !== null && matchedWords !== undefined
            ? matchedWords
            : Math.max(0, Math.floor(Number(current[1]) || 0));
          const nextUnique = uniqueWords !== null && uniqueWords !== undefined
            ? uniqueWords
            : Math.max(0, Math.floor(Number(current[2]) || 0));

          sheet.getRange(rowIndex, 5, 1, 3).setValues([[now, nextMatched, nextUnique]]);
          return {
            ok: true,
            id,
            lastVisitedAtMs: now,
            matchedWords: nextMatched,
            uniqueWords: nextUnique
          };
        }
      }
      return { ok: false };
    },

    remove(id) {
      const ss = getSpreadsheet_();
      const sheet = ss.getSheetByName(READ_TEXTS_SHEET);
      if (!sheet || sheet.getLastRow() <= 1) return { ok: false };

      const lastRow = sheet.getLastRow();
      const ids = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
      for (let i = 0; i < ids.length; i++) {
        if (String(ids[i][0] ?? '').trim() === id) {
          sheet.deleteRow(i + 2);
          return { ok: true, id };
        }
      }
      return { ok: false };
    }
  };

  const readChoices = {
    getByPrefix(prefix) {
      const ss = getSpreadsheet_();
      const sheet = ss.getSheetByName(READ_WORD_CHOICES_SHEET);
      if (!sheet || sheet.getLastRow() <= 1) return {};

      const values = sheet.getRange(2, 1, sheet.getLastRow() - 1, 2).getValues();
      const choices = {};
      for (const [rawKey, rawCardKey] of values) {
        const choiceKey = String(rawKey ?? '').trim();
        const cardKey = String(rawCardKey ?? '').trim();
        if (cardKey && choiceKey.startsWith(prefix)) {
          choices[choiceKey] = cardKey;
        }
      }
      return choices;
    },

    upsert(choiceKey, cardKey, now, maxRows) {
      const ss = getSpreadsheet_();
      const sheet = getOrCreateReadWordChoicesSheet_(ss);
      const lastRow = sheet.getLastRow();

      if (lastRow > 1) {
        const keys = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
        for (let i = 0; i < keys.length; i++) {
          if (String(keys[i][0] ?? '').trim() === choiceKey) {
            sheet.deleteRow(i + 2);
            break;
          }
        }
      }
      sheet.appendRow([choiceKey, cardKey, now]);

      const excess = (sheet.getLastRow() - 1) - maxRows;
      if (excess > 0) {
        sheet.deleteRows(2, excess);
      }
      return { ok: true };
    }
  };

  return Object.freeze({
    cache,
    invalidateDeckCache,
    withLock,
    formatTimestamp,
    vocab,
    progress,
    settings,
    archives,
    readTexts,
    readChoices
  });
})();
