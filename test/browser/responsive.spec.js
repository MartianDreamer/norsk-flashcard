import { test, expect } from '@playwright/test';
import { chooseReadingLayout, seed } from './fixtures.js';

async function fitsViewport(page, locator) {
  const bounds = await locator.boundingBox();
  expect(bounds).not.toBeNull();
  const viewport = page.viewportSize();
  expect(bounds.x).toBeGreaterThanOrEqual(-1);
  expect(bounds.y).toBeGreaterThanOrEqual(-1);
  expect(bounds.x + bounds.width).toBeLessThanOrEqual(viewport.width + 1);
  expect(bounds.y + bounds.height).toBeLessThanOrEqual(viewport.height + 1);
}

async function columns(locator) {
  return locator.evaluate(element => getComputedStyle(element).gridTemplateColumns.split(' ').length);
}

test.describe('responsive workspace', () => {
  test.beforeEach(({}, info) => {
    test.skip(info.project.name !== 'desktop', 'Viewport coverage runs once in Chromium; existing projects cover mobile browsers.');
  });

  for (const [width, height] of [[390, 844], [844, 390], [768, 1024], [1024, 768], [1440, 900], [1920, 1080]]) {
    test(`supports study, libraries and sheets at ${width}x${height}`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await seed(page, Array.from({ length: 21 }, (_, index) => ({
        sheet: 'noun', row: index + 3, values: [`sample ${index + 1}`, `ord ${index + 1}`], rate: null
      })));
      await page.getByRole('button', { name: 'Start study session' }).click();
      const navigation = page.locator('#bottom-nav');
      const studyCard = page.locator('#flashcard');
      const studyRatings = studyCard.locator('#rating-buttons');
      await fitsViewport(page, studyCard);
      await expect(studyRatings).toBeHidden();
      await studyCard.click();
      await fitsViewport(page, studyRatings);
      await fitsViewport(page, navigation);
      if (width >= 1024) {
        expect((await navigation.boundingBox()).y).toBeLessThan((await studyCard.boundingBox()).y);
      } else {
        const cardBounds = await studyCard.boundingBox();
        expect((await navigation.boundingBox()).y).toBeGreaterThan(cardBounds.y + cardBounds.height);
      }
      await studyRatings.getByRole('button', { name: 'Good (3)' }).click();
      await expect(page.locator('#progress')).toHaveText('2 / 10');
      await page.getByRole('tab', { name: 'Words', exact: true }).click();
      await expect(page.locator('.word-row-card')).toHaveCount(20);
      expect(await columns(page.locator('#all-words-list'))).toBe(width >= 1280 ? 3 : width >= 768 ? 2 : 1);
      await fitsViewport(page, page.getByRole('button', { name: 'Next page' }));
      await page.getByRole('button', { name: 'Next page' }).click();
      await expect(page.locator('#words-page-info')).toHaveText('2 / 2');
      await page.locator('.word-row-card').first().click();
      await fitsViewport(page, page.locator('#word-detail-card'));
      await fitsViewport(page, navigation);
      await page.getByRole('tab', { name: 'Study', exact: true }).click();
      await expect(studyCard).toBeVisible();
      await expect(page.locator('#word-detail-sheet')).toBeHidden();
      await page.getByRole('tab', { name: 'Words', exact: true }).click();
      await expect(page.locator('#word-detail-sheet')).toBeVisible();
      await page.getByRole('button', { name: 'Close word details' }).click();
      await expect(page.locator('#word-detail-sheet')).toBeHidden();
      await page.getByRole('button', { name: 'Add new word' }).click();
      await fitsViewport(page, navigation);
      const editor = page.getByRole('form', { name: 'Add word' });
      await expect(editor).toBeVisible();
      expect(await editor.locator('..').boundingBox()).toEqual(await page.locator('.route-content').boundingBox());
      const editorBody = page.locator('#add-sheet-body');
      await expect(editorBody).toHaveCSS('scrollbar-width', 'none');
      if (height === 390) {
        const up = editor.getByRole('button', { name: 'Scroll up' });
        const down = editor.getByRole('button', { name: 'Scroll down' });
        await expect(up).toBeHidden();
        await down.click();
        await expect(up).toBeVisible();
        await up.click();
        await expect(up).toBeHidden();
        await editorBody.hover();
        await page.mouse.wheel(0, 160);
        await expect(up).toBeVisible();
        await editorBody.evaluate(element => element.scrollTop = element.scrollHeight);
        await expect(down).toBeHidden();
      }
      await fitsViewport(page, page.getByRole('button', { name: 'Save Word' }));
      await page.locator('#f-0').fill('Sample with spaces');
      await expect(page.locator('#f-0')).toHaveValue('Sample with spaces');
      await page.getByRole('button', { name: 'Close add word sheet' }).click();

      await page.getByRole('tab', { name: 'Read', exact: true }).click();
      await expect(page.getByRole('button', { name: 'Read Eksempel' })).toBeVisible();
      expect(await columns(page.locator('#read-saved-list'))).toBe(width >= 1280 ? 3 : width >= 768 ? 2 : 1);
      await page.getByRole('button', { name: 'Read Eksempel' }).click();
      await expect(page.locator('#read-stats-text')).toHaveText('2 matched · 8 unique');
      await fitsViewport(page, page.locator('#read-paragraph-scroll'));
      await fitsViewport(page, navigation);
      await page.locator('.read-word.is-phrase-start', { hasText: /^I$/ }).click();
      const readingSheet = page.locator('#read-study-sheet');
      await expect(readingSheet).toHaveCSS('background-color', await page.locator('body').evaluate(body => getComputedStyle(body).backgroundColor));
      const closeReadingCard = page.getByRole('button', { name: 'Close reading card' });
      await fitsViewport(page, closeReadingCard);
      await closeReadingCard.click();
      await expect(readingSheet).toBeHidden();
      await page.locator('.read-word.is-phrase-start', { hasText: /^I$/ }).click();
      const readingCard = page.locator('#read-study-card');
      const readingRatings = readingCard.locator('#read-rating-buttons');
      await expect(readingRatings).toBeHidden();
      await readingCard.click();
      await fitsViewport(page, readingRatings);
      await fitsViewport(page, navigation);
      await readingRatings.getByRole('button', { name: 'Good (3)' }).click();
      await expect(page.locator('#read-study-sheet')).toBeHidden();
      await page.locator('.read-word.is-phrase-start', { hasText: /^I$/ }).click();
      await expect(readingCard).toBeVisible();
      await page.getByRole('tab', { name: 'Study', exact: true }).press('Space');
      await expect(page.locator('#progress')).toHaveText('2 / 10');
      await page.getByRole('tab', { name: 'Read', exact: true }).click();
      await expect(page.locator('#read-reader-panel')).toBeVisible();
      await expect(readingSheet).toBeVisible();
      await closeReadingCard.click();
      await expect(readingSheet).toBeHidden();
      await page.getByRole('button', { name: 'Close', exact: true }).click();
      await page.getByRole('button', { name: 'Add new text' }).click();
      await fitsViewport(page, navigation);
      await fitsViewport(page, page.getByRole('button', { name: 'Save', exact: true }));
      await page.getByRole('button', { name: 'Close text editor' }).click();

      await page.getByRole('tab', { name: 'Streak' }).click();
      await expect(page.locator('#achievements-content')).toBeVisible();
      expect(await columns(page.locator('#achievements-content'))).toBe(width >= 768 ? 2 : 1);
      await page.getByRole('tab', { name: 'Settings' }).click();
      expect(await columns(page.locator('#view-settings .panel-container'))).toBe(width >= 768 ? 2 : 1);
      for (const colorScheme of ['light', 'dark']) {
        await page.emulateMedia({ colorScheme });
        await expect(page.locator('app-root')).toHaveAttribute('data-theme', colorScheme);
        await fitsViewport(page, navigation);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      }
    });
  }

  test('keeps revealed study controls usable when resizing across breakpoints', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await seed(page);
    await page.getByRole('button', { name: 'Start study session' }).click();
    await page.locator('#flashcard').click();
    for (const width of [1023, 1024, 767, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      await fitsViewport(page, page.locator('#rating-buttons'));
      await fitsViewport(page, page.locator('#flashcard'));
      await fitsViewport(page, page.locator('#bottom-nav'));
    }
    await page.getByRole('tab', { name: 'Words', exact: true }).click();
    await page.getByRole('tab', { name: 'Study', exact: true }).click();
    await expect(page.locator('#answer-box')).toBeVisible();
    await page.getByRole('button', { name: 'Good (3)' }).click();
    await expect(page.locator('#progress')).toHaveText('2 / 3');
  });

  test('reflows paginated text when resizing between desktop and tablet widths', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await seed(page);
    await page.getByRole('tab', { name: 'Settings' }).click();
    await chooseReadingLayout(page, 'Paginated');
    await page.getByRole('tab', { name: 'Read', exact: true }).click();
    await page.getByRole('button', { name: 'Add new text' }).click();
    await page.locator('#read-editor-title').fill('Long text');
    await page.locator('#read-editor-text').fill('Jeg bor i en by. I dag skinner sola. '.repeat(100));
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.locator('#read-paragraph')).toHaveCSS('visibility', 'visible');
    await page.locator('#read-paragraph-scroll').press('ArrowRight');
    await expect(page.locator('#read-page-count')).toContainText('Page 2 of');
    for (const width of [768, 1024, 390, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await fitsViewport(page, page.locator('#read-paragraph-scroll'));
      await expect(page.locator('#read-paragraph')).toHaveCSS('visibility', 'visible');
    }
  });

  test.describe('touch tablet', () => {
    test.use({ viewport: { width: 820, height: 1180 }, hasTouch: true });
    test('adds a word using the tablet form', async ({ page }) => {
      await seed(page);
      await page.getByRole('tab', { name: 'Words', exact: true }).tap();
      await page.getByRole('button', { name: 'Add new word' }).tap();
      await page.locator('#f-0').fill('window');
      await page.locator('#f-1').fill('et vindu');
      await fitsViewport(page, page.getByRole('button', { name: 'Save Word' }));
      await page.getByRole('button', { name: 'Save Word' }).tap();
      await expect(page.locator('#add-toast')).toHaveText('Added "window → et vindu" to noun!');
      await page.getByRole('tab', { name: 'Study', exact: true }).tap();
      await expect(page.locator('#add-word-sheet')).toBeHidden();
      await expect(page.getByRole('button', { name: 'Start study session' })).toBeVisible();
    });
  });
});
