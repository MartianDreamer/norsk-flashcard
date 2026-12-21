import { expect, test } from '@playwright/test';
import { seed } from './fixtures.js';

test('uses matching icon-only Add buttons on Words and Read', async ({ page }) => {
  await seed(page);
  await page.getByRole('tab', { name: 'Words' }).click();
  const wordsAdd = page.getByRole('button', { name: 'Add new word' });
  await expect(wordsAdd).toHaveClass(/icon-only/);
  await expect(wordsAdd).toHaveCSS('width', '42px');
  await expect(wordsAdd).toHaveCSS('height', '42px');

  await page.getByRole('tab', { name: 'Read' }).click();
  const readAdd = page.getByRole('button', { name: 'Add new text' });
  await expect(readAdd).toHaveClass(/icon-only/);
  await expect(readAdd).toHaveCSS('width', '42px');
  await expect(readAdd).toHaveCSS('height', '42px');
});

test('opens the add word form and saves a new word', async ({ page }) => {
  await seed(page);
  await page.getByRole('tab', { name: 'Words' }).click();
  await page.getByRole('button', { name: 'Add new word' }).click();
  await expect(page.getByRole('form', { name: 'Add word' })).toBeVisible();
  // Inputs without a type attribute default to text and must not trigger iOS focus zoom.
  await expect(page.locator('#f-ex-no')).toHaveCSS('font-size', '16px');
  await expect(page.locator('#f-ex-no')).toHaveCSS('transform', 'matrix(0.875, 0, 0, 0.875, 0, 0)');
  await expect(page.getByText('AI Quick Fill')).toBeVisible();
  await expect(page.locator('#similar-word-box')).toBeHidden();
  await page.getByRole('textbox', { name: 'English', exact: true }).fill('hedgehog');
  await page.getByRole('textbox', { name: 'Indefinite Singular', exact: true }).fill('et pinnsvin');
  await page.getByRole('button', { name: 'Save Word' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Added' })).toBeVisible();
});

test('edits a saved word and keeps its learning data', async ({ page }, testInfo) => {
  const activate = locator => testInfo.project.name === 'mobile' ? locator.tap() : locator.click();
  await seed(page);
  await activate(page.getByRole('tab', { name: 'Words' }));
  await activate(page.getByRole('button', { name: 'Add new word' }));
  await page.locator('#f-0').fill('unfinished draft');
  await activate(page.getByRole('button', { name: 'Close add word sheet' }));
  await activate(page.getByRole('button', { name: 'Edit en by', exact: true }));
  await expect(page.getByRole('form', { name: 'Edit word' })).toBeVisible();
  await expect(page.getByText('AI Quick Fill')).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'English', exact: true })).toHaveValue('city');
  await page.getByRole('textbox', { name: 'English', exact: true }).fill('town');
  await activate(page.getByRole('button', { name: 'Cancel' }));
  await expect(page.getByRole('button', { name: 'Edit en by', exact: true })).toBeFocused();
  if (testInfo.project.name === 'mobile') await activate(page.getByRole('button', { name: 'Edit en by', exact: true }));
  else await page.getByRole('button', { name: 'Edit en by', exact: true }).press('Enter');
  await expect(page.locator('#word-detail-sheet')).toBeHidden();
  await expect(page.getByRole('textbox', { name: 'English', exact: true })).toHaveValue('city');
  await page.getByRole('textbox', { name: 'English', exact: true }).fill('town');
  await page.getByRole('textbox', { name: 'Indefinite Singular', exact: true }).fill('en småby');
  await activate(page.getByRole('button', { name: 'Save changes' }));
  await expect(page.getByRole('form', { name: 'Edit word' })).toBeHidden();
  await expect(page.locator('#all-words-list').getByText('town', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Edit en småby', exact: true })).toBeVisible();
  await activate(page.getByRole('button', { name: 'Add new word' }));
  await expect(page.locator('#f-0')).toHaveValue('unfinished draft');
  await activate(page.getByRole('button', { name: 'Close add word sheet' }));
  await page.reload();
  await page.getByRole('tab', { name: 'Words' }).click();
  await expect(page.getByText('en småby', { exact: true })).toBeVisible();
  const word = await page.evaluate(() => new Promise((resolve, reject) => {
    const request = indexedDB.open('norsk-flashkort', 3);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const get = db.transaction('words').objectStore('words').get(['noun', 2]);
      get.onsuccess = () => { db.close(); resolve(get.result); };
      get.onerror = () => reject(get.error);
    };
  }));
  expect(word.values[0]).toBe('town');
  expect(word.state.reps).toBe(0);
  expect(word.rate).toBe(0.85);
});

test('edits imported words with custom columns using the shared form', async ({ page }) => {
  await seed(page, [{
    sheet: 'verb', row: 2, rate: null,
    labels: ['English', 'Infinitive', 'Usage note', 'Example', 'Imperative'],
    values: ['to write', 'å skrive', 'old note', 'Skriv!\nWrite!', 'skriv']
  }]);
  await page.getByRole('tab', { name: 'Words' }).click();
  await page.getByRole('button', { name: 'Edit å skrive', exact: true }).click();
  await expect(page.getByRole('form', { name: 'Edit word' })).toBeVisible();
  await page.getByRole('textbox', { name: 'Usage note' }).fill('updated note');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await page.getByRole('button', { name: 'Edit å skrive', exact: true }).click();
  await expect(page.getByRole('textbox', { name: 'Usage note' })).toHaveValue('updated note');
  await expect(page.getByRole('textbox', { name: 'Example' })).toHaveValue('Skriv!\nWrite!');
  await expect(page.getByRole('textbox', { name: 'Imperative', exact: true })).toHaveValue('skriv');
});

test('reviews persisted cards and archives or restores the result', async ({ page }) => {
  await seed(page);
  await expect(page.getByText('3 cards ready')).toBeVisible();
  await page.getByRole('button', { name: 'Start study session' }).click();
  await expect(page.locator('#english-word')).toHaveText(/^(en by|i dag|endelig)$/);
  await page.locator('#flashcard').click();
  await expect(page.locator('#answer-box')).toBeVisible();
  await page.getByRole('button', { name: 'Good (3)' }).click();
  await expect(page.locator('#progress')).toHaveText('2 / 3');
  await page.getByRole('tab', { name: 'Settings' }).click();
  await expect(page.getByRole('radio', { name: '100%' })).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByText('Active progress: 1 review')).toBeVisible();
  await page.getByPlaceholder('Optional label (e.g. Week 1)').fill('Before Angular');
  await page.getByRole('button', { name: 'Archive', exact: true }).click();
  await expect(page.getByText('Active progress: 0 reviews')).toBeVisible();
  await expect(page.locator('.archive-name')).toHaveText('Before Angular');
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(page.locator('#archive-toast')).toHaveCSS('background-color', 'rgba(16, 185, 129, 0.18)');
  await page.getByRole('button', { name: 'Restore', exact: true }).click();
  await page.getByRole('button', { name: 'Merge', exact: true }).click();
  await expect(page.getByText('Active progress: 1 review')).toBeVisible();

  await page.getByRole('tab', { name: 'Streak' }).click();
  await expect(page.locator('#achievement-reviewed-count')).toHaveText('1 / 10');
  await page.getByRole('button', { name: 'Calendar' }).click();
  await expect(page.locator('#calendar-reviewed-count')).toHaveText('1');
  await page.getByRole('button', { name: 'Close calendar' }).click();
  await page.getByRole('button', { name: 'Custom' }).click();
  await page.getByRole('button', { name: 'Apply range' }).click();
  await expect(page.getByRole('button', { name: 'Custom' })).toHaveAttribute('aria-pressed', 'true');
});

test('reads phrases, uses word actions and adds and finds vocabulary', async ({ page }) => {
  await seed(page);
  await page.getByRole('tab', { name: 'Read' }).click();
  await page.getByRole('button', { name: 'Read Eksempel' }).click();
  await expect(page.locator('#read-stats-text')).toHaveText('2 matched · 8 unique');
  await expect(page.locator('.read-word.is-phrase-start', { hasText: /^I$/ })).toBeVisible();
  await page.locator('.read-word.is-phrase-start', { hasText: /^I$/ }).click();
  await expect(page.locator('#read-study-prompt')).toHaveText('i dag');
  await page.locator('#read-study-card').click();
  await expect(page.locator('#read-study-no')).toHaveText('today');
  await page.keyboard.press('3');
  await expect(page.locator('#read-study-sheet')).toBeHidden();
  await expect(page.getByText('Rated "i dag" · Good')).toBeVisible();
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await page.getByRole('button', { name: 'Edit Eksempel' }).click();
  await page.locator('#read-editor-title').fill('Oppdatert');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Read Oppdatert' })).toBeVisible();

  await page.getByRole('tab', { name: 'Words' }).click();
  await page.getByRole('button', { name: 'Add new word' }).click();
  await page.locator('#f-0').fill('window');
  await page.locator('#f-1').fill('et vindu');
  await page.getByRole('button', { name: 'Save Word' }).click();
  await expect(page.locator('#add-toast')).toHaveText('Added "window → et vindu" to noun!');
  await page.getByRole('button', { name: 'Close add word sheet' }).click();
  await page.getByRole('searchbox').fill('window');
  await expect(page.locator('.word-row-card')).toHaveCount(1);
  await page.getByText('et vindu', { exact: true }).click();
  await expect(page.locator('#word-detail-no')).toHaveText('et vindu');
  await page.keyboard.press('Escape');
  await expect(page.locator('#word-detail-sheet')).toBeHidden();
});

for (const layout of ['Continuous', 'Paginated']) {
  test(`preserves line breaks and blank lines in ${layout.toLowerCase()} reading`, async ({ page }) => {
    await seed(page);
    await page.getByRole('tab', { name: 'Settings' }).click();
    await page.getByRole('radio', { name: layout }).click();
    await page.getByRole('tab', { name: 'Read' }).click();
    await page.getByRole('button', { name: 'Add new text' }).click();
    await page.locator('#read-editor-title').fill('Linjeskift');
    await page.locator('#read-editor-text').fill('Første linje.\nAndre linje.\n\nTredje linje.');
    await page.getByRole('button', { name: 'Save', exact: true }).click();

    const lineStarts = page.locator('#read-paragraph .read-word').filter({ hasText: /^(Første|Andre|Tredje)$/ });
    await expect(lineStarts).toHaveCount(3);
    const offsets = await lineStarts.evaluateAll(words => {
      const firstTop = words[0].getBoundingClientRect().top;
      const lineHeight = parseFloat(getComputedStyle(words[0]).lineHeight);
      return words.map(word => Math.round((word.getBoundingClientRect().top - firstTop) / lineHeight));
    });
    expect(offsets).toEqual([0, 1, 3]);
  });
}

test('keeps the vocabulary filters and page when switching tabs', async ({ page }) => {
  await seed(page, Array.from({ length: 21 }, (_, index) => ({
    sheet: 'noun', row: index + 3, values: [`sample ${index + 1}`, `ord ${index + 1}`], rate: null
  })));
  const words = page.getByRole('tab', { name: 'Words' });
  const nouns = page.getByRole('tab', { name: 'Nouns' });
  const search = page.getByRole('searchbox');
  const pager = page.locator('#words-page-info');
  await words.click();
  await nouns.click();
  await search.fill('sample');
  await expect(page.locator('#words-count-label')).toHaveText('1–20 of 21 words');
  await page.getByRole('button', { name: 'Next page' }).click();
  await expect(pager).toHaveText('2 / 2');

  await page.getByRole('tab', { name: 'Study' }).click();
  await words.click();
  await expect(search).toHaveValue('sample');
  await expect(nouns).toHaveAttribute('aria-selected', 'true');
  await expect(pager).toHaveText('2 / 2');
  await expect(page.locator('.word-row-card')).toHaveCount(1);
});

test('loads every tab from an installed build while offline', async ({ page, context }) => {
  await seed(page);
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByText('3 cards ready')).toBeVisible();
  await page.getByRole('tab', { name: 'Read' }).click();
  await expect(page.getByRole('button', { name: 'Read Eksempel' })).toBeVisible();
  await page.getByRole('tab', { name: 'Words' }).click();
  await expect(page.locator('.word-row-card')).toHaveCount(3);
  await page.getByRole('tab', { name: 'Streak' }).click();
  await expect(page.getByRole('heading', { name: 'Achievements' })).toBeVisible();
  await page.getByRole('tab', { name: 'Settings' }).click();
  await expect(page.getByRole('radio', { name: '100%' })).toHaveAttribute('aria-checked', 'true');
});

test('tracks the system theme and persists an explicit theme', async ({ page }) => {
  await page.goto('./#/settings');
  const app = page.locator('app-root');
  await expect(app).toHaveAttribute('data-theme', 'light');
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(app).toHaveAttribute('data-theme', 'dark');

  const theme = page.getByRole('radiogroup', { name: 'Theme' });
  await theme.getByRole('radio', { name: 'System' }).press('ArrowRight');
  const light = theme.getByRole('radio', { name: 'Light' });
  await expect(light).toBeFocused();
  await expect(light).toHaveAttribute('aria-checked', 'true');
  await expect(theme.getByRole('radio', { name: 'System' })).toHaveAttribute('tabindex', '-1');
  await expect(page.getByRole('tab', { name: 'Settings' })).toHaveAttribute('title', 'Saved');
  await page.reload();
  await expect(app).toHaveAttribute('data-theme-mode', 'light');
  await expect(app).toHaveAttribute('data-theme', 'light');
});

test('exports a backup and restores it after subsequent local edits', async ({ page }) => {
  await seed(page);
  await page.getByRole('tab', { name: 'Settings' }).click();
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Export', exact: true }).click()
  ]);
  const { readFile } = await import('node:fs/promises');
  const backup = await readFile(await download.path());

  await page.getByRole('tab', { name: 'Read' }).click();
  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('button', { name: 'Delete Eksempel' }).click();
  await expect(page.getByText('No texts yet.')).toBeVisible();

  await page.getByRole('tab', { name: 'Settings' }).click();
  page.once('dialog', dialog => dialog.accept());
  await Promise.all([
    page.waitForEvent('load'),
    page.locator('#data-file').setInputFiles({ name: 'flashkort.jsonl.gz', mimeType: 'application/gzip', buffer: backup })
  ]);
  await page.getByRole('tab', { name: 'Read' }).click();
  await expect(page.getByRole('button', { name: 'Read Eksempel' })).toBeVisible();
});
