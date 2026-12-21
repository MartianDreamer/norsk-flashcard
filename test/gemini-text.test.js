import { test } from 'node:test';
import assert from 'node:assert/strict';
import 'fake-indexeddb/auto';
import { firstValueFrom } from 'rxjs';
import { addWord } from '../src/backend/cards.ts';
import { GeminiClient } from '../src/backend/gemini.ts';

test('text analysis sends only matching vocabulary and deduplicates results', async () => {
  await addWord('verb', ['to read', 'å lese', 'leser', 'leste', 'har lest', 'IPA', 'Eg les.\nI read.']);
  await addWord('misc', ['perhaps', 'kanskje', 'adverb', 'Kanskje i morgon.\nMaybe tomorrow.', 'IPA', 'Some note']);
  await addWord('noun', ['boat', 'ein båt', 'båten', 'båtar', 'båtane']);
  const oldFetch = globalThis.fetch;
  const oldLocalStorage = globalThis.localStorage;
  const prompts = [];
  globalThis.localStorage = { getItem: () => 'test-key' };
  globalThis.fetch = async (_url, options) => {
    prompts.push(JSON.parse(options.body).contents[0].parts[0].text);
    const words = [{ category: 'noun', fields: ['book', 'ei bok'] }, { category: 'noun', fields: ['book', 'ei bok'] }, { category: 'verb', fields: ['to read', 'å lese'] }];
    return { ok: true, json: async () => ({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify(words) }] } }] }) };
  };
  try {
    const words = await firstValueFrom(GeminiClient.generateTextWords('Eg leser kanskje. ' + 'hei '.repeat(210) + 'Båten er stor.'));
    assert.deepEqual(words.map(word => word.fields[1]), ['ei bok']);
    assert.ok(prompts.length > 1);
    const existing = prompt => prompt.split('EXISTING VOCABULARY:\n')[1].split('\nPASSAGE:\n')[0];
    assert.match(existing(prompts[0]), /å lese\tto read\tEg les\.\\nI read\./);
    assert.match(existing(prompts[0]), /kanskje\tperhaps\tKanskje i morgon\.\\nMaybe tomorrow\.\tSome note/);
    assert.doesNotMatch(existing(prompts[0]), /båt|leste|IPA/);
    assert.match(existing(prompts.at(-1)), /ein båt\tboat/);
    assert.doesNotMatch(existing(prompts.at(-1)), /å lese|kanskje|båtar/);
    for (const prompt of prompts) {
      assert.match(prompt, /same Norwegian written variety as the passage/);
      assert.doesNotMatch(prompt, /bokmål/i);
    }
  } finally {
    globalThis.fetch = oldFetch;
    globalThis.localStorage = oldLocalStorage;
  }
});

test('unsubscribing aborts the in-flight Gemini request', async () => {
  const oldFetch = globalThis.fetch;
  const oldLocalStorage = globalThis.localStorage;
  let markStarted;
  const started = new Promise(resolve => { markStarted = resolve; });
  let signal;
  globalThis.localStorage = { getItem: () => 'test-key' };
  globalThis.fetch = (_url, options) => {
    signal = options.signal;
    markStarted();
    return new Promise((_resolve, reject) => {
      signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')), { once: true });
    });
  };
  try {
    const subscription = GeminiClient.generateTextWords('Eg les ei bok.').subscribe();
    await started;
    assert.equal(signal.aborted, false);
    subscription.unsubscribe();
    assert.equal(signal.aborted, true);
  } finally {
    globalThis.fetch = oldFetch;
    globalThis.localStorage = oldLocalStorage;
  }
});
