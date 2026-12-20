import { test } from 'node:test';
import assert from 'node:assert/strict';
import 'fake-indexeddb/auto';
import { decodeBackup, encodeBackup, exportData, restoreData } from '../src/backend/backup.ts';
import { deleteText, listSavedTexts, saveReadingPosition, saveText, touchTextVisit } from '../src/backend/reading.ts';

test('reading positions travel with each saved text through backup and edits', async () => {
  const first = (await saveText({ title: 'First', text: 'en to tre' })).item;
  const second = (await saveText({ title: 'Second', text: 'en to tre' })).item;
  assert.equal(first.readingPosition, 0);
  await saveReadingPosition(first.id, first.text, 4);
  await touchTextVisit({ id: first.id, text: first.text, matchedWords: 2 });
  assert.equal((await listSavedTexts()).find(item => item.id === first.id).readingPosition, 4);
  assert.equal((await listSavedTexts()).find(item => item.id === second.id).readingPosition, 0);

  const backup = await decodeBackup(await encodeBackup(await exportData()));
  assert.equal(backup.texts.find(item => item.id === first.id).readingPosition, 4);
  await saveReadingPosition(first.id, first.text, 2);
  await restoreData(backup);
  assert.equal((await listSavedTexts()).find(item => item.id === first.id).readingPosition, 4);
  assert.equal((await saveText({ id: first.id, title: 'Renamed', text: first.text })).item.readingPosition, 4);
  assert.equal((await saveText({ id: first.id, text: 'new text' })).item.readingPosition, 0);
  assert.deepEqual(await saveReadingPosition(first.id, first.text, 4), { ok: false });
  assert.equal((await listSavedTexts()).find(item => item.id === first.id).readingPosition, 0);
  await deleteText(first.id);
  assert.deepEqual(await saveReadingPosition(first.id, 'new text', 1), { ok: false });
  await assert.rejects(async () => saveReadingPosition(second.id, second.text, -1), /Invalid reading position/);
});
