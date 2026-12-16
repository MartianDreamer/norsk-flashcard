import { test } from 'node:test';
import assert from 'node:assert/strict';
import { OpenAIClient } from '../src/openai.js';

test('generates a structured flashcard and handles failures', async () => {
  const values = new Map();
  globalThis.sessionStorage = {
    getItem: key => values.get(key),
    setItem: (key, value) => values.set(key, value)
  };
  let payload;
  globalThis.fetch = async (url, options) => {
    if (url.endsWith('/models')) return { ok: true };
    payload = JSON.parse(options.body);
    return { ok: true, json: async () => ({
      status: 'completed',
      output: [{ content: [{ type: 'output_text', text: JSON.stringify({ category: 'noun', fields: ['city', 'en by'] }) }] }]
    }) };
  };
  await OpenAIClient.rotateApiKey('test-key');
  const card = await OpenAIClient.generateWord('city');
  assert.equal(payload.text.format.type, 'json_schema');
  assert.equal(card.fields.length, 7);
  assert.deepEqual(card.fields.slice(0, 2), ['city', 'en by']);
  globalThis.fetch = async () => ({ ok: false, json: async () => ({ error: { message: 'Quota exceeded' } }) });
  await assert.rejects(OpenAIClient.generateWord('city'), /Quota exceeded/);
});
