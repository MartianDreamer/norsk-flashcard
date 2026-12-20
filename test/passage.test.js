import assert from 'node:assert/strict';
import { test } from 'node:test';
import { emptyLookup, findOccurrences, hashText, sentenceAt, tokenize } from '../src/backend/passage.ts';

test('preserves saved occurrence keys and prefers the longest available match', () => {
  const text = '– Jeg er i dag. I dag regner det.';
  const match = { key: 'misc:2', matchSource: 'norsk', matchedForm: 'i dag' };
  const word = { key: 'noun:2', matchSource: 'norsk', matchedForm: 'en dag' };
  const lookup = { ...emptyLookup, wordMap: { 'i dag': [match], dag: [word] } };
  const result = findOccurrences(text, lookup);

  assert.deepEqual(result.tokens.map(token => token.text).join(''), text);
  assert.equal(result.matchedWords, 1);
  assert.equal(result.uniqueWords, 6);
  assert.equal(result.occurrences[5].key, `${hashText(text)}:5:i dag`);
  assert.equal(result.occurrences[5], result.occurrences[7]);
  assert.equal(result.occurrences[9].entries[0], match);
});

test('keeps punctuation, paragraph breaks and sentence boundaries in the reader', () => {
  const text = 'Kom hit!\nKan du ta\nen kopp? Ja.';
  const match = { key: 'misc:2', matchSource: 'norsk', matchedForm: '' };
  const result = findOccurrences(text, { ...emptyLookup, wordMap: { 'hit kan': [match], 'ta en': [match], 'en kopp': [match] } });
  assert.equal(result.matchedWords, 1);
  assert.equal(sentenceAt(text, text.indexOf('ta'), text.indexOf('kopp') + 4, 'norsk'), 'Kan du ta\nen kopp?');
  assert.deepEqual(tokenize('blå-grønn og O’Neill').filter(token => token.type === 'word').map(token => token.norm),
    ['blå-grønn', 'og', 'o’neill']);
});
