import { test } from 'node:test';
import assert from 'node:assert/strict';
import { workbookData } from '../src/backend/backup.ts';

test('imports compatible sheets and skips incompatible ones independently', () => {
  const data = workbookData([
    { sheet: 'noun', data: [['English', 'Indefinite Singular'], ['city', 'by']] },
    { sheet: 'verb', data: [['unrelated', 'columns'], ['x', 'y']] },
    { sheet: 'settings', data: [['key', 'value'], ['cardLimit', 7]] },
    { sheet: 'read_texts', data: [['id', 'title', 'text'], ['t1', 'Title', 'Text']] },
    { sheet: 'read_word_choices', data: [['choiceKey', 'cardKey', 'updatedAtMs'], ['choice1', 'noun:2', 12]] },
    { sheet: 'suggestion', data: [['sheet', 'row', 'reps'], ['noun', 2, 10]] },
    { sheet: 'archive_old', data: [['sheet', 'row'], ['noun', 2]] }
  ]);
  assert.deepEqual(data.words.map(word => word.sheet), ['noun']);
  assert.equal(data.words[0].state.reps, 0);
  assert.equal(data.settings.cardLimit, 7);
  assert.equal(data.texts[0].text, 'Text');
  assert.deepEqual(data.choices, [{ choiceKey: 'choice1', cardKey: 'noun:2', updatedAtMs: 12 }]);
  assert.deepEqual(data.archives, []);
});

test('rejects workbooks without compatible sheets and skips sheets with duplicate keys', () => {
  assert.throws(() => workbookData([{ sheet: 'noun', data: [['wrong', 'header']] }]), /no compatible sheets/);
  const data = workbookData([
    { sheet: 'settings', data: [['key', 'value'], ['cardLimit', 7]] },
    { sheet: 'read_texts', data: [['id', 'title', 'text'], ['x', 'A', 'one'], ['x', 'B', 'two']] }
  ]);
  assert.deepEqual(data.texts, []);
});

test('compressed JSONL backups round-trip every data type and reject incomplete files', async () => {
  const { encodeBackup, decodeBackup } = await import('../src/backend/backup.ts');
  const original = {
    format: 'norsk-flashkort', version: 1,
    words: [{ sheet: 'noun', row: 2, values: ['city', 'by'], state: { reps: 0 } }],
    settings: { cardLimit: '10' },
    archives: [{ sheetName: 'archive_test', entries: [] }],
    texts: [{ id: 't1', text: 'Hei!\nGod dag' }],
    choices: [{ choiceKey: 'a', cardKey: 'noun:2' }]
  };
  const blob = await encodeBackup(original);
  assert.deepEqual(await decodeBackup(blob), original);
  const bytes = new Uint8Array(await blob.arrayBuffer());
  await assert.rejects(decodeBackup(new Blob([bytes.slice(0, -8)])));
  const raw = [
    JSON.stringify({ type: 'metadata', format: 'norsk-flashkort-jsonl', version: 1, counts: { words: 1, archives: 0, texts: 0, choices: 0 } }),
    JSON.stringify({ type: 'settings', data: {} })
  ].join('\n');
  const zipped = new Blob([raw]).stream().pipeThrough(new CompressionStream('gzip'));
  await assert.rejects(decodeBackup(await new Response(zipped).blob()), /Incomplete backup/);
});
