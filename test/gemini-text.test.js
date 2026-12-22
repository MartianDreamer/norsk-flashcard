import { test } from 'node:test';
import assert from 'node:assert/strict';
import 'fake-indexeddb/auto';
import { firstValueFrom } from 'rxjs';
import { addWord } from '../src/backend/cards.ts';
import { GeminiClient, prepareTextBatches } from '../src/backend/gemini.ts';

test('Gemini translates with the saved key and requests translation only', async () => {
  const oldFetch = globalThis.fetch;
  const oldLocalStorage = globalThis.localStorage;
  let request;
  globalThis.localStorage = { getItem: () => 'test-key' };
  globalThis.fetch = async (_url, options) => {
    request = options;
    return { ok: true, json: async () => ({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify({ translation: 'I live in a city.' }) }] } }] }) };
  };
  try {
    const result = await GeminiClient.translate('Jeg bor i en by.', 'norsk', new AbortController().signal);
    assert.equal(result, 'I live in a city.');
    assert.equal(request.headers['x-goog-api-key'], 'test-key');
    const prompt = JSON.parse(request.body).contents[0].parts[0].text;
    assert.match(prompt, /Norwegian Bokmål text into English/);
    assert.match(prompt, /Jeg bor i en by\./);
  } finally {
    globalThis.fetch = oldFetch;
    globalThis.localStorage = oldLocalStorage;
  }
});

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
    const words = await firstValueFrom(GeminiClient.generateTextWords('Eg leser kanskje. Båten er stor.'));
    assert.deepEqual(words.map(word => word.fields[1]), ['ei bok', 'å lese']);
    assert.ok(prompts.length);
    assert.match(prompts[0], /known list contains matched words/);
    assert.match(prompts[0], /leser/);
    assert.doesNotMatch(prompts[0], /Some note/);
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

test('keeps successful sections and retries only the failed request after 15 seconds', async t => {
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
    requests.push(prompt.split('\nINPUT:\n')[1]);
    if (requests.length === 2) {
      failed();
      return { ok: false, json: async () => ({ error: { message: 'Temporary error' } }) };
    }
    const word = requests.length === 1 ? { category: 'noun', fields: ['book', 'ei bok'] }
      : { category: 'verb', fields: ['to sing', 'å synge'] };
    return { ok: true, json: async () => ({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify([word]) }] } }] }) };
  };
  try {
    const result = firstValueFrom(GeminiClient.generateTextWords('Ukjent setning. '.repeat(6), () => {}, words => partial.push(...words), seconds => countdown.push(seconds)));
    await failureSeen;
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(partial.map(word => word.fields[1]), ['ei bok']);
    t.mock.timers.tick(0);
    assert.equal(countdown[0], 15);
    t.mock.timers.tick(14999);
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
    t.mock.timers.tick(16000);
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(calls, 1);
  } finally {
    globalThis.fetch = oldFetch;
    globalThis.localStorage = oldLocalStorage;
    t.mock.timers.reset();
  }
});


test('batches isolated words without context and skips fully matched sentences', () => {
  const known = Object.fromEntries(['jeg', 'ser', 'en', 'hund', 'i', 'dag'].map(word => [word, [{}]]));
  assert.deepEqual(prepareTextBatches('Jeg ser en hund. Jeg ser katten i dag. Ukjent hund.', known), [
    { type: 'words', input: JSON.stringify(['katten']) },
    { type: 'sentences', input: JSON.stringify([{ sentence: 'Ukjent hund.', known: ['hund'] }]) }
  ]);
});
