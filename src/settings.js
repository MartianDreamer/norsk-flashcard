import { write } from './db.js';
import { localDay, normalizeDailyGoals, updateDailyGoals } from './achievements.js';

export class SettingsStore {
  static parseBool(value) {
    return value === true || String(value).trim().toLowerCase() === 'true';
  }

  static normalize(raw = {}) {
    const settings = { ...SettingsStore.DEFAULTS, ...normalizeDailyGoals(raw) };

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
      } else if (k === 'readLayout') {
        settings.readLayout = String(v).trim().toLowerCase() === 'paginated' ? 'paginated' : 'continuous';
      } else if (k === 'readFont') {
        const font = String(v).trim().toLowerCase();
        if (SettingsStore.VALID_READ_FONTS.has(font)) settings.readFont = font;
      } else if (k === 'readFontSize') {
        const size = String(v).trim();
        if (SettingsStore.VALID_READ_FONT_SIZES.has(size)) settings.readFontSize = size;
      } else if (k === 'readHoldSpeed') {
        const speed = String(v).trim().toLowerCase();
        settings.readHoldSpeed = SettingsStore.VALID_READ_HOLD_SPEEDS.has(speed) ? speed : 'normal';
      }
    }
    return settings;
  }

  static save(patch) {
    const day = localDay();
    return write(['settings', 'dailyChallenges'], async ({ settings, dailyChallenges }) => {
      const current = await settings.get('app');
      const previousGoals = normalizeDailyGoals(current);
      const next = SettingsStore.normalize({ ...current, ...patch });
      await settings.put(next, 'app');
      if (next.dailyWordGoal !== previousGoals.dailyWordGoal || next.dailyReviewGoal !== previousGoals.dailyReviewGoal) {
        await updateDailyGoals(dailyChallenges, day, normalizeDailyGoals(next));
      }
      return true;
    });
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
  readMaxPhraseLen: '3',
  readHoldSpeed: 'normal',
  readLayout: 'continuous',
  readFont: 'system',
  readFontSize: '17'
};
SettingsStore.BOOLEAN_KEYS = new Set(['autoSpeak', 'browserTts', 'swipeEnabled', 'swipeSound']);
SettingsStore.VALID_ANIM_SPEEDS = new Set(['fast', 'slow', 'default']);
SettingsStore.VALID_REVEAL_TIMERS = new Set(['0', '5', '10', '15', '20']);
SettingsStore.VALID_CARD_FRONT_MODES = new Set(['english', 'norwegian', 'mixed']);
SettingsStore.VALID_MIXED_PERCENTS = new Set(['30', '50', '70']);
SettingsStore.VALID_THEME_MODES = new Set(['system', 'light', 'dark']);
SettingsStore.VALID_READ_HOLD_SPEEDS = new Set(['fast', 'normal', 'slow']);
SettingsStore.VALID_READ_FONTS = new Set(['system', 'serif', 'mono']);
SettingsStore.VALID_READ_FONT_SIZES = new Set(['15', '17', '20', '24']);
