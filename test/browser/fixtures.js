import { expect } from '@playwright/test';
import { FsrsScheduler } from '../../src/backend/scheduler.ts';

const words = [
  { sheet: 'noun', row: 2, values: ['city', 'en by', 'byen', 'byer', 'byene', '/byː/', 'Oslo er en stor by.\nOslo is a big city.'], rate: 0.85 },
  { sheet: 'misc', row: 2, values: ['today', 'i dag', 'Time'], rate: null },
  { sheet: 'misc', row: 3, values: ['at last', 'endelig', 'Adverb'], rate: null }
];

export async function seed(page, additionalWords = []) {
  const data = [...words, ...additionalWords].map(word => ({ ...word, state: FsrsScheduler.emptyState() }));
  await page.goto('./#/study');
  await expect(page.getByRole('button', { name: 'Add a word' })).toBeVisible();
  await page.evaluate(records => new Promise((resolve, reject) => {
    const request = indexedDB.open('norsk-flashkort', 3);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction(['words', 'settings', 'texts'], 'readwrite');
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onerror = () => reject(tx.error);
      for (const record of records) tx.objectStore('words').put(record);
      tx.objectStore('settings').put({ cardFrontMode: 'norwegian', autoSpeak: false, swipeSound: false, animSpeed: 'fast' }, 'app');
      tx.objectStore('texts').put({
        id: 'rd_test', title: 'Eksempel', text: 'Jeg bor i en by. I dag skinner sola.', matchedWords: 0, uniqueWords: 0,
        lastVisitedAtMs: 0, createdAtMs: 1700000000000
      });
    };
  }), data);
  await page.reload();
}

export async function importReadingMarkdown(page, text) {
  await page.getByRole('tab', { name: 'Read' }).click();
  await page.getByRole('button', { name: 'Add new text' }).click();
  await page.locator('#read-editor-file').setInputFiles({
    name: 'reading.md', mimeType: 'text/markdown', buffer: Buffer.from(text)
  });
  await expect(page.locator('#read-editor-text')).toHaveValue(text);
  await page.getByRole('button', { name: 'Save', exact: true }).click();
}

export async function chooseReadingLayout(page, layout, activate = control => control.click()) {
  const row = page.getByRole('button', { name: 'Reading layout', exact: true });
  await activate(row);
  await activate(page.getByRole('menuitemradio', { name: layout, exact: true }));
  await expect(row).toHaveAccessibleDescription(layout);
}
