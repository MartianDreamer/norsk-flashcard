import { test } from 'node:test';
import assert from 'node:assert/strict';
import 'fake-indexeddb/auto';
import { openDB } from 'idb';
import { addWord } from '../src/backend/cards.ts';
import { getAchievements, summarizeDailyActivity } from '../src/backend/achievements.ts';
import { archiveProgress, getInitialState, logBatch } from '../src/backend/study.ts';
import { decodeBackup, encodeBackup, exportData, restoreData } from '../src/backend/backup.ts';
import { FsrsScheduler } from '../src/backend/scheduler.ts';
import { SettingsStore } from '../src/backend/settings.ts';

test('completes challenges once per local day and preserves streaks through goal changes and backup', async t => {
  const timezone = process.env.TZ;
  t.after(() => {
    if (timezone === undefined) delete process.env.TZ;
    else process.env.TZ = timezone;
  });
  process.env.TZ = 'America/New_York';
  const at = (day, hour = 12, minute = 0) => new Date(2026, 2, day, hour, minute).getTime();
  t.mock.timers.enable({ apis: ['Date'], now: at(7, 23, 58) });
  const previous = await openDB('norsk-flashkort', 2, { upgrade(db) {
    db.createObjectStore('words', { keyPath: ['sheet', 'row'] });
    db.createObjectStore('settings');
    db.createObjectStore('archives', { keyPath: 'sheetName' });
    db.createObjectStore('texts', { keyPath: 'id' });
    db.createObjectStore('choices', { keyPath: 'choiceKey' }).createIndex('updated', 'updatedAtMs');
  } });
  await previous.put('words', { sheet: 'noun', row: 2, values: ['city', 'by'], state: FsrsScheduler.emptyState() });
  previous.close();
  assert.equal((await getInitialState()).cards[0].norsk, 'by');
  assert.equal((await getAchievements()).challenge.added, 0);

  const rows = Array.from({ length: 20 }, (_, index) => index + 2);
  const reviews = (cards, dttmMs = Date.now()) => cards.map(row => ({ sheet: 'noun', row, score: 3, dttmMs }));
  await restoreData({
    format: 'norsk-flashkort', version: 1,
    words: rows.map(row => ({ sheet: 'noun', row, values: [`Word ${row}`, `Ord ${row}`], state: FsrsScheduler.emptyState() })),
    archives: [], texts: [], choices: [], settings: {}
  });
  let achievements = await getAchievements();
  assert.equal(achievements.today, '2026-03-07');
  assert.deepEqual(achievements.challenge, { added: 0, reviewed: 0, dailyWordGoal: 3, dailyReviewGoal: 10, completed: false });

  await Promise.all(['one', 'two', 'three'].map(word => addWord('misc', [word, word])));
  await logBatch(reviews([...rows.slice(0, 9), rows[0]]));
  await assert.rejects(logBatch(reviews([rows[9], 999])), /no longer exists/);
  assert.deepEqual((await getAchievements()).challenge, { added: 3, reviewed: 9, dailyWordGoal: 3, dailyReviewGoal: 10, completed: false });

  t.mock.timers.setTime(at(8, 0, 1));
  await SettingsStore.save({ dailyWordGoal: 5, dailyReviewGoal: 20 });
  await logBatch(reviews([rows[9]], at(7, 23, 59)));
  achievements = await getAchievements();
  assert.equal(achievements.currentStreak, 1);
  assert.equal(achievements.challenge.reviewed, 0);
  assert.equal(achievements.challenge.dailyReviewGoal, 20);

  t.mock.timers.setTime(at(8));
  await Promise.all(['four', 'five', 'six', 'seven', 'eight'].map(word => addWord('misc', [word, word])));
  await logBatch(reviews(rows.slice(0, 15)));
  assert.equal((await getAchievements()).challenge.completed, false);
  await SettingsStore.save({ dailyReviewGoal: 15 });
  await SettingsStore.save({ dailyWordGoal: 4, dailyReviewGoal: 20 });
  achievements = await getAchievements();
  assert.deepEqual(achievements.challenge, { added: 5, reviewed: 15, dailyWordGoal: 5, dailyReviewGoal: 15, completed: true });
  assert.equal(achievements.currentStreak, 2);

  await archiveProgress('Practice');
  const backup = await decodeBackup(await encodeBackup(await exportData()));
  await restoreData(backup);
  t.mock.timers.setTime(at(9));
  achievements = await getAchievements();
  assert.equal(achievements.currentStreak, 2);
  assert.equal(achievements.longestStreak, 2);
  assert.deepEqual(achievements.challenge, { added: 0, reviewed: 0, dailyWordGoal: 4, dailyReviewGoal: 20, completed: false });
  await addWord('misc', ['nine', 'nine']);
  await logBatch(reviews(rows.slice(0, 2)));

  t.mock.timers.setTime(at(10));
  achievements = await getAchievements();
  assert.equal(achievements.currentStreak, 0);
  assert.equal(achievements.longestStreak, 2);
  assert.deepEqual(achievements.recentDays.filter(day => day.completed).map(day => day.day), ['2026-03-07', '2026-03-08']);
  assert.deepEqual(achievements.streaks, [{ start: '2026-03-07', end: '2026-03-08', days: 2 }]);
  assert.deepEqual(achievements.activity, [
    { day: '2026-03-07', added: 3, reviewed: 10 },
    { day: '2026-03-08', added: 5, reviewed: 15 },
    { day: '2026-03-09', added: 1, reviewed: 2 }
  ]);
  assert.deepEqual(summarizeDailyActivity(achievements.activity, achievements.today), {
    start: '2026-03-04', end: '2026-03-10',
    added: { mean: 9 / 7 },
    reviewed: { mean: 27 / 7 }
  });
});

test('groups consecutive completed days across months and starts a new streak after a gap', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date(2026, 4, 5, 12) });
  const reviewed = Array.from({ length: 10 }, (_, index) => `noun:${index + 2}`);
  const days = ['2026-04-29', '2026-04-30', '2026-05-01', '2026-05-03', '2026-05-04'];
  await restoreData({
    format: 'norsk-flashkort', version: 1, words: [], settings: {}, archives: [], texts: [], choices: [],
    dailyChallenges: days.map(day => ({ day, completed: true, added: 3, reviewed, dailyWordGoal: 3, dailyReviewGoal: 10 }))
  });
  const achievements = await getAchievements();
  assert.equal(achievements.currentStreak, 2);
  assert.equal(achievements.longestStreak, 3);
  assert.deepEqual(achievements.streaks, [
    { start: '2026-04-29', end: '2026-05-01', days: 3 },
    { start: '2026-05-03', end: '2026-05-04', days: 2 }
  ]);
});

test('uses inclusive dates and counts days without activity in both daily metrics', () => {
  const today = '2026-03-31';
  const activity = [
    { day: '2026-02-28', added: 20, reviewed: 20 },
    { day: '2026-03-29', added: 3, reviewed: 10 },
    { day: today, added: 1, reviewed: 2 },
    { day: '2026-04-01', added: 7, reviewed: 15 }
  ];
  assert.deepEqual(summarizeDailyActivity(activity, today, { start: '2026-03-28', end: today }), {
    start: '2026-03-28', end: today,
    added: { mean: 1 }, reviewed: { mean: 3 }
  });
  assert.deepEqual(summarizeDailyActivity(activity, today, { start: today, end: today }), {
    start: today, end: today,
    added: { mean: 1 }, reviewed: { mean: 2 }
  });
  assert.deepEqual(summarizeDailyActivity(activity, today, '1m'), {
    start: '2026-03-01', end: today,
    added: { mean: 4 / 31 }, reviewed: { mean: 12 / 31 }
  });
  for (const [range, start, days] of [
    ['3m', '2026-01-01', 90], ['6m', '2025-10-01', 182], ['1y', '2025-04-01', 365]
  ]) {
    assert.deepEqual(summarizeDailyActivity(activity, today, range), {
      start, end: today,
      added: { mean: 24 / days },
      reviewed: { mean: 32 / days }
    });
  }
  assert.deepEqual(summarizeDailyActivity([], '2024-02-29', '1y'), {
    start: '2023-03-01', end: '2024-02-29',
    added: { mean: 0 }, reviewed: { mean: 0 }
  });
});
