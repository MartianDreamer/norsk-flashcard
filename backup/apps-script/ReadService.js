// import { READ_WORD_CHOICES_MAX_ROWS } from './Config.js';
// import { Storage } from './SheetStorage.js';

const READ_TITLE_DEFAULT_WORDS = 7;
const READ_CELL_MAX_CHARS = 49000;

class ReadService {
  static buildDefaultTitle(text, maxWords = READ_TITLE_DEFAULT_WORDS) {
    const cleaned = String(text ?? '').replace(/\s+/g, ' ').trim();
    if (!cleaned) return 'Untitled text';
    const parts = cleaned.split(' ');
    if (parts.length <= maxWords) return cleaned;
    return `${parts.slice(0, maxWords).join(' ')}…`;
  }

  static normalizeTextItem(item) {
    return {
      id: item.id,
      title: item.title || ReadService.buildDefaultTitle(item.text),
      text: item.text,
      createdAtMs: item.createdAtMs,
      lastVisitedAtMs: item.lastVisitedAtMs || item.createdAtMs,
      matchedWords: Math.max(0, Math.floor(Number(item.matchedWords) || 0)),
      uniqueWords: Math.max(0, Math.floor(Number(item.uniqueWords) || 0))
    };
  }

  static listSavedTexts() {
    const items = Storage.readTexts.listAll().map((item) => ReadService.normalizeTextItem(item));
    items.sort((a, b) => (b.lastVisitedAtMs - a.lastVisitedAtMs) || (b.createdAtMs - a.createdAtMs));
    return items;
  }

  static saveText(payload) {
    const rawText = String(payload?.text ?? '').trim();
    if (!rawText) {
      throw new Error('Cannot save an empty text.');
    }
    const safeText = rawText.length > READ_CELL_MAX_CHARS
      ? rawText.slice(0, READ_CELL_MAX_CHARS)
      : rawText;

    const requestedId = String(payload?.id ?? '').trim();
    const requestedTitle = String(payload?.title ?? '').replace(/\s+/g, ' ').trim();
    const title = requestedTitle || ReadService.buildDefaultTitle(safeText);
    const matchedWords = Math.max(0, Math.floor(Number(payload?.matchedWords) || 0));
    const uniqueWords = Math.max(0, Math.floor(Number(payload?.uniqueWords) || 0));
    const now = Date.now();

    return Storage.withLock(() => {
      const saved = Storage.readTexts.upsert({
        id: requestedId,
        title,
        text: safeText,
        now,
        matchedWords,
        uniqueWords
      });
      return {
        ok: true,
        item: ReadService.normalizeTextItem(saved)
      };
    });
  }

  static touchTextVisit(payload) {
    const id = String(payload?.id ?? '').trim();
    if (!id) return { ok: false };

    const hasMatched = payload?.matchedWords !== undefined && payload?.matchedWords !== null;
    const hasUnique = payload?.uniqueWords !== undefined && payload?.uniqueWords !== null;
    const matchedWords = hasMatched ? Math.max(0, Math.floor(Number(payload.matchedWords) || 0)) : null;
    const uniqueWords = hasUnique ? Math.max(0, Math.floor(Number(payload.uniqueWords) || 0)) : null;
    const now = Date.now();

    return Storage.withLock(() =>
      Storage.readTexts.updateVisit(id, { now, matchedWords, uniqueWords })
    );
  }

  static deleteText(id) {
    const targetId = String(id ?? '').trim();
    if (!targetId) return { ok: false };

    return Storage.withLock(() => Storage.readTexts.remove(targetId));
  }

  /** Returns { [choiceKey]: cardKey } for every saved word choice in one paragraph (identified by its text hash). */
  static getWordChoicesForText(textHash) {
    const prefix = `${String(textHash ?? '').trim()}:`;
    if (prefix === ':') return {};
    return Storage.readChoices.getByPrefix(prefix);
  }

  /**
   * Upserts one word choice. Rows are kept in recency order (oldest at the top),
   * and the oldest rows are pruned once storage exceeds READ_WORD_CHOICES_MAX_ROWS.
   */
  static saveWordChoice(payload) {
    const choiceKey = String(payload?.choiceKey ?? '').trim();
    const cardKey = String(payload?.cardKey ?? '').trim();
    if (!choiceKey || !cardKey) return { ok: false };
    const now = Date.now();

    return Storage.withLock(() =>
      Storage.readChoices.upsert(choiceKey, cardKey, now, READ_WORD_CHOICES_MAX_ROWS)
    );
  }
}
