import { test } from 'node:test';
import assert from 'node:assert/strict';
import 'fake-indexeddb/auto';
import { prepareTextBatches } from '../src/backend/gemini.ts';

test('linked occurrence is considered matched without marking other occurrences', () => {
  const text = 'Hunden sover. Hunden våkner.';
  const batches = prepareTextBatches(text, {}, new Set([0]));
  assert.deepEqual(JSON.parse(batches[0].input), [
    { sentence: 'Hunden sover.', known: ['hunden'] },
    { sentence: 'Hunden våkner.', known: [] }
  ]);
});


test('linked words are included in known words for the AI prompt', async () => {
  const { addWord } = await import('../src/backend/cards.ts');
  const { saveWordChoice } = await import('../src/backend/reading.ts');
  const { hashText } = await import('../src/backend/passage.ts');
  const { GeminiClient } = await import('../src/backend/gemini.ts');
  const { firstValueFrom } = await import('rxjs');
  const text = '  Kattens sover.';
  const card = await addWord('noun', ['cat', 'en katt', 'katten', 'katter', 'kattene']);
  await saveWordChoice({ choiceKey: `${hashText(text)}:1:kattens`, cardKey: `link:noun:${card.row}` });
  const oldFetch = globalThis.fetch, oldStorage = globalThis.localStorage;
  let prompt = '';
  globalThis.localStorage = { getItem: () => 'test-key' };
  globalThis.fetch = async (_url, options) => {
    prompt = JSON.parse(options.body).contents[0].parts[0].text;
    return { ok: true, json: async () => ({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: '[]' }] } }] }) };
  };
  try {
    await firstValueFrom(GeminiClient.generateTextWords(text));
    const input = JSON.parse(prompt.split('\nINPUT:\n')[1]);
    assert.deepEqual(input, [{ sentence: text.trim(), known: ['kattens'] }]);
  } finally { globalThis.fetch = oldFetch; globalThis.localStorage = oldStorage; }
});
