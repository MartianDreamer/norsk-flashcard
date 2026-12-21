import { isCategory } from './config.ts';
import { asCard, listWords, wordId } from './cards.ts';
import { bokmalImperatives, imperativeColumn } from './imperative.ts';
import type { Card, Category, Language, ReadingLookup, VocabularyPage, Word } from './models.ts';

interface MatchOptions {
  maxPhraseLen?: number;
  stripNoArticle?: boolean;
  stripVerbInf?: boolean;
  stripVerbPerf?: boolean;
  stripEnTo?: boolean;
}

interface LookupHit {
  priority: number;
  matchSource: Language;
  matchedForm: string;
}

export class SimilarityMatcher {
  static normalize(val: unknown) {
    return String(val ?? '')
      .toLowerCase()
      .replace(/^(to|å|en|ei|et|den|det|de)\s+/i, '')
      .replace(/[^a-z0-9æøåäöü\s]/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  static levenshtein(a: string, b: string) {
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

  static getReason(queryRaw: string, queryNorm: string, candidateRaw: string) {
    const candNorm = SimilarityMatcher.normalize(candidateRaw);
    return SimilarityMatcher.getReasonWithForms(queryRaw, queryNorm, candidateRaw, candNorm);
  }

  static getReasonWithForms(queryRaw: string, queryNorm: string, candidateRaw: string, candNorm: string) {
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

  static async findSimilar(category: string, values: readonly unknown[]) {
    const sheetName = String(category ?? '').trim().toLowerCase();
    if (!isCategory(sheetName)) return [];

    const arr = Array.isArray(values) ? values : [];
    const english = String(arr[0] ?? '').trim();
    const norsk = String(arr[1] ?? '').trim();

    const targets = [english, norsk]
      .map((raw, index) => ({ index, raw, norm: SimilarityMatcher.normalize(raw) }))
      .filter(target => target.norm.length > 0);

    if (targets.length === 0) return [];

    const rows = await listWords(sheetName);
    if (rows.length === 0) return [];

    const matches = [];

    for (const item of rows) {
      const rowCols = item.values;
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
          english: item.values[0],
          norsk: item.values[1],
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

export interface DuplicatePair {
  cards: [Card, Card];
  reason: string;
}

type DuplicateField = 'english' | 'norsk';

function duplicateMarker(value: unknown, category: Category, field: DuplicateField): string | null {
  const marker = category === 'noun' && field === 'english' ? /^(a|an|the)\s+/iu
    : category === 'noun' && field === 'norsk' ? /^(en|ei|et)\s+/iu
    : category === 'verb' && field === 'english' ? /^(to)\s+/iu
    : category === 'verb' && field === 'norsk' ? /^(å)\s+/iu
    : category === 'adjective' && field === 'norsk' ? /^(mer|mest)\s+/iu
    : null;
  return marker?.exec(String(value ?? '').normalize('NFC').trim())?.[1]?.toLowerCase() ?? null;
}

function duplicateForm(value: unknown, category: Category, field: DuplicateField): string {
  const raw = String(value ?? '').normalize('NFC').trim();
  const leadingMarker = duplicateMarker(raw, category, field);
  const withoutMarker = leadingMarker ? raw.replace(/^\S+\s+/u, '') : raw;
  return withoutMarker.toLowerCase().replace(/[^a-z0-9æøåäöü\s]/gi, ' ').replace(/\s+/g, ' ').trim();
}

function duplicateFullForm(value: unknown): string {
  return String(value ?? '').normalize('NFC').toLowerCase().replace(/\s+/g, ' ').trim();
}

function duplicateReason(a: unknown, b: unknown, category: Category, field: DuplicateField): string | null {
  const fullA = duplicateFullForm(a);
  const fullB = duplicateFullForm(b);
  if (!fullA || !fullB) return null;
  if (fullA === fullB) return 'Exact match';

  const markerA = duplicateMarker(a, category, field);
  const markerB = duplicateMarker(b, category, field);
  if (category === 'adjective' && field === 'norsk' && markerA && markerB && markerA !== markerB) return null;

  const formA = duplicateForm(a, category, field);
  const formB = duplicateForm(b, category, field);
  if (!formA || !formB) return null;
  return SimilarityMatcher.getReasonWithForms(String(a ?? ''), formA, String(b ?? ''), formB);
}

export function findDuplicatePairs(words: Word[]): DuplicatePair[] {
  const pairs: { pair: DuplicatePair; priority: number }[] = [];
  const now = Date.now();
  for (let i = 0; i < words.length; i++) {
    for (let j = i + 1; j < words.length; j++) {
      const a = words[i];
      const b = words[j];
      if (a.sheet !== b.sheet) continue;

      const reasons = [0, 1].map(index => duplicateReason(a.values[index], b.values[index], a.sheet, index === 0 ? 'english' : 'norsk'));
      if (reasons[0] || reasons[1]) {
        const englishA = duplicateFullForm(a.values[0]);
        const englishB = duplicateFullForm(b.values[0]);
        const norwegianA = duplicateFullForm(a.values[1]);
        const norwegianB = duplicateFullForm(b.values[1]);
        const sameEnglish = !!englishA && englishA === englishB;
        const sameNorwegian = !!norwegianA && norwegianA === norwegianB;
        const priority = sameEnglish && sameNorwegian ? 0
          : sameEnglish || sameNorwegian ? 1
          : reasons.includes('Same base form') ? 2
          : 3;
        const reason = priority === 0 ? 'Exact English and Norwegian match'
          : sameNorwegian ? 'Norwegian: Exact match'
          : sameEnglish ? 'English: Exact match'
          : reasons[1] ? `Norwegian: ${reasons[1]}` : `English: ${reasons[0]}`;
        pairs.push({ pair: { cards: [asCard(a, now), asCard(b, now)], reason }, priority });
      }
    }
  }
  return pairs.sort((a, b) => a.priority - b.priority).map(({ pair }) => pair);
}

export class VocabRepository {
  static async duplicatePairs(): Promise<DuplicatePair[]> {
    return findDuplicatePairs(await listWords());
  }

  static async getWordsPage(params: { category?: string; query?: string; pageSize?: number; pageCount?: number; page?: number } = {}): Promise<VocabularyPage> {
    const category = String(params?.category || 'all').trim().toLowerCase();
    const query = String(params?.query || '').trim().toLowerCase();
    const pageSize = Math.min(Math.max(Number(params?.pageSize) || 20, 5), 100);
    const pageCount = Math.min(Math.max(Number(params?.pageCount) || 1, 1), 8);
    const requestedPage = Math.max(Number(params?.page) || 1, 1);

    const words = await listWords(category);
    const matches = query
      ? words.filter(({ values }) => values[0].toLowerCase().includes(query) || values[1].toLowerCase().includes(query))
      : words;

    const totalItems = matches.length;
    const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
    const page = Math.min(requestedPage, totalPages);
    const startIdx = (page - 1) * pageSize;
    const pageSlice = matches.slice(startIdx, startIdx + pageSize * pageCount);

    if (pageSlice.length === 0) {
      return { items: [], extraPages: [], page: 1, pageSize, totalItems: 0, totalPages: 1 };
    }

    const now = Date.now();
    const allItems = pageSlice.map(word => asCard(word, now));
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
  static extractMatchTokens_(raw: unknown, opts: MatchOptions = {}) {
    const str = String(raw ?? '').trim();
    if (!str) return [];

    const maxPhraseLen = Math.max(1, Math.min(4, parseInt(String(opts.maxPhraseLen), 10) || 1));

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
   * Tokenizes paragraph text and builds a Set of all 1..maxPhraseLen-word
   * lowercase n-grams that are separated only by horizontal whitespace (no punctuation/newlines).
   */
  static extractTextNgrams_(text: string, maxPhraseLen: number) {
    const safeText = String(text ?? '');
    const targetSet = new Set<string>();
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
  static async lookupWords(textOrWords: string | readonly string[], maxPhraseLen: number | string = 3): Promise<ReadingLookup> {
    const maxLen = Math.max(1, Math.min(4, parseInt(String(maxPhraseLen), 10) || 3));
    let targetSet: Set<string>;
    if (typeof textOrWords === 'string') {
      targetSet = VocabRepository.extractTextNgrams_(textOrWords, maxLen);
    } else {
      const rawList = Array.isArray(textOrWords) ? textOrWords : [];
      targetSet = new Set<string>();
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
    const norskHits = new Map<string, Map<string, LookupHit>>();
    const englishHits = new Map<string, Map<string, LookupHit>>();
    const rowDataByKey = new Map<string, Word>();

    const recordHit = (token: string, word: Word, priority: number, matchSource: Language, matchedForm: string) => {
      if (!targetSet.has(token)) return;
      const bucket = matchSource === 'english' ? englishHits : norskHits;
      const cardKey = wordId(word);
      const byCard = bucket.get(token) ?? new Map<string, LookupHit>();
      bucket.set(token, byCard);
      const existing = byCard.get(cardKey);
      if (!existing || priority < existing.priority) {
        byCard.set(cardKey, { priority, matchSource, matchedForm });
      }
      rowDataByKey.set(cardKey, word);
    };

    for (const word of await listWords()) {
      const { sheet: sheetName, values: rowVals } = word;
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
        recordHit(token, word, 1, 'norsk', form);
      }

      const storedImperativeCol = imperativeColumn(word);
      // Priority 2: Norwegian inflected forms (Cols C, D, E for noun/verb/adjective)
      if (sheetName === 'noun' || sheetName === 'verb' || sheetName === 'adjective') {
        const maxFormCol = Math.min(4, rowVals.length - 1);
        for (let c = 2; c <= maxFormCol; c++) {
          if (c === storedImperativeCol) continue;
          const formOpts = sheetName === 'noun'
            ? { stripNoArticle: true, maxPhraseLen: maxLen }
            : (sheetName === 'verb' && c === 4)
              ? { stripVerbPerf: true, maxPhraseLen: maxLen }
              : { maxPhraseLen: maxLen };
          for (const { token, form } of VocabRepository.extractMatchTokens_(rowVals[c], formOpts)) {
            recordHit(token, word, 2, 'norsk', form);
          }
        }
      }

      if (sheetName === 'verb') {
        const imperatives = String(word.imperative ?? '').trim()
          || String(rowVals[storedImperativeCol] ?? '').trim()
          || bokmalImperatives(nor).join(' / ');
        for (const { token } of VocabRepository.extractMatchTokens_(imperatives, { maxPhraseLen: maxLen })) {
          recordHit(token, word, 2, 'norsk', '');
        }
      }

      // Priority 3: English form (Col A)
      for (const { token, form } of VocabRepository.extractMatchTokens_(eng, { stripEnTo: true, maxPhraseLen: maxLen })) {
        recordHit(token, word, 3, 'english', form);
      }
    }

    // Treat paragraph as Norwegian if most matched words are in Norwegian columns, else English
    const dominantLang = norskHits.size >= englishHits.size ? 'norsk' : 'english';
    const wordHits = dominantLang === 'norsk' ? norskHits : englishHits;

    const activeCardKeys = new Set<string>();
    for (const byCard of wordHits.values()) {
      for (const cardKey of byCard.keys()) {
        activeCardKeys.add(cardKey);
      }
    }

    if (activeCardKeys.size === 0) {
      return { cards: {}, wordMap: {}, language: dominantLang, maxPhraseLen: maxLen };
    }

    const now = Date.now();
    const cards: ReadingLookup['cards'] = {};
    for (const key of activeCardKeys) {
      const word = rowDataByKey.get(key);
      if (word) cards[key] = asCard(word, now);
    }

    const wordMap: ReadingLookup['wordMap'] = {};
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
