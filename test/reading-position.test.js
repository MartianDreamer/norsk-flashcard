import { test } from 'node:test';
import assert from 'node:assert/strict';
import 'fake-indexeddb/auto';
import { decodeBackup, encodeBackup, exportData, restoreData } from '../src/backend/backup.ts';
import { deleteText, listSavedTexts, saveReadingPosition, saveText, saveTextViewFormat, touchTextVisit, updateTextProgress } from '../src/backend/reading.ts';

test('automatic titles use seven words for plain text and the first Markdown heading', async () => {
  assert.equal((await saveText({ text: 'En to tre fire fem seks sju åtte.' })).item.title,
    'En to tre fire fem seks sju…');
  assert.equal((await saveText({ text: 'Intro before title.\n\n### En **liten** tur\n\nMore.', format: 'markdown' })).item.title,
    'En liten tur');
  assert.equal((await saveText({ text: 'Ingen overskrift men her er mer tekst.', format: 'markdown' })).item.title,
    'Ingen overskrift men her er mer tekst.');
  assert.equal((await saveText({ title: 'My title', text: '## Original heading', format: 'markdown' })).item.title,
    'My title');
});

test('reading positions travel with each saved text through backup and edits', async () => {
  const first = (await saveText({ title: 'First', text: 'en to tre' })).item;
  const second = (await saveText({ title: 'Second', text: 'en to tre' })).item;
  assert.equal(first.readingPosition, 0);
  await saveReadingPosition(first.id, first.text, 4);
  await saveReadingPosition(first.id, first.text, 5, 'markdown');
  await touchTextVisit({ id: first.id, text: first.text, matchedWords: 2 });
  assert.equal((await listSavedTexts()).find(item => item.id === first.id).readingPosition, 4);
  assert.equal((await listSavedTexts()).find(item => item.id === second.id).readingPosition, 0);

  const backup = await decodeBackup(await encodeBackup(await exportData()));
  assert.equal(backup.texts.find(item => item.id === first.id).readingPosition, 4);
  assert.equal(backup.texts.find(item => item.id === first.id).markdownReadingPosition, 5);
  await saveReadingPosition(first.id, first.text, 2);
  await restoreData(backup);
  assert.equal((await listSavedTexts()).find(item => item.id === first.id).readingPosition, 4);
  const renamed = (await saveText({ id: first.id, title: 'Renamed', text: first.text })).item;
  assert.equal(renamed.readingPosition, 4);
  assert.equal(renamed.markdownReadingPosition, 5);
  const edited = (await saveText({ id: first.id, text: 'new text' })).item;
  assert.equal(edited.readingPosition, 0);
  assert.equal(edited.markdownReadingPosition, undefined);
  assert.deepEqual(await saveReadingPosition(first.id, first.text, 4), { ok: false });
  assert.equal((await listSavedTexts()).find(item => item.id === first.id).readingPosition, 0);
  await deleteText(first.id);
  assert.deepEqual(await saveReadingPosition(first.id, 'new text', 1), { ok: false });
  await assert.rejects(async () => saveReadingPosition(second.id, second.text, -1), /Invalid reading position/);
});


test('updating matches preserves visit time and reading position and ignores stale text', async () => {
  const item = (await saveText({ title: 'Progress', text: 'ei bok' })).item;
  await saveReadingPosition(item.id, item.text, 2);
  assert.equal((await updateTextProgress(item.id, item.text, 1, 2)).ok, true);
  const updated = (await listSavedTexts()).find(text => text.id === item.id);
  assert.equal(updated.lastVisitedAtMs, item.lastVisitedAtMs);
  assert.equal(updated.readingPosition, 2);
  assert.equal(updated.matchedWords, 1);
  assert.equal(updated.uniqueWords, 2);
  assert.equal((await updateTextProgress(item.id, 'stale content', 9, 9)).ok, false);
  assert.equal((await listSavedTexts()).find(text => text.id === item.id).matchedWords, 1);
});

test('reading format choice is saved separately for each text', async () => {
  const first = (await saveText({ title: 'Markdown source', text: '# En tekst', format: 'markdown' })).item;
  const second = (await saveText({ title: 'Other text', text: 'Vanlig tekst' })).item;
  assert.deepEqual(await saveTextViewFormat(first.id, first.text, 'plain'), { ok: true });
  assert.deepEqual(await saveTextViewFormat(second.id, second.text, 'markdown'), { ok: true });
  assert.deepEqual(await saveTextViewFormat(first.id, 'stale text', 'markdown'), { ok: false });
  const items = await listSavedTexts();
  assert.equal(items.find(item => item.id === first.id).viewFormat, 'plain');
  assert.equal(items.find(item => item.id === second.id).viewFormat, 'markdown');

  assert.equal((await saveText({ id: first.id, title: 'Renamed', text: first.text, format: 'markdown' })).item.viewFormat, 'plain');
  const backup = await decodeBackup(await encodeBackup(await exportData()));
  await restoreData(backup);
  assert.equal((await listSavedTexts()).find(item => item.id === first.id).viewFormat, 'plain');
  assert.equal((await listSavedTexts()).find(item => item.id === second.id).viewFormat, 'markdown');
});
