import { expect, test } from '@playwright/test';
import { chooseReadingLayout, importReadingMarkdown, seed } from './fixtures.js';

const center = async locator => {
  const rect = await locator.boundingBox();
  if (!rect) throw new Error('Gesture target is missing.');
  return { x: Math.round(rect.x + rect.width / 2), y: Math.round(rect.y + rect.height / 2) };
};

async function drag(touch, from, to, hold = 0) {
  await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [from] });
  if (hold) await new Promise(resolve => setTimeout(resolve, hold));
  for (let step = 1; step <= 6; step++) {
    const x = Math.round(from.x + (to.x - from.x) * step / 6);
    const y = Math.round(from.y + (to.y - from.y) * step / 6);
    await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y }] });
  }
  await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

test('selects formatted Markdown words by touch and uses their sentence as context', async ({ page, context }) => {
  await seed(page);
  await importReadingMarkdown(page, '# En tekst\n\nJeg **bor** i en [by](https://example.com/by).');
  const markdown = page.locator('.read-markdown-body');
  const first = markdown.locator('.read-word[data-word="Jeg"]');
  const last = markdown.locator('strong .read-word[data-word="bor"]');
  const touch = await context.newCDPSession(page);
  await drag(touch, await center(first), await center(last), 275);
  await expect(page.getByRole('dialog', { name: 'Actions for Jeg bor' })).toBeVisible();
  await page.getByRole('button', { name: 'Add with context' }).tap();
  await expect(page.locator('#f-1')).toHaveValue('Jeg bor');
  await expect(page.locator('#f-ex-no')).toHaveValue('Jeg bor i en by.');
});

test('swipes through paginated Markdown and still selects words with a hold', async ({ page, context }) => {
  await seed(page);
  await page.getByRole('tab', { name: 'Settings' }).tap();
  await chooseReadingLayout(page, 'Paginated', control => control.tap());
  await importReadingMarkdown(page, '# En fortelling\n\n' + 'Norske **mennesker** leser hver dag.\n\n'.repeat(80));
  const pages = page.locator('#read-page-count');
  await expect(pages).toHaveText(/^Page 1 of (?:[2-9]|\d{2,})$/);
  const touch = await context.newCDPSession(page);
  const first = await center(page.locator('.read-markdown-body .read-word[data-word="Norske"]').first());
  const last = await center(page.locator('.read-markdown-body strong .read-word[data-word="mennesker"]').first());
  await drag(touch, last, first, 275);
  const menu = page.getByRole('dialog', { name: 'Actions for Norske mennesker' });
  await expect(menu).toBeVisible();
  await expect(pages).toHaveText(/^Page 1 of /);
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
  const point = await center(page.locator('#read-page-viewport'));
  await drag(touch, { x: point.x + 80, y: point.y }, { x: point.x - 80, y: point.y });
  await expect(pages).toHaveText(/^Page 2 of /);
});

test('deletes a matched word from its touch context menu', async ({ page, context }) => {
  await seed(page);
  await page.getByRole('tab', { name: 'Read' }).tap();
  await page.getByRole('button', { name: 'Read Eksempel' }).tap();
  const point = await center(page.locator('.read-word.is-phrase-start', { hasText: /^I$/ }));
  const touch = await context.newCDPSession(page);
  await drag(touch, point, point, 275);
  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('button', { name: 'Delete word', exact: true }).tap();
  await expect(page.locator('#read-stats-text')).toHaveText('1 matched · 8 unique');
});

test('opens the word editor from a held reading word', async ({ page, context }) => {
  await seed(page);
  await page.getByRole('tab', { name: 'Read' }).tap();
  await page.getByRole('button', { name: 'Read Eksempel' }).tap();
  const point = await center(page.locator('.read-word[data-word="by"]'));
  const touch = await context.newCDPSession(page);
  await drag(touch, point, point, 275);
  await page.getByRole('button', { name: 'Edit word' }).tap();
  const editor = page.getByRole('form', { name: 'Edit word' });
  await expect(editor).toBeVisible();
  await expect(editor.getByRole('textbox', { name: 'English', exact: true })).toHaveValue('city');
});

test('opens the match chooser from a held word', async ({ page, context }) => {
  await seed(page, [{ sheet: 'misc', row: 4, values: ['this day', 'i dag', 'Time'], rate: null }]);
  await page.getByRole('tab', { name: 'Read' }).tap();
  await page.getByRole('button', { name: 'Read Eksempel' }).tap();
  const point = await center(page.locator('.read-word.is-phrase-start', { hasText: /^I$/ }));
  const touch = await context.newCDPSession(page);
  await drag(touch, point, point, 275);
  await page.getByRole('button', { name: 'Re-choose word' }).tap();
  await expect(page.getByRole('listbox', { name: 'Matching cards' }).getByRole('option')).toHaveCount(2);
});

test('translates a held reading word', async ({ page, context }) => {
  await seed(page);
  await page.evaluate(() => localStorage.setItem('norsk_flashkort_gemini_key', 'test-key'));
  await page.route('https://translate.googleapis.com/translate_a/single**', route =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([[['I', 'Jeg']]]) }));
  await page.route('https://generativelanguage.googleapis.com/**', route =>
    route.fulfill({ json: { candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify({ translation: 'Me' }) }] } }] } }));
  await page.getByRole('tab', { name: 'Read' }).tap();
  await page.getByRole('button', { name: 'Read Eksempel' }).tap();
  const point = await center(page.locator('.read-word[data-word="Jeg"]'));
  const touch = await context.newCDPSession(page);
  await drag(touch, point, point, 275);
  await page.getByRole('button', { name: 'Translate', exact: true }).tap();
  const dialog = page.getByRole('dialog', { name: 'Translation' });
  await expect(dialog.locator('.read-translation-result')).toHaveText('I');
  await dialog.getByRole('button', { name: 'Ask AI' }).tap();
  await expect(dialog.locator('.read-translation-ai-result')).toHaveText('Me');
});

test('links a selected phrase to a card and restores it after reload', async ({ page, context }) => {
  await seed(page);
  await page.getByRole('tab', { name: 'Read' }).tap();
  await page.getByRole('button', { name: 'Read Eksempel' }).tap();
  const first = page.locator('.read-word[data-word="Jeg"]');
  const last = page.locator('.read-word[data-word="bor"]');
  const touch = await context.newCDPSession(page);
  await drag(touch, await center(first), await center(last), 275);
  await expect(page.getByRole('dialog', { name: 'Actions for Jeg bor' })).toBeVisible();
  await page.getByRole('button', { name: 'Link word' }).tap();
  const search = page.getByRole('searchbox', { name: 'Search existing words' });
  await expect(search).toHaveValue('Jeg bor');
  await search.fill('city');
  await page.getByRole('button', { name: /en by.*city/ }).tap();
  await expect(first).toHaveClass(/is-phrase-start/);
  await expect(last).toHaveClass(/is-phrase-end/);
  await last.tap();
  await expect(page.locator('#read-study-prompt')).toHaveText('Jeg bor');
  await page.reload();
  await page.getByRole('tab', { name: 'Read' }).tap();
  await page.getByRole('button', { name: 'Read Eksempel' }).tap();
  await expect(first).toHaveClass(/is-phrase-start/);
  await expect(last).toHaveClass(/is-phrase-end/);
  await first.tap();
  await expect(page.locator('#read-study-prompt')).toHaveText('Jeg bor');
  await page.keyboard.press('Escape');
  const point = await center(last);
  await drag(touch, point, point, 275);
  await page.getByRole('button', { name: 'Link word' }).tap();
  await page.getByRole('searchbox', { name: 'Search existing words' }).fill('today');
  await page.getByRole('button', { name: /i dag.*today/ }).tap();
  await expect(first).not.toHaveClass(/is-phrase-start/);
  await last.tap();
  await expect(page.locator('#read-study-prompt')).toHaveText('bor');
  await page.reload();
  await page.getByRole('tab', { name: 'Read' }).tap();
  await page.getByRole('button', { name: 'Read Eksempel' }).tap();
  await expect(first).not.toHaveClass(/is-phrase-start/);
  await last.tap();
  await expect(page.locator('#read-study-prompt')).toHaveText('bor');
});

test('studies with swipes, rates a reading card by touch, and extends a held selection', async ({ page, context }) => {
  await seed(page);
  const touch = await context.newCDPSession(page);
  await page.getByRole('button', { name: 'Start study session' }).tap();
  const card = page.locator('#flashcard');
  const point = await center(card);
  await drag(touch, point, { x: point.x, y: point.y + 115 });
  await expect(page.locator('#answer-box')).toBeVisible();
  await drag(touch, point, { x: point.x - 145, y: point.y });
  await expect(page.locator('#progress')).toHaveText('2 / 3');

  await page.getByRole('tab', { name: 'Read' }).tap();
  await page.getByRole('button', { name: 'Read Eksempel' }).tap();
  await expect(page.locator('#read-stats-text')).toHaveText(/matched ·/);
  const matchedWord = page.locator('.read-word.is-phrase-start', { hasText: /^I$/ });
  const readingCard = page.locator('#read-study-card');
  await matchedWord.tap();
  await page.getByRole('button', { name: 'Close reading card' }).tap();
  await expect(readingCard).toBeHidden();
  await matchedWord.tap();
  await readingCard.tap();
  await readingCard.getByRole('button', { name: 'Good (3)' }).tap();
  await expect(readingCard).toBeHidden();
  await matchedWord.tap();
  await expect(readingCard).toBeVisible();
  await page.getByRole('tab', { name: 'Study', exact: true }).tap();
  await expect(page.locator('#progress')).toHaveText('2 / 3');
  await page.getByRole('tab', { name: 'Read' }).tap();
  await expect(page.locator('#read-reader-panel')).toBeVisible();
  await expect(readingCard).toBeVisible();
  await page.getByRole('button', { name: 'Close reading card' }).tap();
  await expect(readingCard).toBeHidden();
  const first = await center(page.locator('.read-word[data-word="Jeg"]'));
  const last = await center(page.locator('.read-word[data-word="bor"]'));
  await drag(touch, first, last, 275);
  await expect(page.getByRole('dialog', { name: 'Actions for Jeg bor' })).toBeVisible();
  await page.getByRole('button', { name: 'Add with context', exact: true }).tap();
  await expect(page.locator('#f-1')).toHaveValue('Jeg bor');
  await expect(page.locator('#f-ex-no')).toHaveValue('Jeg bor i en by.');
  await expect.poll(() => page.locator('#add-word-sheet').evaluate(element => element.getAnimations().length)).toBe(0);
  const grabber = await center(page.locator('#add-sheet-header .sheet-grabber'));
  await drag(touch, grabber, { x: grabber.x, y: grabber.y + 110 });
  await expect(page.locator('#add-word-sheet')).toBeHidden();
});

test('reads a touch selection across sentences without limiting its length', async ({ page, context }) => {
  await seed(page);
  await page.getByRole('tab', { name: 'Read' }).tap();
  await page.getByRole('button', { name: 'Read Eksempel' }).tap();
  const words = page.locator('#read-paragraph .read-word');
  const touch = await context.newCDPSession(page);
  await drag(touch, await center(words.nth(0)), await center(words.nth(8)), 275);
  await expect(page.locator('#read-paragraph .read-word.is-holding')).toHaveCount(9);
  await expect(page.getByRole('button', { name: 'Add with context' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Read sentence' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Read aloud' })).toBeEnabled();
  await page.getByRole('button', { name: 'Read aloud' }).tap();
  await expect(page.getByRole('status').filter({ hasText: 'Reading selection…' })).toBeVisible();
});

test('selects a phrase after a hold and turns the page on a quick swipe in paginated reading', async ({ page, context }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.addInitScript(() => Object.defineProperty(navigator, 'standalone', { value: true, configurable: true }));
  await seed(page);
  await page.getByRole('tab', { name: 'Settings' }).tap();
  await chooseReadingLayout(page, 'Paginated', control => control.tap());
  await page.getByRole('tab', { name: 'Read' }).tap();
  await page.getByRole('button', { name: 'Add new text' }).tap();
  await page.locator('#read-editor-title').fill('Lang tekst');
  await page.locator('#read-editor-text').fill('Norske mennesker leser hver dag.\n'.repeat(150));
  await page.getByRole('button', { name: 'Save', exact: true }).tap();
  await expect(page.getByRole('heading', { name: 'Lang tekst' })).toBeVisible();
  await expect(page.locator('#read-page-count')).toHaveText(/Page 1 of [2-9]|Page 1 of \d{2,}/);
  const spacing = await page.locator('#read-paragraph').evaluate(element => ({
    lineHeight: parseFloat(getComputedStyle(element).lineHeight),
    fontSize: parseFloat(getComputedStyle(element).fontSize),
    height: element.parentElement.clientHeight
  }));
  expect(spacing.lineHeight).toBeGreaterThanOrEqual(spacing.fontSize * 1.9 - 0.1);
  expect(spacing.height - spacing.lineHeight * Math.floor(spacing.height / spacing.lineHeight)).toBeLessThan(2);
  const touch = await context.newCDPSession(page);
  const first = await center(page.locator('.read-word[data-word="Norske"]').first());
  const last = await center(page.locator('.read-word[data-word="leser"]').first());
  await drag(touch, last, first, 275);
  const menu = page.getByRole('dialog', { name: 'Actions for Norske mennesker leser' });
  await expect(menu).toBeVisible();
  await expect(page.locator('#read-page-count')).toHaveText(/Page 1 of/);
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
  await drag(touch, last, first);
  await expect(page.locator('#read-page-count')).toHaveText(/Page 2 of/);
  await expect(page.locator('#read-paragraph')).toHaveCSS('transform', /matrix/);
  await expect.poll(() => page.locator('#read-paragraph').evaluate(element => element.getAnimations().length)).toBe(0);
  await drag(touch, last, first);
  await expect(page.locator('#read-page-count')).toHaveText(/Page 3 of/);
});
