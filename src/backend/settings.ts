import type { Settings } from './models.ts';
import { write } from './db.ts';
import { localDay, normalizeDailyGoals, updateDailyGoals } from './achievements.ts';

export class SettingsStore {
  static parseBool(value: unknown) {
    return value === true || String(value).trim().toLowerCase() === 'true';
  }

  static normalize(raw: Record<string, unknown> = {}): Settings {
    const settings = { ...SettingsStore.DEFAULTS, ...normalizeDailyGoals(raw) };

    for (const [k, v] of Object.entries(raw)) {
      if (k === 'autoSpeak' || k === 'browserTts' || k === 'swipeEnabled' || k === 'swipeSound') {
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
      } else if (k === 'norskFrontPercent') {
        const pct = String(v ?? '0').trim();
        settings.norskFrontPercent = SettingsStore.VALID_FRONT_PERCENTS.has(pct) ? pct : '0';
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
    if (Object.hasOwn(raw, 'cardFrontMode')) {
      const mode = String(raw.cardFrontMode).trim().toLowerCase();
      settings.norskFrontPercent = mode === 'norwegian' ? '100' : mode === 'mixed' ? '50' : '0';
    }
    return settings;
  }

  static save(patch: Partial<Settings>) {
    const day = localDay();
    return write(['settings', 'dailyChallenges'], async ({ settings, dailyChallenges }) => {
      const current = await settings.get('app');
      const previousGoals = normalizeDailyGoals(current);
      const next = SettingsStore.normalize({ ...SettingsStore.normalize(current), ...patch });
      await settings.put(next, 'app');
      if (next.dailyWordGoal !== previousGoals.dailyWordGoal || next.dailyReviewGoal !== previousGoals.dailyReviewGoal) {
        await updateDailyGoals(dailyChallenges, day, normalizeDailyGoals(next));
      }
      return true;
    });
  }

  private static readonly DEFAULTS = {
    autoSpeak: true,
    browserTts: true,
    swipeEnabled: true,
    swipeSound: true,
    defaultRate: '1',
    cardLimit: '10',
    animSpeed: 'default',
    revealTimer: '0',
    norskFrontPercent: '0',
    themeMode: 'system',
    readMaxPhraseLen: '3',
    readHoldSpeed: 'normal',
    readLayout: 'continuous',
    readFont: 'system',
    readFontSize: '17'
  };
  private static readonly VALID_ANIM_SPEEDS = new Set(['fast', 'slow', 'default']);
  private static readonly VALID_REVEAL_TIMERS = new Set(['0', '5', '10', '15', '20']);
  private static readonly VALID_FRONT_PERCENTS = new Set(['0', '30', '50', '70', '100']);
  private static readonly VALID_THEME_MODES = new Set(['system', 'light', 'dark']);
  private static readonly VALID_READ_HOLD_SPEEDS = new Set(['fast', 'normal', 'slow']);
  private static readonly VALID_READ_FONTS = new Set(['system', 'serif', 'mono']);
  private static readonly VALID_READ_FONT_SIZES = new Set(['15', '17', '20', '24']);
}
