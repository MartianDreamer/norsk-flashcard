// import { VOCAB_SHEETS } from './Config.js';
// import { Storage } from './SheetStorage.js';
// import { FsrsScheduler } from './SpaceRepetition.js';
// import { READ_CELL_MAX_CHARS } from './ReadService.js';

class SimilarityMatcher {
  static normalize(val) {
    return String(val ?? '')
      .toLowerCase()
      .replace(/^(to|å|en|ei|et|den|det|de)\s+/i, '')
      .replace(/[^a-z0-9æøåäöü\s]/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  static levenshtein(a, b) {
    if (a === b) return 0;
    if (!a.length) return b.length;
    if (!b.length) return a.length;

    let prev = Array.from({ length: b.length + 1 }, (_, j) => j);

    for (let i = 1; i <= a.length; i++) {
      const curr = [i];
      const ca = a.charAt(i - 1);
      for (let j = 1; j <= b.length; j++) {
        const cost = ca === b.charAt(j - 1) ? 0 : 1;
        curr[j] = Math.min(curr[j - 1] + 1, prev[j] + 1, prev[j - 1] + cost);
      }
      prev = curr;
    }
    return prev[b.length];
  }

  static getReason(queryRaw, queryNorm, candidateRaw) {
    const candNorm = SimilarityMatcher.normalize(candidateRaw);
    if (!queryNorm || !candNorm) return null;

    const rawLow = String(queryRaw ?? '').trim().toLowerCase();
    const candLow = String(candidateRaw ?? '').trim().toLowerCase();
    if (rawLow && rawLow === candLow) return 'Exact match';
    if (queryNorm === candNorm) return 'Same base form';

    if (queryNorm.length >= 3 && candNorm.length >= 3) {
      if (candNorm.includes(queryNorm) || queryNorm.includes(candNorm)) {
        return 'Substring match';
      }
    }

    const qTokens = queryNorm.split(' ').filter((t) => t.length >= 3);
    const cTokens = candNorm.split(' ').filter((t) => t.length >= 3);
    for (const qt of qTokens) {
      for (const ct of cTokens) {
        if (qt === ct) return `Shared word "${qt}"`;
        if (qt.length >= 4 && ct.length >= 4) {
          const dist = SimilarityMatcher.levenshtein(qt, ct);
          const maxLen = Math.max(qt.length, ct.length);
          if (dist <= 1 || (maxLen >= 5 && dist <= 2)) {
            return `Similar spelling ("${ct}")`;
          }
        }
      }
    }

    const totalDist = SimilarityMatcher.levenshtein(queryNorm, candNorm);
    const maxTotal = Math.max(queryNorm.length, candNorm.length);
    if ((maxTotal >= 4 && totalDist <= 1) || (maxTotal >= 6 && totalDist <= 2)) {
      return 'Close spelling';
    }

    return null;
  }

  static findSimilar(category, values) {
    const sheetName = String(category ?? '').trim().toLowerCase();
    if (!VOCAB_SHEETS.includes(sheetName)) return [];

    const arr = Array.isArray(values) ? values : [];
    const english = String(arr[0] ?? '').trim();
    const norsk = String(arr[1] ?? '').trim();

    const targets = [
      english && { index: 0, raw: english, norm: SimilarityMatcher.normalize(english) },
      norsk && { index: 1, raw: norsk, norm: SimilarityMatcher.normalize(norsk) }
    ].filter((t) => t && t.norm.length > 0);

    if (targets.length === 0) return [];

    const rows = Storage.vocab.listSummaries([sheetName]);
    if (rows.length === 0) return [];

    const matches = [];

    for (const item of rows) {
      const rowCols = [item.english, item.norsk];
      let bestReason = null;
      let priority = 99;

      for (const target of targets) {
        const reason = SimilarityMatcher.getReason(target.raw, target.norm, rowCols[target.index]);
        if (!reason) continue;

        const p = reason === 'Exact match' ? 1
          : reason === 'Same base form' ? 2
          : 3;

        if (p < priority) {
          priority = p;
          bestReason = `${target.index === 0 ? 'English' : 'Norwegian'}: ${reason}`;
        }
      }

      if (bestReason) {
        matches.push({
          sheet: item.sheet,
          row: item.row,
          english: item.english,
          norsk: item.norsk,
          reason: bestReason,
          priority
        });
      }
    }

    matches.sort((a, b) =>
      a.priority !== b.priority ? a.priority - b.priority : a.english.localeCompare(b.english)
    );

    return matches.slice(0, 5);
  }
}

class VocabRepository {
  static addWord(category, values) {
    const added = Storage.vocab.add(category, values);
    FsrsScheduler.appendWordIfMissing(added.sheet, added.row);
    Storage.invalidateDeckCache();
    return added;
  }

  static getWordsPage(params = {}) {
    const category = String(params?.category || 'all').trim().toLowerCase();
    const query = String(params?.query || '').trim().toLowerCase();
    const pageSize = Math.min(Math.max(Number(params?.pageSize) || 20, 5), 100);
    const pageCount = Math.min(Math.max(Number(params?.pageCount) || 1, 1), 8);
    const requestedPage = Math.max(Number(params?.page) || 1, 1);

    const targetSheets = (category !== 'all' && VOCAB_SHEETS.includes(category))
      ? [category]
      : VOCAB_SHEETS;

    // 1. Lightweight index scan (English & Norwegian columns per category)
    const summaries = Storage.vocab.listSummaries(targetSheets);
    const matches = query
      ? summaries.filter(
          (item) => item.english.toLowerCase().includes(query) || item.norsk.toLowerCase().includes(query)
        )
      : summaries;

    const totalItems = matches.length;
    const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
    const page = Math.min(requestedPage, totalPages);
    const startIdx = (page - 1) * pageSize;
    const pageSlice = matches.slice(startIdx, startIdx + pageSize * pageCount);

    if (pageSlice.length === 0) {
      return { items: [], extraPages: [], page: 1, pageSize, totalItems: 0, totalPages: 1 };
    }

    // 2. Read progress stats for the current page
    const neededKeys = new Set();
    const rowsBySheet = new Map();
    for (const entry of pageSlice) {
      neededKeys.add(`${entry.sheet}:${entry.row}`);
      if (!rowsBySheet.has(entry.sheet)) rowsBySheet.set(entry.sheet, []);
      rowsBySheet.get(entry.sheet).push(entry.row);
    }

    const statsMap = Storage.progress.getByKeys(neededKeys);

    // 3. Batch-hydrate full details per category
    const { metaBySheet, rowsByKey } = Storage.vocab.getRowsBySheet(rowsBySheet);

    const nowMs = Date.now();
    const dayMs = 24 * 60 * 60 * 1000;

    const allItems = pageSlice.map((entry) => {
      const key = `${entry.sheet}:${entry.row}`;
      const meta = metaBySheet.get(entry.sheet) ?? { headers: [], rateColIdx: -1 };
      const rowVals = rowsByKey.get(key) ?? [];
      const st = statsMap.get(key);

      const avgScore = st ? Math.round((Number(st.avgScore) || 0) * 10) / 10 : 0;
      const lastDttmMs = st?.state?.lastDttmMs || 0;
      const daysSinceVisit = lastDttmMs > 0 ? Math.floor((nowMs - lastDttmMs) / dayMs) : 99999;
      const isOverdue = st ? st.bucket === 'due' : false;

      let customRate = null;
      if (st && st.rate !== '' && st.rate != null) {
        const sugRate = parseFloat(st.rate);
        if (Number.isFinite(sugRate) && sugRate > 0) customRate = sugRate;
      } else if (meta.rateColIdx !== -1 && rowVals[meta.rateColIdx] !== '' && rowVals[meta.rateColIdx] != null) {
        const parsedRate = parseFloat(rowVals[meta.rateColIdx]);
        if (Number.isFinite(parsedRate) && parsedRate > 0) customRate = parsedRate;
      }

      const details = [];
      for (let c = 2; c < rowVals.length; c++) {
        if (c === meta.rateColIdx) continue;
        const val = String(rowVals[c] ?? '').trim();
        if (!val) continue;
        details.push({
          label: meta.headers[c] || `Field ${c + 1}`,
          value: val
        });
      }

      return {
        sheet: entry.sheet,
        row: entry.row,
        suggestionRow: st ? st.storageHint : 0,
        english: entry.english,
        norsk: entry.norsk,
        avgScore,
        daysSinceVisit,
        isOverdue,
        customRate,
        details
      };
    });

    const items = allItems.slice(0, pageSize);
    const extraPages = [];
    for (let offset = 1; offset < pageCount; offset++) {
      const slice = allItems.slice(offset * pageSize, (offset + 1) * pageSize);
      if (slice.length === 0) break;
      extraPages.push({ page: page + offset, items: slice });
    }

    return { items, extraPages, page, pageSize, totalItems, totalPages };
  }

  /**
   * Extracts clean 1..maxPhraseLen-word lookup tokens from a cell.
   * Strips optional leading articles/prefixes and splits multi-variant cells (e.g. "raskere / raskest").
   */
  static extractMatchTokens_(raw, opts = {}) {
    const str = String(raw ?? '').trim();
    if (!str) return [];

    const maxPhraseLen = Math.max(1, Math.min(4, parseInt(opts.maxPhraseLen, 10) || 1));

    const parts = str
      .replace(/\([^)]*\)/g, ' ')
      .split(/[\/,;]+/)
      .map((s) => s.trim())
      .filter(Boolean);

    const entries = [];
    for (let part of parts) {
      let cleaned = part.toLowerCase().trim();
      if (opts.stripNoArticle) {
        cleaned = cleaned.replace(/^(en|ei|et|den|det|de)\s+/i, '').trim();
      }
      if (opts.stripVerbInf) {
        cleaned = cleaned.replace(/^å\s+/i, '').trim();
      }
      if (opts.stripVerbPerf) {
        cleaned = cleaned.replace(/^(har|er)\s+/i, '').trim();
      }
      if (opts.stripEnTo) {
        cleaned = cleaned.replace(/^to\s+/i, '').trim();
      }
      cleaned = cleaned
        .replace(/^[^\p{L}0-9]+|[^\p{L}0-9]+$/gu, '')
        .replace(/\s+/g, ' ')
        .trim();

      if (!cleaned) continue;
      const wordCount = cleaned.split(' ').length;
      if (wordCount >= 1 && wordCount <= maxPhraseLen) {
        entries.push({ token: cleaned, form: part });
      }
    }
    return entries;
  }

  /**
   * Tokenizes paragraph text on the server and builds a Set of all 1..maxPhraseLen-word
   * lowercase n-grams that are separated only by horizontal whitespace (no punctuation/newlines).
   */
  static extractTextNgrams_(text, maxPhraseLen) {
    const maxChars = typeof READ_CELL_MAX_CHARS === 'number' ? READ_CELL_MAX_CHARS : 49000;
    const safeText = String(text ?? '').slice(0, maxChars);
    const targetSet = new Set();
    if (!safeText) return targetSet;

    const wordRegex = /([\p{L}]+(?:['’-][\p{L}]+)*)/gu;
    const words = [];
    const canJoinPrev = [];
    let lastEnd = 0;
    let m;

    while ((m = wordRegex.exec(safeText)) !== null) {
      const sep = safeText.slice(lastEnd, m.index);
      const joinable = words.length > 0 && /^[ \t]+$/.test(sep);
      words.push(m[1].toLowerCase());
      canJoinPrev.push(joinable);
      lastEnd = m.index + m[0].length;
    }

    for (let i = 0; i < words.length; i++) {
      let phrase = words[i];
      targetSet.add(phrase);
      for (let len = 2; len <= maxPhraseLen && (i + len - 1) < words.length; len++) {
        if (!canJoinPrev[i + len - 1]) break;
        phrase += ' ' + words[i + len - 1];
        targetSet.add(phrase);
      }
    }
    return targetSet;
  }

  /**
   * Checks paragraph text (or a word array) against all vocabulary categories
   * and returns hydrated flashcard objects for all matched words and phrases (1..maxPhraseLen).
   */
  static lookupWords(textOrWords, maxPhraseLen = 3) {
    const maxLen = Math.max(1, Math.min(4, parseInt(maxPhraseLen, 10) || 3));
    let targetSet;
    if (typeof textOrWords === 'string') {
      targetSet = VocabRepository.extractTextNgrams_(textOrWords, maxLen);
    } else {
      const rawList = Array.isArray(textOrWords) ? textOrWords : [];
      targetSet = new Set();
      for (const w of rawList) {
        const norm = String(w ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
        if (norm) targetSet.add(norm);
      }
    }
    if (targetSet.size === 0) {
      return { cards: {}, wordMap: {}, maxPhraseLen: maxLen };
    }

    // Separate hits by column language so we can detect whether the paragraph is Norwegian or English
    // wordLower -> Map<cardKey, { sheet, row, priority, matchSource }>
    const norskHits = new Map();
    const englishHits = new Map();
    const sheetMetaCache = new Map();
    const rowDataByKey = new Map();

    const recordHit = (token, sheetName, rowNum, priority, matchSource, rowVals, matchedForm) => {
      if (!targetSet.has(token)) return;
      const bucket = matchSource === 'english' ? englishHits : norskHits;
      const cardKey = `${sheetName}:${rowNum}`;
      let byCard = bucket.get(token);
      if (!byCard) {
        byCard = new Map();
        bucket.set(token, byCard);
      }
      const existing = byCard.get(cardKey);
      if (!existing || priority < existing.priority) {
        byCard.set(cardKey, { sheet: sheetName, row: rowNum, priority, matchSource, matchedForm: matchedForm || '' });
      }
      if (!rowDataByKey.has(cardKey)) {
        rowDataByKey.set(cardKey, rowVals);
      }
    };

    const fullSheets = Storage.vocab.getFullSheets(VOCAB_SHEETS);

    for (const sheetName of VOCAB_SHEETS) {
      const sheetData = fullSheets.get(sheetName);
      if (!sheetData) continue;

      sheetMetaCache.set(sheetName, { headers: sheetData.headers, rateColIdx: sheetData.rateColIdx });

      for (const { row: rowNum, values: rowVals } of sheetData.rows) {
        const eng = String(rowVals[0] ?? '').trim();
        const nor = String(rowVals[1] ?? '').trim();
        if (!eng && !nor) continue;

        // Priority 1: Norwegian base form (Col B)
        const baseOpts = sheetName === 'noun'
          ? { stripNoArticle: true, maxPhraseLen: maxLen }
          : sheetName === 'verb'
            ? { stripVerbInf: true, maxPhraseLen: maxLen }
            : { maxPhraseLen: maxLen };
        for (const { token, form } of VocabRepository.extractMatchTokens_(nor, baseOpts)) {
          recordHit(token, sheetName, rowNum, 1, 'norsk', rowVals, form);
        }

        // Priority 2: Norwegian inflected forms (Cols C, D, E for noun/verb/adjective)
        if (sheetName === 'noun' || sheetName === 'verb' || sheetName === 'adjective') {
          const maxFormCol = Math.min(4, rowVals.length - 1);
          for (let c = 2; c <= maxFormCol; c++) {
            const formOpts = sheetName === 'noun'
              ? { stripNoArticle: true, maxPhraseLen: maxLen }
              : (sheetName === 'verb' && c === 4)
                ? { stripVerbPerf: true, maxPhraseLen: maxLen }
                : { maxPhraseLen: maxLen };
            for (const { token, form } of VocabRepository.extractMatchTokens_(rowVals[c], formOpts)) {
              recordHit(token, sheetName, rowNum, 2, 'norsk', rowVals, form);
            }
          }
        }

        // Priority 3: English form (Col A)
        for (const { token, form } of VocabRepository.extractMatchTokens_(eng, { stripEnTo: true, maxPhraseLen: maxLen })) {
          recordHit(token, sheetName, rowNum, 3, 'english', rowVals, form);
        }
      }
    }

    // Treat paragraph as Norwegian if most matched words are in Norwegian columns, else English
    const dominantLang = norskHits.size >= englishHits.size ? 'norsk' : 'english';
    const wordHits = dominantLang === 'norsk' ? norskHits : englishHits;

    const activeCardKeys = new Set();
    for (const byCard of wordHits.values()) {
      for (const cardKey of byCard.keys()) {
        activeCardKeys.add(cardKey);
      }
    }

    if (activeCardKeys.size === 0) {
      return { cards: {}, wordMap: {}, language: dominantLang, maxPhraseLen: maxLen };
    }

    // Read FSRS/progress stats in one pass for matched cards
    const statsMap = Storage.progress.getByKeys(activeCardKeys);

    const nowMs = Date.now();
    const dayMs = 24 * 60 * 60 * 1000;
    const cards = {};

    for (const cardKey of activeCardKeys) {
      const rowVals = rowDataByKey.get(cardKey);
      if (!rowVals) continue;
      const sepIdx = cardKey.indexOf(':');
      const sheetName = cardKey.slice(0, sepIdx);
      const rowNum = Number(cardKey.slice(sepIdx + 1));
      const meta = sheetMetaCache.get(sheetName) ?? { headers: [], rateColIdx: -1 };
      const st = statsMap.get(cardKey);

      const avgScore = st ? Math.round((Number(st.avgScore) || 0) * 10) / 10 : 0;
      const lastDttmMs = st?.state?.lastDttmMs || 0;
      const daysSinceVisit = lastDttmMs > 0 ? Math.floor((nowMs - lastDttmMs) / dayMs) : 99999;
      const isOverdue = st ? st.bucket === 'due' : false;

      let customRate = null;
      if (st && st.rate !== '' && st.rate != null) {
        const sugRate = parseFloat(st.rate);
        if (Number.isFinite(sugRate) && sugRate > 0) customRate = sugRate;
      } else if (meta.rateColIdx !== -1 && rowVals[meta.rateColIdx] !== '' && rowVals[meta.rateColIdx] != null) {
        const parsedRate = parseFloat(rowVals[meta.rateColIdx]);
        if (Number.isFinite(parsedRate) && parsedRate > 0) customRate = parsedRate;
      }

      const details = [];
      for (let c = 2; c < rowVals.length; c++) {
        if (c === meta.rateColIdx) continue;
        const val = String(rowVals[c] ?? '').trim();
        if (!val) continue;
        details.push({
          label: meta.headers[c] || `Field ${c + 1}`,
          value: val
        });
      }

      cards[cardKey] = {
        sheet: sheetName,
        row: rowNum,
        suggestionRow: st ? st.storageHint : 0,
        english: String(rowVals[0] ?? '').trim(),
        norsk: String(rowVals[1] ?? '').trim(),
        avgScore,
        daysSinceVisit,
        isOverdue,
        customRate,
        details
      };
    }

    const wordMap = {};
    for (const [tok, byCard] of wordHits.entries()) {
      const sorted = Array.from(byCard.entries())
        .sort((a, b) => a[1].priority - b[1].priority)
        .map(([cardKey, info]) => ({ key: cardKey, matchSource: info.matchSource, matchedForm: info.matchedForm || '' }));
      if (sorted.length > 0) {
        wordMap[tok] = sorted;
      }
    }

    return { cards, wordMap, language: dominantLang, maxPhraseLen: maxLen };
  }
}
