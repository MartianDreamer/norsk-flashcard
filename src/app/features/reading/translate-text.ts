import type { Language } from '../../../backend/models';

export function splitTranslationText(text: string): string[] {
  const chunks: string[] = [];
  let remaining = text.trim();
  while (remaining) {
    let end = Math.min(1500, remaining.length);
    if (end < remaining.length) {
      const space = remaining.lastIndexOf(' ', end);
      if (space > end / 2) end = space + 1;
    }
    chunks.push(remaining.slice(0, end).trim());
    remaining = remaining.slice(end).trim();
  }
  return chunks;
}

export function translationLanguages(language: Language): { source: string; target: string; label: string } {
  return language === 'english'
    ? { source: 'en', target: 'no', label: 'Norwegian' }
    : { source: 'no', target: 'en', label: 'English' };
}

export function readTranslationResponse(value: unknown): string {
  if (!Array.isArray(value) || !Array.isArray(value[0])) throw new Error('Google Translate returned an invalid response.');
  const translated = value[0].map((part: unknown) => Array.isArray(part) && typeof part[0] === 'string' ? part[0] : '').join('').trim();
  if (!translated) throw new Error('Google Translate returned an invalid response.');
  return translated;
}

export async function translateText(text: string, language: Language, signal: AbortSignal): Promise<string> {
  const { source, target } = translationLanguages(language);
  const translated: string[] = [];
  for (const chunk of splitTranslationText(text)) {
    const url = new URL('https://translate.googleapis.com/translate_a/single');
    url.search = new URLSearchParams({ client: 'gtx', sl: source, tl: target, dt: 't', q: chunk }).toString();
    const response = await fetch(url, { signal });
    if (!response.ok) throw new Error(`Google Translate returned ${response.status}.`);
    let body: unknown;
    try {
      body = await response.json();
    } catch {
      throw new Error('Google Translate returned an invalid response.');
    }
    translated.push(readTranslationResponse(body));
  }
  return translated.join(' ');
}
