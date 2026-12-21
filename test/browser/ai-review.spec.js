import { expect, test } from '@playwright/test';
import { seed } from './fixtures.js';

test('reviews AI suggestions directly from an existing text card', async ({ page }) => {
  await seed(page);
  await page.evaluate(() => new Promise((resolve, reject) => {
    const request = indexedDB.open('norsk-flashkort', 3);
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction('texts', 'readwrite');
      tx.objectStore('texts').put({ id: 'other', title: 'Other text', text: 'Eg les ei bok.', matchedWords: 0, uniqueWords: 0, createdAtMs: 1, lastVisitedAtMs: 1 });
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onerror = () => reject(tx.error);
    };
    request.onerror = () => reject(request.error);
  }));
  await page.evaluate(() => localStorage.setItem('norsk_flashkort_gemini_key', 'test-key'));
  await page.reload();
  let prompt = '';
  await page.route('https://generativelanguage.googleapis.com/**', route => {
    prompt = route.request().postDataJSON().contents[0].parts[0].text;
    return route.fulfill({ json: { candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify([
      { category: 'noun', fields: ['book', 'ei bok'] },
      { category: 'verb', fields: ['to read', 'å lese'] },
      { category: 'adjective', fields: ['beautiful', 'vakker'] },
      { category: 'misc', fields: ['maybe', 'kanskje'] }
    ]) }] } }] } });
  });
  await page.getByRole('tab', { name: 'Read' }).click();
  const trigger = page.getByRole('button', { name: 'Find words with AI in Other text' });
  await trigger.click();
  await expect(page.getByRole('status').filter({ hasText: '4 suggestions ready to review' })).toBeVisible();
  expect(prompt).toContain('PASSAGE:\nEg les ei bok.');
  const dialog = page.getByRole('dialog', { name: 'Review new words' });
  await dialog.getByRole('checkbox').uncheck();
  await dialog.getByRole('tab', { name: /Verbs/ }).click();
  await expect(dialog.getByText('å lese')).toBeVisible();
  await dialog.getByRole('tab', { name: /Nouns/ }).click();
  await expect(dialog.getByRole('checkbox')).not.toBeChecked();
  await dialog.getByRole('button', { name: 'Add 3 selected' }).click();
  await expect(dialog.getByText('Added 3 words to your deck.')).toBeVisible();
  await dialog.getByRole('button', { name: 'Close' }).click();
  await expect(trigger).toBeFocused();
  await expect(page.getByRole('button', { name: 'Edit Other text' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Delete Other text' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Read Other text' })).toBeVisible();
  await expect.poll(() => page.evaluate(() => new Promise((resolve, reject) => {
    const request = indexedDB.open('norsk-flashkort', 3);
    request.onsuccess = () => {
      const db = request.result;
      const get = db.transaction('texts').objectStore('texts').get('other');
      get.onsuccess = () => { db.close(); resolve(get.result?.uniqueWords); };
      get.onerror = () => reject(get.error);
    };
    request.onerror = () => reject(request.error);
  }))).toBe(4);
  await page.getByRole('button', { name: 'Edit Other text' }).click();
  await expect(page.getByRole('form', { name: 'Edit text' })).toBeVisible();
  await page.getByRole('button', { name: 'Cancel' }).click();
  page.once('dialog', dialog => dialog.dismiss());
  await page.getByRole('button', { name: 'Delete Other text' }).click();
  await expect(page.getByRole('button', { name: 'Read Other text' })).toBeVisible();
});

test('keeps successful suggestions during a retry and continues after 30 seconds', async ({ page }) => {
  await seed(page);
  await page.evaluate(() => new Promise((resolve, reject) => {
    const request = indexedDB.open('norsk-flashkort', 3);
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction('texts', 'readwrite');
      tx.objectStore('texts').put({ id: 'long', title: 'Long text', text: 'fugl '.repeat(180), matchedWords: 0, uniqueWords: 0, createdAtMs: 1, lastVisitedAtMs: 1 });
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onerror = () => reject(tx.error);
    };
    request.onerror = () => reject(request.error);
  }));
  await page.evaluate(() => localStorage.setItem('norsk_flashkort_gemini_key', 'test-key'));
  await page.reload();
  let calls = 0;
  await page.route('https://generativelanguage.googleapis.com/**', route => {
    calls++;
    if (calls === 2) return route.fulfill({ status: 503, json: { error: { message: 'Temporarily unavailable' } } });
    const word = calls === 1 ? { category: 'noun', fields: ['book', 'ei bok'] } : { category: 'verb', fields: ['to sing', 'å synge'] };
    return route.fulfill({ json: { candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify([word]) }] } }] } });
  });
  await page.getByRole('tab', { name: 'Read' }).click();
  await page.clock.install();
  await page.getByRole('button', { name: 'Find words with AI in Long text' }).click();
  await expect.poll(() => calls).toBe(2);
  await page.clock.runFor(1);
  const dialog = page.getByRole('dialog', { name: 'Review new words' });
  await expect(dialog.getByText('AI request failed. Retrying in 30s…')).toBeVisible();
  await expect(dialog.getByText('ei bok')).toBeVisible();
  await dialog.getByRole('checkbox').uncheck();
  await page.clock.runFor(29999);
  await expect.poll(() => calls).toBe(3);
  await expect(dialog.getByText('Analysis complete · 2 suggestions ready to review')).toBeVisible();
  await expect(dialog.getByRole('checkbox')).not.toBeChecked();
  await dialog.getByRole('tab', { name: /Verbs/ }).click();
  await expect(dialog.getByText('å synge')).toBeVisible();
});
