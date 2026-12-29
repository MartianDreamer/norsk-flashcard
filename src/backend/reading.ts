import type { ReadingFormat, SavedText, WordChoice } from './models.ts';
import { read, write } from './db.ts';

const count = (n: unknown) => Math.max(0, Math.floor(Number(n) || 0));

export function defaultTitle(text: string) {
  const words = text.trim().split(/\s+/);
  return words.slice(0, 7).join(' ') + (words.length > 7 ? '…' : '');
}

export function listSavedTexts() {
  return read(['texts'], async ({ texts }) => {
    const items = await texts.getAll();
    return items.sort((a, b) => b.lastVisitedAtMs - a.lastVisitedAtMs || b.createdAtMs - a.createdAtMs);
  });
}

export async function saveText(payload: { id?: string; text: string; title?: string; format?: 'markdown'; matchedWords?: number; uniqueWords?: number }) {
  const text = String(payload.text ?? '');
  if (!text.trim()) throw new Error('Cannot save an empty text.');
  const suppliedTitle = String(payload.title ?? '').replace(/\s+/g, ' ').trim();
  const headingTitle = !suppliedTitle && payload.format === 'markdown'
    ? (await import('./markdown.ts')).firstMarkdownHeading(text)?.title : undefined;
  return write(['texts'], async ({ texts }) => {
    const existing = payload.id ? await texts.get(payload.id) : undefined;
    if (payload.id && !existing) throw new Error('This saved text is no longer available.');
    const now = Date.now();
    const item = {
      id: existing?.id ?? 'rd_' + crypto.randomUUID(),
      text,
      ...(payload.format === 'markdown' ? { format: 'markdown' as const } : {}),
      ...(existing?.viewFormat ? { viewFormat: existing.viewFormat } : {}),
      title: suppliedTitle || headingTitle || defaultTitle(text),
      createdAtMs: existing?.createdAtMs ?? now,
      lastVisitedAtMs: existing?.lastVisitedAtMs ?? now,
      matchedWords: count(payload.matchedWords),
      uniqueWords: count(payload.uniqueWords),
      readingPosition: existing?.text === text ? count(existing.readingPosition) : 0,
      ...(existing?.text === text && existing.markdownReadingPosition !== undefined
        ? { markdownReadingPosition: count(existing.markdownReadingPosition) } : {})
    };
    await texts.put(item);
    return { ok: true, item };
  });
}

export function saveTextViewFormat(id: string, text: string, viewFormat: ReadingFormat) {
  return write(['texts'], async ({ texts }) => {
    const item = await texts.get(id);
    if (!item || item.text !== text) return { ok: false };
    item.viewFormat = viewFormat;
    await texts.put(item);
    return { ok: true };
  });
}

export function saveReadingPosition(id: string, text: string, position: number, format: ReadingFormat = 'plain') {
  if (!Number.isSafeInteger(position) || position < 0) throw new Error('Invalid reading position.');
  return write(['texts'], async ({ texts }) => {
    const item = await texts.get(id);
    if (!item || item.text !== text) return { ok: false };
    item[format === 'markdown' ? 'markdownReadingPosition' : 'readingPosition'] = position;
    await texts.put(item);
    return { ok: true };
  });
}

export function updateTextProgress(id: string, text: string, matchedWords: number, uniqueWords: number) {
  return write(['texts'], async ({ texts }) => {
    const item = await texts.get(id);
    if (!item || item.text !== text) return { ok: false, matchedWords: 0, uniqueWords: 0 };
    item.matchedWords = count(matchedWords);
    item.uniqueWords = count(uniqueWords);
    await texts.put(item);
    return { ok: true, matchedWords: item.matchedWords, uniqueWords: item.uniqueWords };
  });
}

export function touchTextVisit({ id, text, matchedWords, uniqueWords }: Pick<SavedText, 'id'> & Partial<Pick<SavedText, 'text' | 'matchedWords' | 'uniqueWords'>>) {
  return write(['texts'], async ({ texts }) => {
    const item = id && await texts.get(id);
    if (!item || (text !== undefined && item.text !== text)) return { ok: false };
    item.lastVisitedAtMs = Date.now();
    item.matchedWords = count(matchedWords ?? item.matchedWords);
    item.uniqueWords = count(uniqueWords ?? item.uniqueWords);
    await texts.put(item);
    return { ok: true, id, lastVisitedAtMs: item.lastVisitedAtMs,
      matchedWords: item.matchedWords, uniqueWords: item.uniqueWords };
  });
}

export function deleteText(id: string) {
  return write(['texts'], async ({ texts }) => {
    if (!id || !await texts.getKey(id)) return { ok: false };
    await texts.delete(id);
    return { ok: true, id };
  });
}

export function getWordChoicesForText(hash: string) {
  return read(['choices'], async ({ choices }) => {
    const prefix = String(hash) + ':';
    const items = await choices.getAll(IDBKeyRange.bound(prefix, prefix + '\uffff'));
    return Object.fromEntries(items.map(item => [item.choiceKey, item.cardKey]));
  });
}

export function removeWordLink(choiceKey: string) {
  return write(['choices'], async ({ choices }) => {
    const choice = await choices.get(choiceKey);
    if (choice?.cardKey.startsWith('link:')) await choices.delete(choiceKey);
  });
}

export function saveWordChoice({ choiceKey, cardKey }: Pick<WordChoice, 'choiceKey' | 'cardKey'>, removeKeys: string[] = []) {
  return write(['choices'], async ({ choices }) => {
    if (!choiceKey || !cardKey) return { ok: false };
    await Promise.all(removeKeys.map(key => choices.delete(key)));
    await choices.put({ choiceKey, cardKey, updatedAtMs: Date.now() });
    const excess = await choices.count() - 5000;
    if (excess > 0) {
      const oldest = await choices.index('updated').getAllKeys(null, excess);
      await Promise.all(oldest.map(key => choices.delete(key)));
    }
    return { ok: true };
  });
}
