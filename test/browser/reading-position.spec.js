import { expect, test } from '@playwright/test';
import { chooseReadingLayout, seed } from './fixtures.js';

const firstVisible = page => page.locator('#read-paragraph-scroll').evaluate(surface => {
  const bounds = surface.getBoundingClientRect();
  const words = [...surface.querySelectorAll('.read-word')];
  const word = words.find(item => {
    const rect = item.getBoundingClientRect();
    return rect.bottom > bounds.top + 18 && rect.top < bounds.bottom &&
      rect.right > bounds.left + 16 && rect.left < bounds.right - 16;
  });
  return Number(word?.dataset.idx ?? -1);
});

const visibleIndex = (page, index) => page.locator(`#read-paragraph .read-word[data-idx="${index}"]`).evaluate(word => {
  const rect = word.getBoundingClientRect();
  const bounds = word.closest('#read-paragraph-scroll').getBoundingClientRect();
  return rect.bottom > bounds.top && rect.top < bounds.bottom && rect.right > bounds.left && rect.left < bounds.right;
});

const savedPosition = page => page.evaluate(() => new Promise((resolve, reject) => {
  const request = indexedDB.open('norsk-flashkort', 3);
  request.onerror = () => reject(request.error);
  request.onsuccess = () => {
    const db = request.result;
    const get = db.transaction('texts').objectStore('texts').get('Lang tekst');
    get.onsuccess = () => { db.close(); resolve(get.result?.readingPosition); };
    get.onerror = () => { db.close(); reject(get.error); };
  };
}));

const waitForPagination = page => expect.poll(() => page.locator('#read-paragraph-scroll').evaluate(surface => {
  const viewport = surface.querySelector('#read-page-viewport');
  const paragraph = surface.querySelector('#read-paragraph');
  const pageCount = document.getElementById('read-page-count');
  if (!viewport || !paragraph || !pageCount) return false;
  const width = parseFloat(paragraph.style.getPropertyValue('--read-page-width'));
  const height = parseFloat(paragraph.style.getPropertyValue('--read-page-height'));
  const count = Number(pageCount.textContent.match(/of (\d+)/)?.[1]);
  // Resizing applies column dimensions and the restored page in separate animation frames.
  return width === viewport.clientWidth && height === viewport.clientHeight &&
    count === Math.max(1, 1 + Math.round((paragraph.scrollWidth - width) / (width + 32)));
})).toBe(true);

test('keeps the text and reading position when switching tabs', async ({ page }) => {
  await seed(page);
  const read = page.getByRole('tab', { name: 'Read', exact: true });
  const words = page.getByRole('tab', { name: 'Words', exact: true });
  await read.click();
  await page.getByRole('button', { name: 'Add new text' }).click();
  await page.locator('#read-editor-title').fill('Lang tekst');
  await page.locator('#read-editor-text').fill(Array.from({ length: 300 }, (_, n) =>
    `Linje ${n} inneholder flere norske ord.`).join('\n'));
  await page.getByRole('button', { name: 'Save', exact: true }).click();

  const reader = page.getByRole('region', { name: 'Lang tekst', exact: true });
  const surface = page.locator('#read-paragraph-scroll');
  await expect(page.locator('#read-paragraph')).toBeVisible();
  const scrollDown = reader.getByRole('button', { name: 'Scroll down' });
  const scrollUp = reader.getByRole('button', { name: 'Scroll up' });
  await expect(scrollUp).toBeHidden();
  await expect(scrollDown).toBeVisible();
  await surface.evaluate(element => { element.scrollTop = element.scrollHeight * .45; });
  await expect(scrollUp).toBeVisible();
  await expect.poll(() => firstVisible(page)).toBeGreaterThan(100);
  const anchor = await firstVisible(page);

  await words.click();
  await read.click();
  await expect(reader).toBeVisible();
  await expect.poll(() => visibleIndex(page, anchor)).toBe(true);

  await page.getByRole('tab', { name: 'Settings' }).click();
  await chooseReadingLayout(page, 'Paginated');
  await read.click();
  await waitForPagination(page);
  await expect(scrollUp).toBeHidden();
  await expect(scrollDown).toBeHidden();
  await expect.poll(() => visibleIndex(page, anchor)).toBe(true);
  const pageCount = page.locator('#read-page-count');
  const previous = await pageCount.textContent();
  await surface.press('ArrowRight');
  await expect(pageCount).not.toHaveText(previous);
  const current = await pageCount.textContent();
  await words.click();
  await read.click();
  await expect(reader).toBeVisible();
  await expect(pageCount).toHaveText(current);

  await reader.getByRole('button', { name: 'Close', exact: true }).click();
  await words.click();
  await read.click();
  await expect(page.getByRole('button', { name: 'Read Lang tekst' })).toBeVisible();
});

test('restores each text across reloads, layouts and viewport changes', async ({ page }) => {
  await seed(page);
  await page.evaluate(() => new Promise((resolve, reject) => {
    const request = indexedDB.open('norsk-flashkort', 3);
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction('texts', 'readwrite');
      for (const name of ['Lang tekst', 'Annen tekst']) tx.objectStore('texts').put({
        id: name, title: name, text: Array.from({ length: 300 }, (_, n) => `Linje ${n} inneholder flere norske ord.\n`).join(''),
        matchedWords: 0, uniqueWords: 0, createdAtMs: 1700000000000, lastVisitedAtMs: 0
      });
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onerror = () => reject(tx.error);
    };
    request.onerror = () => reject(request.error);
  }));
  await page.reload();
  await page.getByRole('tab', { name: 'Read' }).click();
  await page.getByRole('button', { name: 'Read Lang tekst' }).click();
  const surface = page.locator('#read-paragraph-scroll');
  await expect(page.locator('#read-paragraph')).toBeVisible();
  await surface.evaluate(el => { el.scrollTop = el.scrollHeight * .45; });
  await expect.poll(() => firstVisible(page)).toBeGreaterThan(100);
  const anchor = await firstVisible(page);
  await expect.poll(() => savedPosition(page)).toBe(anchor);
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await page.getByRole('button', { name: 'Read Annen tekst' }).click();
  await expect.poll(() => firstVisible(page)).toBe(0);
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await page.reload();
  await page.getByRole('tab', { name: 'Read' }).click();
  await page.getByRole('button', { name: 'Read Lang tekst' }).click();
  await expect.poll(() => visibleIndex(page, anchor)).toBe(true);
  await page.setViewportSize({ width: 700, height: 650 });
  await expect.poll(() => visibleIndex(page, anchor)).toBe(true);
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await page.getByRole('tab', { name: 'Settings' }).click();
  await chooseReadingLayout(page, 'Paginated');
  await page.getByRole('tab', { name: 'Read' }).click();
  await page.getByRole('button', { name: 'Read Lang tekst' }).click();
  await waitForPagination(page);
  await expect.poll(() => visibleIndex(page, anchor)).toBe(true);
  await page.setViewportSize({ width: 600, height: 700 });
  await waitForPagination(page);
  await expect.poll(() => visibleIndex(page, anchor)).toBe(true);
  const currentPageStart = await firstVisible(page);
  await surface.focus();
  await page.keyboard.press('ArrowRight');
  await expect.poll(() => firstVisible(page)).toBeGreaterThan(currentPageStart);
  const nextAnchor = await firstVisible(page);
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await page.getByRole('button', { name: 'Read Lang tekst' }).click();
  await expect.poll(() => visibleIndex(page, nextAnchor)).toBe(true);
  await page.reload();
  await page.getByRole('tab', { name: 'Read' }).click();
  await page.getByRole('button', { name: 'Read Lang tekst' }).click();
  await expect.poll(() => visibleIndex(page, nextAnchor)).toBe(true);
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await page.getByRole('tab', { name: 'Settings' }).click();
  await chooseReadingLayout(page, 'Continuous');
  await page.getByRole('tab', { name: 'Read' }).click();
  await page.getByRole('button', { name: 'Read Lang tekst' }).click();
  await expect.poll(() => visibleIndex(page, nextAnchor)).toBe(true);
});
