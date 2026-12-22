import type { Language, ReadingLookup, ReadingMatch } from './models.ts';

export interface WordToken { type: 'word'; text: string; norm: string; offset: number }
export interface Separator { type: 'sep'; text: string }
export type Token = WordToken | Separator;

export interface Occurrence {
  index: number;
  last: number;
  key: string;
  text: string;
  norm: string;
  entries: ReadingMatch[];
}

export interface Passage {
  tokens: Token[];
  occurrences: Record<number, Occurrence>;
  matchedWords: number;
  uniqueWords: number;
}

export const emptyLookup: ReadingLookup = { cards: {}, wordMap: {}, maxPhraseLen: 3 };
export const ratings = { 1: 'Again', 2: 'Hard', 3: 'Good', 4: 'Easy' };

export function hashText(text: string): string {
  const value = text.trim();
  let hash = 2166136261;
  for (let index = 0; index < value.length; index++) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

export function tokenize(text: string): Token[] {
  const tokens: Token[] = [];
  let end = 0;
  for (const match of text.matchAll(/[\p{L}]+(?:['’-][\p{L}]+)*/gu)) {
    const offset = match.index;
    if (offset > end) tokens.push({ type: 'sep', text: text.slice(end, offset) });
    tokens.push({ type: 'word', text: match[0], norm: match[0].toLowerCase(), offset });
    end = offset + match[0].length;
  }
  if (end < text.length) tokens.push({ type: 'sep', text: text.slice(end) });
  return tokens;
}

export function findOccurrences(text: string, lookup: ReadingLookup, choices: Record<string, string> = {}): Passage {
  const tokens = tokenize(text);
  const hash = hashText(text);
  const occurrences: Record<number, Occurrence> = {};
  const matched = new Set<string>();
  const unique = new Set(tokens.flatMap(token => token.type === 'word' ? [token.norm] : []));

  const linkAt = (index: number) => {
    const token = tokens[index];
    if (token?.type !== 'word') return undefined;
    const key = `${hash}:${index}:${token.norm}`;
    const parts = choices[key]?.split(':');
    if (!parts || parts[0] !== 'link' || parts.length < 3 || parts.length > 4) return undefined;
    const cardKey = `${parts[1]}:${parts[2]}`;
    const last = parts.length === 4 ? Number(parts[3]) : index;
    if (!lookup.cards[cardKey] || !Number.isSafeInteger(last) || last < index || tokens[last]?.type !== 'word') return undefined;
    return { key, cardKey, last };
  };

  for (let index = 0; index < tokens.length; index++) {
    const first = tokens[index];
    if (first.type !== 'word') continue;
    const linked = linkAt(index);
    if (linked) {
      const end = tokens[linked.last] as WordToken;
      const phrase = text.slice(first.offset, end.offset + end.text.length);
      const norm = phrase.toLowerCase().replace(/\s+/g, ' ');
      const occurrence: Occurrence = { index, last: linked.last, norm, key: linked.key, text: phrase,
        entries: [{ key: linked.cardKey, matchSource: lookup.language ?? 'norsk', matchedForm: phrase }] };
      for (let at = index; at <= linked.last; at++) occurrences[at] = occurrence;
      matched.add(norm);
      index = linked.last;
      continue;
    }
    let norm = first.norm;
    let last = index;
    let best: Occurrence | undefined;
    for (let length = 1; length <= lookup.maxPhraseLen; length++) {
      const entries = Object.hasOwn(lookup.wordMap, norm) ? lookup.wordMap[norm] : undefined;
      if (entries?.length) {
        const word = tokens[last] as WordToken;
        best = { index, last, norm, key: `${hash}:${index}:${norm}`, text: text.slice(first.offset, word.offset + word.text.length), entries };
      }
      const separator = tokens[last + 1];
      const next = tokens[last + 2];
      if (next?.type !== 'word' || separator?.type !== 'sep' || !/^[ \t]+$/.test(separator.text)) break;
      if (linkAt(last + 2)) break;
      norm += ' ' + next.norm;
      last += 2;
    }

    if (best) {
      for (let at = best.index; at <= best.last; at++) occurrences[at] = best;
      matched.add(best.norm);
      index = best.last;
    }
  }
  return { tokens, occurrences, matchedWords: matched.size, uniqueWords: unique.size };
}

export function sentenceAt(text: string, start: number, end: number, language: Language): string {
  if (typeof Intl.Segmenter === 'function') {
    const sentences = new Intl.Segmenter(language === 'english' ? 'en' : 'nb', { granularity: 'sentence' }).segment(text);
    const first = sentences.containing(start);
    const last = sentences.containing(end - 1);
    if (first && last) return text.slice(first.index, last.index + last.segment.length).trim();
  }
  const before = text.slice(0, start).split(/[.!?\n]/).at(-1) ?? '';
  const after = text.slice(end).match(/^[^.!?\n]*[.!?]*/)?.[0] ?? '';
  return (before + text.slice(start, end) + after).trim();
}

export function spansSentences(text: string, start: number, end: number, language: Language): boolean {
  if (end <= start) return false;
  if (typeof Intl.Segmenter === 'function') {
    const sentences = new Intl.Segmenter(language === 'english' ? 'en' : 'nb', { granularity: 'sentence' }).segment(text);
    return sentences.containing(start)?.index !== sentences.containing(end - 1)?.index;
  }
  return /[.!?\n]/.test(text.slice(start, end - 1));
}
