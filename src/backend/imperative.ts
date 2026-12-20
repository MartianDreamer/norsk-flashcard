import type { Word } from './models.ts';
import { fields } from './config.ts';

const modalInfinitives = new Set(['burde', 'kunne', 'måtte', 'skulle', 'ville']);

export function imperativeColumn(word: Pick<Word, 'sheet' | 'labels'>) {
  if (word.sheet !== 'verb') return -1;
  return word.labels
    ? word.labels.findIndex((label, index) => index >= 2 && String(label).trim().toLowerCase() === 'imperative')
    : fields.verb.length;
}

export function matchesCalculatedImperative(imperative: string, infinitive: string) {
  const normalizedForms = (value: string) => [...new Set(value.normalize('NFC').toLowerCase()
    .split(/[/,;]+/)
    .map(form => form.trim().replace(/^[^\p{L}]+|[^\p{L}]+$/gu, '').replace(/\s+/g, ' '))
    .filter(Boolean))].sort().join('/');
  return normalizedForms(imperative) === normalizedForms(bokmalImperatives(infinitive).join('/'));
}

export function bokmalImperatives(infinitive: unknown) {
  const forms = new Set<string>();
  for (const variant of String(infinitive ?? '').replace(/\([^)]*\)/g, ' ').split(/[/,;]+/)) {
    const phrase = variant.trim().replace(/^å\s+/i, '');
    if (!/^[\p{L}-]+(?:\s+[\p{L}-]+)*$/u.test(phrase)) continue;

    const [verb, ...rest] = phrase.split(/\s+/);
    if (modalInfinitives.has(verb.toLowerCase())) continue;

    // Drop infinitive -e where the stem has a vowel and a usable ending.
    // Endings such as -kle, -pne and -tre keep the vowel (sykle, åpne, klatre).
    let stem = verb;
    if (/[aeiouyæøå].*e$/i.test(verb) && !/[bcdfgkmptv][lnr]e$/i.test(verb)) {
      stem = verb.slice(0, -1).replace(/mm$/i, match => match[0]);
    }

    const particles = rest.map(word => word.toLowerCase() === 'seg' ? 'deg' : word);
    forms.add([stem, ...particles].join(' '));
  }
  return [...forms];
}
