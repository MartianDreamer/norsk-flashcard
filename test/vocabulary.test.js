import { test } from 'node:test';
import assert from 'node:assert/strict';
import 'fake-indexeddb/auto';
import { addWord, readWord, updateWord } from '../src/backend/cards.ts';
import { decodeBackup, encodeBackup, exportData, restoreData } from '../src/backend/backup.ts';
import { FsrsScheduler } from '../src/backend/scheduler.ts';
import { bokmalImperatives } from '../src/backend/imperative.ts';
import { findDuplicatePairs, VocabRepository } from '../src/backend/vocabulary.ts';

const duplicateWord = (sheet, row, values) => ({ sheet, row, values, state: FsrsScheduler.emptyState() });

test('derives Bokmål imperatives from infinitives and verb phrases', () => {
  assert.deepEqual(bokmalImperatives('å skrive / snakke; å komme'), ['skriv', 'snakk', 'kom']);
  assert.deepEqual(bokmalImperatives('å være / å se / å gå'), ['vær', 'se', 'gå']);
  assert.deepEqual(bokmalImperatives('å sykle / åpne / klatre / samle'), ['sykle', 'åpne', 'klatre', 'samle']);
  assert.deepEqual(bokmalImperatives('å passe på / å sette seg'), ['pass på', 'sett deg']);
  assert.deepEqual(bokmalImperatives('å kunne / skulle'), []);
  assert.deepEqual(bokmalImperatives(''), []);
});

test('editing preserves review data, pronunciation settings, and imported fields', async () => {
  const state = { ...FsrsScheduler.emptyState(), reps: 3, avgScore: 2.5 };
  const labels = ['English', 'Infinitive', 'Present', 'Past', 'Present Perfect', 'Pronunciation', 'Example', 'Imperative', 'Extra'];
  await restoreData({
    format: 'norsk-flashkort', version: 1, settings: {}, archives: [], texts: [], choices: [],
    words: [{ sheet: 'verb', row: 2, values: ['write', 'å skrive', 'skriver', 'skrev', 'har skrevet', '', 'Hun skriver.', 'skriv', 'keep'], labels, rate: 0.8, state }]
  });
  assert.throws(() => updateWord('verb', 2, ['', 'å skrive']), /English and Norwegian/);
  const updated = await updateWord('verb', 2, ['to write', 'å skrive', 'skriver', 'skrev', 'har skrevet', '', 'Hun skriver.', 'skriv!', 'keep']);
  const stored = await readWord('verb', 2);
  assert.equal(updated.english, 'to write');
  assert.equal(stored.values[8], 'keep');
  assert.deepEqual(stored.labels, labels);
  assert.deepEqual(stored.state, state);
  assert.equal(stored.rate, 0.8);
  assert.equal((await VocabRepository.lookupWords('Skriv!')).wordMap.skriv[0].key, 'verb:2');
  await assert.rejects(updateWord('verb', 999, ['missing', 'mangler']), /no longer exists/);
});

test('uses explicit verb overrides for reading and keeps imperative forms out of card details', async () => {
  const values = ['to write', 'å skrive', 'skriver', 'skrev', 'har skrevet', '/skriːvə/', 'Hun skriver.'];
  await restoreData({
    format: 'norsk-flashkort', version: 1, settings: {}, archives: [], texts: [], choices: [],
    words: [{ sheet: 'verb', row: 2, values: [...values, 'skriv!'], state: FsrsScheduler.emptyState() }]
  });
  const blank = await addWord('verb', ['to be', 'å være']);
  const unchanged = await addWord('verb', ['to consider', 'å overveie'], { imperative: 'overvei' });
  const equivalent = await addWord('verb', ['to swim or run', 'å svømme / å løpe'], { imperative: 'LØP! / Svøm' });
  const override = await addWord('verb', ['to dare', 'å tørre'], { imperative: 'tør' });
  const backup = await decodeBackup(await encodeBackup(await exportData()));
  await restoreData(backup);

  const { cards, wordMap } = await VocabRepository.lookupWords('Skriv til meg og vær forsiktig. Overvei det. Svøm! Tør å prøve. Tørr.');
  for (const [token, row] of [
    ['skriv', 2], ['vær', blank.row], ['overvei', unchanged.row], ['svøm', equivalent.row], ['tør', override.row]
  ]) {
    assert.deepEqual(wordMap[token], [{ key: `verb:${row}`, matchSource: 'norsk', matchedForm: '' }]);
    assert.equal(cards[`verb:${row}`].details.some(({ label }) => label === 'Imperative'), false);
  }
  assert.equal(Object.hasOwn(wordMap, 'tørr'), false);
  assert.deepEqual(cards['verb:2'].details.slice(-2), [
    { label: 'Pronunciation', value: '/skriːvə/' },
    { label: 'Example', value: 'Hun skriver.' }
  ]);
  const { words } = backup;
  assert.deepEqual(words[0].values, [...values, 'skriv!']);
  assert.deepEqual(words[1].values, ['to be', 'å være', '', '', '', '', '']);
  assert.equal(Object.hasOwn(words[1], 'imperative'), false);
  assert.equal(Object.hasOwn(words[2], 'imperative'), false);
  assert.equal(Object.hasOwn(words[3], 'imperative'), false);
  assert.equal(words[4].imperative, 'tør');
});

test('finds possible duplicate pairs only within a category and updates after deletion', async () => {
  const { deleteWord } = await import('../src/backend/cards.ts');
  const state = FsrsScheduler.emptyState();
  await restoreData({
    format: 'norsk-flashkort', version: 1, settings: {}, archives: [], texts: [], choices: [],
    words: [
      { sheet: 'noun', row: 2, values: ['home', 'et hus'], state },
      { sheet: 'misc', row: 2, values: ['home', 'et hus'], state },
      { sheet: 'noun', row: 3, values: ['home', 'et hus'], state },
      { sheet: 'verb', row: 2, values: ['to run', 'å løpe'], state },
      { sheet: 'verb', row: 3, values: ['to run', 'å løpe'], state }
    ]
  });
  const pairs = await VocabRepository.duplicatePairs();
  assert.equal(pairs.length, 2);
  assert.ok(pairs.every(pair => pair.cards[0].sheet === pair.cards[1].sheet));
  assert.ok(pairs.some(pair => pair.cards.every(card => card.sheet === 'noun')));
  assert.ok(pairs.some(pair => pair.cards.every(card => card.sheet === 'verb')));
  assert.ok(pairs.every(pair => pair.reason));
  await deleteWord('noun', 3);
  assert.equal((await VocabRepository.duplicatePairs()).length, 1);
});

test('ignores category-specific leading markers and sorts exact bilingual matches first', () => {
  const words = [
    duplicateWord('noun', 2, ['the cat', 'en katt']),
    duplicateWord('noun', 3, ['the dog', 'et hund']),
    duplicateWord('noun', 4, ['house', 'en hus']),
    duplicateWord('noun', 5, ['home', 'et hus']),
    duplicateWord('noun', 6, ['home', 'et hus']),
    duplicateWord('noun', 7, ['a suite', 'en suite']),
    duplicateWord('noun', 8, ['the suite', 'ei suite']),
    duplicateWord('noun', 9, ['an hour', 'et time']),
    duplicateWord('noun', 10, ['the hour', 'en time']),
    duplicateWord('misc', 2, ['home', 'et hus']),
    duplicateWord('verb', 2, ['to like', 'å like']),
    duplicateWord('verb', 3, ['to take', 'å take']),
    duplicateWord('adjective', 2, ['ancient', 'mer interessant']),
    duplicateWord('adjective', 3, ['tiny', 'mest interessant'])
  ];

  const pairs = findDuplicatePairs(words);
  assert.equal(pairs[0].reason, 'Exact English and Norwegian match');
  assert.deepEqual(pairs[0].cards.map(card => [card.sheet, card.row]), [['noun', 5], ['noun', 6]]);
  assert.ok(pairs.every(pair => pair.cards[0].sheet === pair.cards[1].sheet));
  assert.ok(pairs.some(pair => pair.reason === 'Norwegian: Same base form' && pair.cards.some(card => card.row === 7) && pair.cards.some(card => card.row === 8)));
  assert.ok(pairs.some(pair => pair.reason === 'Norwegian: Same base form' && pair.cards.some(card => card.row === 9) && pair.cards.some(card => card.row === 10)));
  assert.ok(!pairs.some(pair => pair.cards.some(card => card.row === 2 || card.row === 3) && pair.cards[0].sheet === 'noun'));
  assert.ok(!pairs.some(pair => pair.cards.every(card => card.sheet === 'verb')));
  assert.ok(!pairs.some(pair => pair.cards.every(card => card.sheet === 'adjective')));
});
