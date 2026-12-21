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

test('keeps successful sections and retries only the failed request after 30 seconds', async t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  const oldFetch = globalThis.fetch;
  const oldLocalStorage = globalThis.localStorage;
  const requests = [];
  const partial = [];
  const countdown = [];
  let failed;
  const failureSeen = new Promise(resolve => { failed = resolve; });
  globalThis.localStorage = { getItem: () => 'test-key' };
  globalThis.fetch = async (_url, options) => {
    const prompt = JSON.parse(options.body).contents[0].parts[0].text;
    requests.push(prompt.split('\nPASSAGE:\n')[1]);
    if (requests.length === 2) {
      failed();
      return { ok: false, json: async () => ({ error: { message: 'Temporary error' } }) };
    }
    const word = requests.length === 1 ? { category: 'noun', fields: ['book', 'ei bok'] }
      : { category: 'verb', fields: ['to sing', 'å synge'] };
    return { ok: true, json: async () => ({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify([word]) }] } }] }) };
  };
  try {
    const result = firstValueFrom(GeminiClient.generateTextWords('fugl '.repeat(180), () => {}, words => partial.push(...words), seconds => countdown.push(seconds)));
    await failureSeen;
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(partial.map(word => word.fields[1]), ['ei bok']);
    t.mock.timers.tick(0);
    assert.equal(countdown[0], 30);
    t.mock.timers.tick(29999);
    assert.equal(requests.length, 2);
    t.mock.timers.tick(1);
    const words = await result;
    assert.deepEqual(words.map(word => word.fields[1]), ['ei bok', 'å synge']);
    assert.equal(requests.length, 3);
    assert.equal(requests[1], requests[2]);
  } finally {
    globalThis.fetch = oldFetch;
    globalThis.localStorage = oldLocalStorage;
    t.mock.timers.reset();
  }
});

test('unsubscribing during the retry wait prevents further requests', async t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  const oldFetch = globalThis.fetch;
  const oldLocalStorage = globalThis.localStorage;
  let calls = 0;
  let markFailed;
  const failed = new Promise(resolve => { markFailed = resolve; });
  globalThis.localStorage = { getItem: () => 'test-key' };
  globalThis.fetch = async () => {
    calls++;
    markFailed();
    return { ok: false, json: async () => ({ error: { message: 'Unavailable' } }) };
  };
  try {
    const subscription = GeminiClient.generateTextWords('Ei bok.').subscribe();
    await failed;
    await new Promise(resolve => setImmediate(resolve));
    t.mock.timers.tick(0);
    subscription.unsubscribe();
    t.mock.timers.tick(31000);
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(calls, 1);
  } finally {
    globalThis.fetch = oldFetch;
    globalThis.localStorage = oldLocalStorage;
    t.mock.timers.reset();
  }
});
