import type { AchievementData, DailyActivity, DailyChallenge, DailyGoals } from './models.ts';
import { read, type Store, type Stores } from './db.ts';

const WORD_GOALS = [3, 4, 5];
const REVIEW_GOALS = [10, 15, 20];
const DAY_MS = 24 * 60 * 60 * 1000;
const STATISTICS_MONTHS = new Map([['1m', 1], ['3m', 3], ['6m', 6], ['1y', 12]]);

export function normalizeDailyGoals(settings: Record<string, unknown> = {}): DailyGoals {
  const words = Number(settings.dailyWordGoal);
  const reviews = Number(settings.dailyReviewGoal);
  return {
    dailyWordGoal: WORD_GOALS.includes(words) ? words : WORD_GOALS[0],
    dailyReviewGoal: REVIEW_GOALS.includes(reviews) ? reviews : REVIEW_GOALS[0]
  };
}

export function localDay(timestamp = Date.now()) {
  const date = new Date(timestamp);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

// Step through calendar dates in UTC so a daylight saving change cannot skip a day.
const shiftDay = (day: string, offset: number) => new Date(Date.parse(day) + offset * DAY_MS).toISOString().slice(0, 10);

function shiftMonth(day: string, offset: number) {
  const date = new Date(day);
  const originalDay = date.getUTCDate();
  date.setUTCMonth(date.getUTCMonth() + offset + 1, 0);
  date.setUTCDate(Math.min(originalDay, date.getUTCDate()));
  return date.toISOString().slice(0, 10);
}

export function summarizeDailyActivity(activity: DailyActivity[], today: string, range: string | { start: string; end: string } = '1w') {
  const { start, end } = typeof range === 'string' ? {
    start: range === '1w' ? shiftDay(today, -6) : shiftDay(shiftMonth(today, -(STATISTICS_MONTHS.get(range) ?? NaN)), 1),
    end: today
  } : range;
  const days = (Date.parse(end) - Date.parse(start)) / DAY_MS + 1;
  const selected = activity.filter(({ day }) => day >= start && day <= end);
  const mean = (metric: 'added' | 'reviewed') => selected.reduce((total, entry) => total + entry[metric], 0) / days;
  return {
    start, end,
    added: { mean: mean('added') },
    reviewed: { mean: mean('reviewed') }
  };
}

const emptyChallenge = (day: string, goals: DailyGoals): DailyChallenge => ({ day, ...goals, added: 0, reviewed: [], completed: false });
const meetsGoals = (challenge: DailyChallenge) => challenge.added >= challenge.dailyWordGoal &&
  challenge.reviewed.length >= challenge.dailyReviewGoal;

function saveChallenge(store: Store<'dailyChallenges'>, challenge: DailyChallenge) {
  challenge.completed = challenge.completed || meetsGoals(challenge);
  return store.put(challenge);
}

export async function recordDailyActivity(db: Stores<'settings' | 'dailyChallenges'>, day: string,
  { added = 0, reviewed = [] }: { added?: number; reviewed?: Iterable<string> }) {
  const challenge = await db.dailyChallenges.get(day) ??
    emptyChallenge(day, normalizeDailyGoals(await db.settings.get('app')));
  challenge.added += added;
  challenge.reviewed = [...new Set([...challenge.reviewed, ...reviewed])];
  await saveChallenge(db.dailyChallenges, challenge);
}

export async function updateDailyGoals(store: Store<'dailyChallenges'>, day: string, goals: DailyGoals) {
  const challenge = await store.get(day);
  if (challenge && !challenge.completed) {
    await saveChallenge(store, { ...challenge, ...goals });
  }
}

export function getAchievements(): Promise<AchievementData> {
  const today = localDay();
  return read(['settings', 'dailyChallenges'], async db => {
    const history = await db.dailyChallenges.getAll(IDBKeyRange.upperBound(today));
    const goals = normalizeDailyGoals(await db.settings.get('app'));
    const lastChallenge = history.at(-1);
    const challenge = lastChallenge?.day === today ? lastChallenge : emptyChallenge(today, goals);
    const completedDays = new Set(history.filter(entry => entry.completed).map(entry => entry.day));
    const streaks: AchievementData['streaks'] = [];
    for (const day of completedDays) {
      const streak = streaks.at(-1);
      if (streak && shiftDay(streak.end, 1) === day) {
        streak.end = day;
        streak.days++;
      } else {
        streaks.push({ start: day, end: day, days: 1 });
      }
    }
    const latest = streaks.at(-1);
    return {
      today,
      currentStreak: latest && latest.end >= shiftDay(today, -1) ? latest.days : 0,
      longestStreak: streaks.reduce((longest, streak) => Math.max(longest, streak.days), 0),
      streaks,
      activity: history.map(({ day, added, reviewed }) => ({ day, added, reviewed: reviewed.length })),
      challenge: {
        added: challenge.added,
        reviewed: challenge.reviewed.length,
        dailyWordGoal: challenge.dailyWordGoal,
        dailyReviewGoal: challenge.dailyReviewGoal,
        completed: challenge.completed
      },
      recentDays: Array.from({ length: 7 }, (_, index) => {
        const day = shiftDay(today, index - 6);
        return { day, completed: completedDays.has(day) };
      })
    };
  });
}

export function isValidDailyChallenge(value: unknown): value is DailyChallenge {
  const challenge = value as DailyChallenge;
  if (!challenge || typeof challenge.day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(challenge.day)) return false;
  const timestamp = Date.parse(challenge.day);
  return Number.isFinite(timestamp) && shiftDay(challenge.day, 0) === challenge.day &&
    WORD_GOALS.includes(challenge.dailyWordGoal) && REVIEW_GOALS.includes(challenge.dailyReviewGoal) &&
    Number.isSafeInteger(challenge.added) && challenge.added >= 0 &&
    Array.isArray(challenge.reviewed) && challenge.reviewed.every(id => typeof id === 'string' && id.length > 0) &&
    new Set(challenge.reviewed).size === challenge.reviewed.length && challenge.completed === meetsGoals(challenge);
}
