// import { DECK_CACHE_KEY, DECK_CACHE_TTL, shuffleArray_ } from './Config.js';
// import { Storage } from './SheetStorage.js';
// import { FsrsScheduler } from './SpaceRepetition.js';
// import { ArchiveManager } from './ArchiveService.js';

class SettingsStore {
  static parseBool(value) {
    return value === true || String(value).trim().toLowerCase() === 'true';
  }

  static read() {
    const settings = { ...SettingsStore.DEFAULTS };
    const raw = Storage.settings.readRaw();

    for (const [k, v] of Object.entries(raw)) {
      if (SettingsStore.BOOLEAN_KEYS.has(k)) {
        settings[k] = SettingsStore.parseBool(v);
      } else if (k === 'defaultRate' || k === 'speechRate') {
        settings.defaultRate = String(v || '1').trim();
      } else if (k === 'cardLimit') {
        settings.cardLimit = String(v || '10').trim();
      } else if (k === 'animSpeed') {
        const sp = String(v || 'default').trim().toLowerCase();
        settings.animSpeed = SettingsStore.VALID_ANIM_SPEEDS.has(sp) ? sp : 'default';
      } else if (k === 'revealTimer') {
        const rt = String(v || '0').trim();
        settings.revealTimer = SettingsStore.VALID_REVEAL_TIMERS.has(rt) ? rt : '0';
      } else if (k === 'cardFrontMode') {
        const mode = String(v || 'english').trim().toLowerCase();
        settings.cardFrontMode = SettingsStore.VALID_CARD_FRONT_MODES.has(mode) ? mode : 'english';
      } else if (k === 'norskFrontPercent') {
        const pct = String(v || '30').trim();
        settings.norskFrontPercent = SettingsStore.VALID_MIXED_PERCENTS.has(pct) ? pct : '30';
      } else if (k === 'themeMode') {
        const tm = String(v || 'system').trim().toLowerCase();
        settings.themeMode = SettingsStore.VALID_THEME_MODES.has(tm) ? tm : 'system';
      } else if (k === 'readMaxPhraseLen') {
        const mpl = parseInt(String(v || '3').trim(), 10);
        settings.readMaxPhraseLen = (Number.isFinite(mpl) && mpl >= 1 && mpl <= 4) ? String(mpl) : '3';
      }
    }
    return settings;
  }

  static save(newSettings) {
    Storage.settings.writeAll(newSettings);
    Storage.invalidateDeckCache();
    return true;
  }
}

SettingsStore.DEFAULTS = {
  autoSpeak: true,
  browserTts: true,
  swipeEnabled: true,
  swipeSound: true,
  defaultRate: '1',
  cardLimit: '10',
  animSpeed: 'default',
  revealTimer: '0',
  cardFrontMode: 'english',
  norskFrontPercent: '30',
  themeMode: 'system',
  readMaxPhraseLen: '3'
};
SettingsStore.BOOLEAN_KEYS = new Set(['autoSpeak', 'browserTts', 'swipeEnabled', 'swipeSound']);
SettingsStore.VALID_ANIM_SPEEDS = new Set(['fast', 'slow', 'default']);
SettingsStore.VALID_REVEAL_TIMERS = new Set(['0', '5', '10', '15', '20']);
SettingsStore.VALID_CARD_FRONT_MODES = new Set(['english', 'norwegian', 'mixed']);
SettingsStore.VALID_MIXED_PERCENTS = new Set(['30', '50', '70']);
SettingsStore.VALID_THEME_MODES = new Set(['system', 'light', 'dark']);

class DeckService {
  static saveWordSpeechRate(sheetName, rowNum, rate) {
    const cleanRate = rate ? String(rate).trim() : '';
    const defaultRow = FsrsScheduler.formatSuggestionRow(sheetName, rowNum, null);
    Storage.progress.updateSpeechRate(sheetName, rowNum, cleanRate, defaultRow);
    Storage.invalidateDeckCache();
    return true;
  }

  /**
   * Re-hydrates the top cards, refreshes DECK_CACHE_KEY, and returns the settings
   * plus a shuffled slice of `requestedLimit` cards (or the cardLimit setting).
   */
  static rebuildCache(requestedLimit) {
    const settings = SettingsStore.read();
    const limit = Number(requestedLimit) || Number(settings.cardLimit) || 10;
    const bufferSize = Math.max(limit, 50);
    const hydrated = DeckService.hydrateTopCards(bufferSize);

    Storage.cache.set(
      DECK_CACHE_KEY,
      JSON.stringify({
        settings,
        cards: hydrated,
        isFull: hydrated.length < bufferSize
      }),
      DECK_CACHE_TTL
    );

    const cards = shuffleArray_(hydrated.slice(0, limit));
    return { settings, cards };
  }

  static getInitialState() {
    Storage.vocab.ensureInitialized();
    const progressSummary = ArchiveManager.readSummary();

    try {
      const raw = Storage.cache.get(DECK_CACHE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        const lim = Number(parsed?.settings?.cardLimit) || 10;
        if (Array.isArray(parsed?.cards) && parsed.cards.length > 0) {
          const cards = shuffleArray_(parsed.cards.slice(0, lim));
          return { settings: parsed.settings, cards, progressSummary };
        }
      }
    } catch (_) {}

    const { settings, cards } = DeckService.rebuildCache();
    return { settings, cards, progressSummary };
  }

  static getQueue(limit) {
    const targetLimit = Number(limit) || 10;
    try {
      const raw = Storage.cache.get(DECK_CACHE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed?.cards) && (parsed.cards.length >= targetLimit || parsed.isFull)) {
          return shuffleArray_(parsed.cards.slice(0, targetLimit));
        }
      }
    } catch (_) {}

    return DeckService.rebuildCache(targetLimit).cards;
  }

  static hydrateTopCards(maxCount) {
    let records = Storage.progress.listAll();
    if (records.length === 0) {
      FsrsScheduler.syncMissingWords();
      records = Storage.progress.listAll();
    }
    if (records.length === 0) return [];

    const ordered = FsrsScheduler.sortProgressRecords(records).slice(0, maxCount);
    const neededSheets = new Set();
    const pointers = [];

    for (const rec of ordered) {
      const isNew = rec.bucket === 'new' || rec.overdueRatio === 'new';
      const rawRatio = isNew ? NaN : Number(rec.overdueRatio);
      const avgScore = Number.isFinite(rec.avgScore) ? rec.avgScore : 0;
      const rawRate = Number(rec.rate);
      const customRate = (rawRate && Number.isFinite(rawRate) && rawRate > 0) ? rawRate : null;

      let daysSinceVisit = 99999;
      let isOverdue = false;
      if (!isNew && Number.isFinite(rawRatio)) {
        const storedStability = Number(rec.state?.stability) || 0;
        const estStability = storedStability > 0
          ? storedStability
          : (avgScore <= 2 ? 1.0 : (avgScore <= 3 ? 3.0 : 6.0));
        daysSinceVisit = Math.floor(rawRatio * estStability);
        isOverdue = rawRatio >= 1.2;
      }

      neededSheets.add(rec.sheet);
      pointers.push({
        sheet: rec.sheet,
        row: rec.row,
        suggestionRow: rec.storageHint,
        avgScore,
        daysSinceVisit,
        isOverdue,
        customRate
      });
    }

    const fullSheets = Storage.vocab.getFullSheets(neededSheets);
    const rowLookupBySheet = new Map();
    for (const [name, sheetData] of fullSheets.entries()) {
      const byRow = new Map();
      for (const r of sheetData.rows) {
        byRow.set(r.row, r.values);
      }
      rowLookupBySheet.set(name, { headers: sheetData.headers, byRow });
    }

    const result = [];
    for (const ptr of pointers) {
      const sheetInfo = rowLookupBySheet.get(ptr.sheet);
      if (!sheetInfo) continue;
      const row = sheetInfo.byRow.get(ptr.row);
      if (!row) continue;

      const colA = String(row[0] ?? '').trim();
      const colB = String(row[1] ?? '').trim();
      if (!colA && !colB) continue;

      const details = [];
      for (let c = 2; c < sheetInfo.headers.length; c++) {
        const val = String(row[c] ?? '').trim();
        if (val) details.push({ label: sheetInfo.headers[c], value: val });
      }

      result.push({
        sheet: String(ptr.sheet),
        row: Number(ptr.row),
        suggestionRow: Number(ptr.suggestionRow) || 0,
        english: colA,
        norsk: colB,
        avgScore: Number(ptr.avgScore) || 0,
        daysSinceVisit: Number(ptr.daysSinceVisit) || 0,
        isOverdue: Boolean(ptr.isOverdue),
        customRate: ptr.customRate,
        details
      });
    }

    return result;
  }

  /**
   * Applies a batch of ratings directly to the touched progress entries.
   */
  static logBatch(batch, prefetchLimit) {
    if (!batch || batch.length === 0) return { ok: true, nextCards: null };

    return Storage.withLock(() => {
      // Apply in time order so several ratings of one word fold correctly.
      const items = [...batch].sort(
        (a, b) => (Number(a.dttmMs) || 0) - (Number(b.dttmMs) || 0)
      );

      const nowMs = Date.now();
      const existingByKey = Storage.progress.readBatchStates(items);
      const touched = new Map(); // key -> { sheet, row, storageHint, state }

      for (const item of items) {
        const sheetName = String(item.sheet ?? '').trim();
        const rNum = Number(item.row);
        const score = Number(item.score);
        const dttmMs = Number(item.dttmMs) || Date.now();
        const key = `${sheetName}:${rNum}`;

        if (!touched.has(key)) {
          const found = existingByKey.get(key);
          touched.set(key, {
            sheet: sheetName,
            row: rNum,
            storageHint: found ? found.storageHint : 0,
            state: (found && found.state) ? found.state : FsrsScheduler.emptyState()
          });
        }

        const entry = touched.get(key);
        entry.state = FsrsScheduler.applyReview(entry.state, score, dttmMs);
      }

      const updates = [];
      for (const entry of touched.values()) {
        const { cde, gk } = FsrsScheduler.metrics(entry.state, nowMs);
        updates.push({
          sheet: entry.sheet,
          row: entry.row,
          storageHint: entry.storageHint,
          cde,
          gk,
          fullRow: FsrsScheduler.formatSuggestionRow(entry.sheet, entry.row, entry.state, nowMs)
        });
      }

      Storage.progress.writeBatchStates(updates);
      Storage.invalidateDeckCache();

      const nextCards = prefetchLimit
        ? DeckService.rebuildCache(Number(prefetchLimit) || 10).cards
        : null;

      return {
        ok: true,
        nextCards
      };
    });
  }
}
