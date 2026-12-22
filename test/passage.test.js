import assert from 'node:assert/strict';
import { test } from 'node:test';
import { emptyLookup, findOccurrences, hashText, sentenceAt, spansSentences, tokenize } from '../src/backend/passage.ts';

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

test('detects when a selected passage crosses sentence boundaries', () => {
  const text = 'Hei der. God dag!\nKom hit.';
  assert.equal(spansSentences(text, text.indexOf('Hei'), text.indexOf('der') + 3, 'norsk'), false);
  assert.equal(spansSentences(text, text.indexOf('Hei'), text.indexOf('God') + 3, 'norsk'), true);
  assert.equal(spansSentences(text, text.indexOf('God'), text.indexOf('Kom') + 3, 'norsk'), true);
});

test('manual word links override matches and survive phrase matching', () => {
  const text = 'en katt sover';
  const lookup = {
    maxPhraseLen: 3, language: 'norsk',
    cards: { 'noun:2': { norsk: 'katt' } },
    wordMap: { 'en katt': [{ key: 'noun:2', matchSource: 'norsk', matchedForm: 'en katt' }] }
  };
  const choiceKey = `${hashText(text)}:2:katt`;
  const result = findOccurrences(text, lookup, { [choiceKey]: 'link:noun:2' });
  assert.equal(result.occurrences[2].key, choiceKey);
  assert.equal(result.occurrences[2].entries[0].key, 'noun:2');
  assert.equal(result.occurrences[0], undefined);
  assert.equal(findOccurrences(text, lookup, { [choiceKey]: 'link:deleted:1' }).occurrences[0].norm, 'en katt');
});

test('manual phrase links match the complete selected span and override automatic matches', () => {
  const text = 'Jeg bor i en by. Jeg bor her.';
  const lookup = { ...emptyLookup, maxPhraseLen: 1, language: 'norsk',
    cards: { 'noun:2': { norsk: 'en by' } },
    wordMap: { jeg: [{ key: 'noun:2', matchSource: 'norsk', matchedForm: 'jeg' }] } };
  const key = `${hashText(text)}:2:bor`;
  const passage = findOccurrences(text, lookup, { [key]: 'link:noun:2:6' });
  assert.equal(passage.occurrences[2].text, 'bor i en');
  assert.equal(passage.occurrences[2], passage.occurrences[6]);
  assert.equal(passage.occurrences[2].entries[0].key, 'noun:2');
  assert.equal(passage.occurrences[0].last, 0);
  assert.equal(passage.occurrences[10].text, 'Jeg');
  assert.equal(findOccurrences(text, lookup, { [key]: 'link:noun:2:999' }).occurrences[2], undefined);
});
