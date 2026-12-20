import { test } from 'node:test';
import assert from 'node:assert/strict';
import 'fake-indexeddb/auto';
import { openDB } from 'idb';
import { FsrsScheduler } from '../src/backend/scheduler.ts';
import { getInitialState, logBatch, archiveProgress, restoreProgressArchive } from '../src/backend/study.ts';
import { exportData, restoreData } from '../src/backend/backup.ts';
import { VocabRepository } from '../src/backend/vocabulary.ts';

test('resets legacy progress, schedules FSRS reviews, and preserves new backups', async () => {
  const legacy = await openDB('norsk-flashkort', 1, { upgrade(db) {
    db.createObjectStore('words', { keyPath: ['sheet', 'row'] });
    db.createObjectStore('settings');
    db.createObjectStore('archives', { keyPath: 'sheetName' });
    db.createObjectStore('texts', { keyPath: 'id' });
    db.createObjectStore('choices', { keyPath: 'choiceKey' }).createIndex('updated', 'updatedAtMs');
  }});
  await legacy.put('words', { sheet: 'noun', row: 2, values: ['city', 'by'], state: { reps: 8 } });
  await legacy.put('archives', { sheetName: 'archive_old', entries: [] });
  legacy.close();
  const initial = await getInitialState();
  assert.equal(initial.progressSummary.activeReviews, 0);
  assert.equal(initial.progressSummary.archives.length, 0);
  assert.equal((await VocabRepository.lookupWords('by')).cards['noun:2'].lastScore, 0);
  const now = Date.now();
  const firstReview = await logBatch([{ sheet: 'noun', row: 2, score: 3, dttmMs: now }]);
  assert.equal(firstReview.reviewedCards[0].avgScore, 3);
  const data = await exportData();
  assert.equal(data.words[0].state.card.reps, 1);
  assert.ok(new Date(data.words[0].state.card.dueAt).getTime() > now);
  await restoreData(JSON.parse(JSON.stringify(data)));
  const secondReview = await logBatch([{ sheet: 'noun', row: 2, score: 1, dttmMs: now + 1000 }]);
  assert.equal(secondReview.reviewedCards[0].avgScore, 2.3);
  assert.equal((await exportData()).words[0].state.reps, 2);
  assert.equal((await VocabRepository.lookupWords('by')).cards['noun:2'].lastScore, 1);
  const archive = await archiveProgress('test');
  assert.equal((await VocabRepository.lookupWords('by')).cards['noun:2'].lastScore, 0);
  await restoreProgressArchive(archive.archiveName, 'replace');
  assert.equal((await exportData()).words[0].state.reps, 2);
});

test('prioritizes due cards and new cards, and allows studying ahead', async () => {
  await FsrsScheduler.prepare();
  const now = Date.now();
  const reviewed = FsrsScheduler.applyReview(FsrsScheduler.emptyState(), 3, now);
  const due = { state: { ...reviewed, card: { ...reviewed.card, dueAt: new Date(now - 1000) } } };
  const fresh = { state: FsrsScheduler.emptyState() };
  const ahead = { state: reviewed };
  assert.deepEqual(FsrsScheduler.order([ahead, fresh, due], 10, now), [due, fresh]);
  assert.deepEqual(FsrsScheduler.order([ahead], 10, now), [ahead]);
});
