import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readTranslationResponse, splitTranslationText, translationLanguages } from '../src/app/features/reading/translate-text.ts';

test('reads Google translation segments and rejects an invalid response', () => {
  assert.equal(readTranslationResponse([[['Hello ', 'Hei '], ['world', 'verden']]]), 'Hello world');
  assert.throws(() => readTranslationResponse({ error: 'unavailable' }));
});

test('splits long selections without dropping words', () => {
  const text = 'Hei verden. '.repeat(400).trim();
  const chunks = splitTranslationText(text);
  assert.ok(chunks.length > 1);
  assert.ok(chunks.every(chunk => chunk.length <= 1500));
  assert.equal(chunks.join(' '), text);
  assert.deepEqual(translationLanguages('norsk'), { source: 'no', target: 'en', label: 'English' });
  assert.deepEqual(translationLanguages('english'), { source: 'en', target: 'no', label: 'Norwegian' });
});
