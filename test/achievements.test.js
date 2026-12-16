import { test } from 'node:test';
import assert from 'node:assert/strict';
import 'fake-indexeddb/auto';
import { openDB } from 'idb';
import { addWord } from '../src/cards.js';
import { getAchievements } from '../src/achievements.js';
import { archiveProgress, getInitialState, logBatch } from '../src/study.js';
import { decodeBackup, encodeBackup, exportData, restoreData } from '../src/backup.js';
import { FsrsScheduler } from '../src/scheduler.js';
import { SettingsStore } from '../src/settings.js';

test('completes challenges once per local day and preserves streaks through goal changes and backup', async t => {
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

  t.mock.timers.setTime(at(10));
  achievements = await getAchievements();
  assert.equal(achievements.currentStreak, 0);
  assert.equal(achievements.longestStreak, 2);
  assert.deepEqual(achievements.recentDays.filter(day => day.completed).map(day => day.day), ['2026-03-07', '2026-03-08']);
  assert.deepEqual(achievements.streaks, [{ start: '2026-03-07', end: '2026-03-08', days: 2 }]);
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
