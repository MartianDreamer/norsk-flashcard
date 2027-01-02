import { expect, test } from '@playwright/test';
import { seed } from './fixtures.js';

test('ordinary taps do not start audio or change the audio session', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'standalone', { value: true, configurable: true });
    window.audioSessionChanges = [];
    window.audioPlays = [];
    Object.defineProperty(navigator, 'audioSession', {
      configurable: true,
      value: { set type(value) { window.audioSessionChanges.push(value); } }
    });
    HTMLMediaElement.prototype.play = function () {
      window.audioPlays.push(this.src);
      return Promise.resolve();
    };
  });
  await page.goto('./#/study');
  await page.getByRole('tab', { name: 'Streak' }).click();
  await expect(page.getByRole('heading', { name: 'Achievements' })).toBeVisible();
  expect(await page.evaluate(() => window.audioPlays)).toEqual([]);
  expect(await page.evaluate(() => window.audioSessionChanges)).toEqual([]);
});

test('a card swipe plays its sound using an ambient session', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'standalone', { value: true, configurable: true });
    window.audioSessionChanges = [];
    window.audioPlays = [];
    Object.defineProperty(navigator, 'audioSession', {
      configurable: true,
      value: { set type(value) { window.audioSessionChanges.push(value); } }
    });
    HTMLMediaElement.prototype.play = function () {
      window.audioPlays.push(this.src);
      return Promise.resolve();
    };
  });
  await seed(page);
  await page.evaluate(() => new Promise((resolve, reject) => {
    const request = indexedDB.open('norsk-flashkort', 3);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction('settings', 'readwrite');
      tx.objectStore('settings').put({ cardFrontMode: 'norwegian', autoSpeak: false, swipeSound: true, animSpeed: 'fast' }, 'app');
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onerror = () => reject(tx.error);
    };
  }));
  await page.reload();
  await page.getByRole('button', { name: 'Start study session' }).click();
  const card = page.locator('#flashcard');
  const rect = await card.boundingBox();
  const x = rect.x + rect.width / 2;
  const y = rect.y + rect.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y + 115, { steps: 6 });
  await page.mouse.up();
  await expect(page.locator('#answer-box')).toBeVisible();
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - 145, y, { steps: 6 });
  await page.mouse.up();
  await expect.poll(() => page.evaluate(() => window.audioPlays)).toEqual([expect.stringContaining('breeze-2.m4a')]);
  expect(await page.evaluate(() => window.audioSessionChanges)).toEqual(['ambient']);
});
