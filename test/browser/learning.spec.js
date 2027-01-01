import { expect, test } from '@playwright/test';
import { chooseReadingLayout, seed } from './fixtures.js';

async function mockQuickFill(page, word) {
  await page.evaluate(generated => {
    localStorage.setItem('norsk_flashkort_gemini_key', 'test-key');
    const fetch = window.fetch.bind(window);
    window.fetch = (input, options) => {
      if (String(input).startsWith('https://generativelanguage.googleapis.com/') && options?.method === 'POST') {
        return Promise.resolve(Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify(generated) }] } }] }));
      }
      return fetch(input, options);
    };
  }, word);
}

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

test('covers the workspace with add and edit forms on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await seed(page);
  for (const [tab, open, name, close, underlyingPage] of [
    ['Words', 'Add new word', 'Add word', 'Close add word sheet', '.words-shell'],
    ['Words', 'Edit en by', 'Edit word', 'Close word editor', '.words-container'],
    ['Read', 'Add new text', 'Add text', 'Close text editor', '.read-shell'],
    ['Read', 'Edit Eksempel', 'Edit text', 'Close text editor', '.read-shell']
  ]) {
    await page.getByRole('tab', { name: tab, exact: true }).click();
    await page.getByRole('button', { name: open, exact: true }).click();
    const form = page.getByRole('form', { name, exact: true });
    await expect(form).toBeVisible();
    await expect(form.getByRole('button', { name: /^Save/ }).locator('svg')).toBeVisible();
    await expect(form).toHaveCSS('border-radius', '25px');
    await expect(form).toHaveCSS('box-shadow', 'none');
    await expect(page.locator('.editor-backdrop')).toHaveCount(0);
    await expect(form.locator('..')).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    await expect(page.locator(underlyingPage)).toHaveCSS('opacity', '0');
    const bounds = await form.boundingBox();
    const content = await page.locator('.views-host').boundingBox();
    expect(bounds.x).toBeCloseTo(content.x, 0);
    expect(bounds.y).toBeCloseTo(content.y, 0);
    expect(bounds.width).toBeCloseTo(content.width, 0);
    expect(bounds.height).toBeCloseTo(content.height, 0);
    await expect(page.getByRole('tablist', { name: 'Main navigation' })).toBeInViewport();
    await page.getByRole('button', { name: close }).click();
    await expect(page.locator(underlyingPage)).toHaveCSS('opacity', '1');
  }
});

test('opens the add word form and saves a new word', async ({ page }) => {
  await seed(page);
  await page.getByRole('tab', { name: 'Words' }).click();
  await page.getByRole('button', { name: 'Add new word' }).click();
  await expect(page.getByRole('form', { name: 'Add word' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Clear', exact: true }).locator('svg')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Fill', exact: true }).locator('svg')).toBeVisible();
  // Inputs without a type attribute default to text and must not trigger iOS focus zoom.
  await expect(page.locator('#f-ex-no')).toHaveCSS('font-size', '16px');
  await expect(page.locator('#f-ex-no')).toHaveCSS('transform', 'none');
  await expect(page.locator('#add-sheet-body > section').first().getByLabel('AI Quick Fill')).toBeVisible();
  await expect(page.locator('#similar-word-box')).toBeHidden();
  await page.getByRole('textbox', { name: 'English', exact: true }).fill('hedgehog');
  const wordType = page.getByRole('button', { name: 'Word type', exact: true });
  const wordTypeMenu = page.getByRole('menu', { name: 'Word type' });
  await expect(wordType).toHaveAccessibleDescription('Noun');
  await wordType.click();
  await expect(wordTypeMenu.getByRole('menuitemradio', { name: 'Noun' })).toBeFocused();
  await wordTypeMenu.getByRole('menuitemradio', { name: 'Noun' }).press('ArrowDown');
  await wordTypeMenu.getByRole('menuitemradio', { name: 'Verb' }).press('Enter');
  await expect(wordType).toHaveAccessibleDescription('Verb');
  await expect(wordType).toBeFocused();
  await expect(page.getByRole('textbox', { name: 'Infinitive', exact: true })).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'English', exact: true })).toHaveValue('hedgehog');
  await wordType.click();
  await expect(wordTypeMenu.getByRole('menuitemradio', { name: 'Verb' })).toHaveAttribute('aria-checked', 'true');
  await wordTypeMenu.getByRole('menuitemradio', { name: 'Verb' }).press('Escape');
  await expect(wordTypeMenu).toBeHidden();
  await expect(page.getByRole('form', { name: 'Add word' })).toBeVisible();
  await wordType.click();
  await wordTypeMenu.getByRole('menuitemradio', { name: 'Noun' }).click();
  await page.getByRole('textbox', { name: 'Indefinite Singular', exact: true }).fill('et pinnsvin');
  await page.getByRole('button', { name: 'Save Word' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Added' })).toBeVisible();
});

test('edits a saved word and keeps its learning data', async ({ page }, testInfo) => {
  const activate = locator => testInfo.project.name === 'mobile' ? locator.tap() : locator.click();
  await seed(page);
  await mockQuickFill(page, { category: 'noun', fields: ['town', 'en småby', 'småbyen'] });
  await activate(page.getByRole('tab', { name: 'Words' }));
  await activate(page.getByRole('button', { name: 'Add new word' }));
  await page.locator('#f-0').fill('unfinished draft');
  await activate(page.getByRole('button', { name: 'Close add word sheet' }));
  await activate(page.getByRole('button', { name: 'Edit en by', exact: true }));
  await expect(page.getByRole('form', { name: 'Edit word' })).toBeVisible();
  await expect(page.locator('.editor-backdrop')).toHaveCount(0);
  await expect(page.locator('#add-sheet-body > section').first().getByLabel('AI Quick Fill')).toHaveValue('en by');
  await expect(page.getByRole('textbox', { name: 'English', exact: true })).toHaveValue('city');
  await activate(page.getByRole('button', { name: 'Fill', exact: true }));
  await expect(page.getByRole('textbox', { name: 'English', exact: true })).toHaveValue('town');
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

test('changes the category in Edit Word manually and with AI', async ({ page }) => {
  await seed(page);
  await mockQuickFill(page, {
    category: 'verb',
    fields: ['to live', 'å bo', 'bor', 'bodde', 'har bodd', '/buː/', 'Jeg bor her.\nI live here.']
  });
  await page.getByRole('tab', { name: 'Words' }).click();
  await page.getByRole('button', { name: 'Edit en by', exact: true }).click();
  const type = page.getByRole('button', { name: 'Word type', exact: true });
  await type.click();
  await page.getByRole('menuitemradio', { name: 'Misc', exact: true }).click();
  await expect(type).toHaveAccessibleDescription('Misc');
  await expect(page.getByRole('textbox', { name: 'Norwegian', exact: true })).toHaveValue('en by');
  await expect(page.getByRole('textbox', { name: 'Pronunciation (IPA)' })).toHaveValue('/byː/');
  await expect(page.getByRole('textbox', { name: 'Norwegian example' })).toHaveValue('Oslo er en stor by.');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await page.getByRole('button', { name: 'Edit en by', exact: true }).click();
  await expect(type).toHaveAccessibleDescription('Misc');

  await page.getByRole('textbox', { name: 'AI Quick Fill' }).fill('å bo');
  await page.getByRole('button', { name: 'Fill', exact: true }).click();
  await expect(type).toHaveAccessibleDescription('Verb');
  await expect(page.getByRole('textbox', { name: 'Infinitive', exact: true })).toHaveValue('å bo');
  await expect(page.getByRole('textbox', { name: 'Present', exact: true })).toHaveValue('bor');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.locator('#all-words-list .word-row-card')).toHaveCount(3);
  await expect(page.getByRole('button', { name: 'Edit en by', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Edit å bo', exact: true }).click();
  await expect(type).toHaveAccessibleDescription('Verb');
  await expect(page.getByRole('textbox', { name: 'Present', exact: true })).toHaveValue('bor');
});

test('edits imported words with custom columns using the shared form', async ({ page }) => {
  await seed(page, [{
    sheet: 'verb', row: 2, rate: null,
    labels: ['English', 'Infinitive', 'Usage note', 'Example', 'Imperative'],
    values: ['to write', 'å skrive', 'old note', 'Skriv!\nWrite!', 'skriv']
  }]);
  await mockQuickFill(page, {
    category: 'verb',
    fields: ['to write', 'å skrive', 'skriver', 'skrev', 'har skrevet', '/skriːvə/', 'Jeg skriver.\nI write.']
  });
  await page.getByRole('tab', { name: 'Words' }).click();
  await page.getByRole('button', { name: 'Edit å skrive', exact: true }).click();
  await expect(page.getByRole('form', { name: 'Edit word' })).toBeVisible();
  const exampleField = page.locator('.field-group').filter({ has: page.getByRole('textbox', { name: 'Example' }) });
  await expect(exampleField.locator('button')).toHaveCount(0);
  await page.getByRole('textbox', { name: 'Usage note' }).fill('updated note');
  await expect(page.locator('#add-sheet-body > section').first().getByLabel('AI Quick Fill')).toHaveValue('å skrive');
  await page.getByRole('button', { name: 'Fill', exact: true }).click();
  await expect(page.getByRole('textbox', { name: 'Example' })).toHaveValue('Jeg skriver.\nI write.');
  await expect(page.getByRole('textbox', { name: 'Usage note' })).toHaveValue('updated note');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await page.getByRole('button', { name: 'Edit å skrive', exact: true }).click();
  await expect(page.getByRole('textbox', { name: 'Usage note' })).toHaveValue('updated note');
  await expect(page.getByRole('textbox', { name: 'Example' })).toHaveValue('Jeg skriver.\nI write.');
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
  await expect(page.getByRole('button', { name: 'Card front' })).toHaveAccessibleDescription('100%');
  await expect(page.getByText('Active progress: 1 review')).toBeVisible();
  await page.getByRole('textbox', { name: 'Archive label' }).fill('Before Angular');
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

test('reads phrases, uses word actions and adds and finds vocabulary', async ({ page }, testInfo) => {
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
  await expect(page.getByRole('form', { name: 'Edit text' })).toBeVisible();
  await expect(page.locator('.editor-backdrop')).toHaveCount(0);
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
  const closeWord = page.getByRole('button', { name: 'Close word details' });
  if (testInfo.project.name === 'mobile') await closeWord.tap();
  else await closeWord.click();
  await expect(page.locator('#word-detail-sheet')).toBeHidden();
  await page.getByText('et vindu', { exact: true }).click();
  await page.keyboard.press('Escape');
  await expect(page.locator('#word-detail-sheet')).toBeHidden();
});

for (const layout of ['Continuous', 'Paginated']) {
  test(`preserves line breaks and blank lines in ${layout.toLowerCase()} reading`, async ({ page }) => {
    await seed(page);
    await page.getByRole('tab', { name: 'Settings' }).click();
    await chooseReadingLayout(page, layout);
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
  await expect(page.getByRole('button', { name: 'Card front' })).toHaveAccessibleDescription('100%');
});

test('tracks the system theme and persists an explicit theme', async ({ page }) => {
  await page.goto('./#/settings');
  const app = page.locator('app-root');
  await expect(app).toHaveAttribute('data-theme', 'light');
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(app).toHaveAttribute('data-theme', 'dark');

  const themeRow = page.getByRole('button', { name: 'Theme', exact: true });
  const theme = page.getByRole('menu', { name: 'Theme' });
  const system = theme.getByRole('menuitemradio', { name: 'System' });
  const light = theme.getByRole('menuitemradio', { name: 'Light' });
  await expect(themeRow).toHaveAccessibleDescription('System');
  await themeRow.press('Enter');
  await expect(system).toBeFocused();
  await system.press('ArrowDown');
  await expect(light).toBeFocused();
  await expect(system).toBeChecked();
  await light.press('Enter');
  await expect(theme).toBeHidden();
  await expect(themeRow).toBeFocused();
  await expect(themeRow).toHaveAccessibleDescription('Light');
  await expect(page).toHaveURL(/#\/settings$/);
  await expect(page.getByRole('tab', { name: 'Settings' })).toHaveAttribute('title', 'Saved');
  await page.reload();
  await expect(app).toHaveAttribute('data-theme-mode', 'light');
  await expect(app).toHaveAttribute('data-theme', 'light');
  await themeRow.click();
  await expect(light).toBeChecked();
  await light.press('Escape');
  await expect(themeRow).toBeFocused();
  await themeRow.click();
  await page.getByRole('heading', { name: 'Settings', exact: true }).click();
  await expect(theme).toBeHidden();
  await expect(themeRow).toHaveAttribute('aria-expanded', 'false');
  await themeRow.click();
  await expect(theme).toBeVisible();
  await themeRow.click();
  await expect(theme).toBeHidden();
});

test('opens a settings menu above a low row and preserves the scroll position', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 660 });
  await page.goto('./#/settings');
  const row = page.getByRole('button', { name: 'Words to review' });
  const scrollTop = await row.evaluate(element => {
    const panel = element.closest('.panel-container');
    panel.scrollTop += element.getBoundingClientRect().bottom - panel.getBoundingClientRect().bottom + 20;
    return panel.scrollTop;
  });
  await row.click();
  const menu = page.getByRole('menu', { name: 'Words to review' });
  await expect(menu).toBeVisible();
  const menuBounds = await menu.boundingBox();
  const rowBounds = await row.boundingBox();
  expect(menuBounds.y + menuBounds.height).toBeLessThanOrEqual(rowBounds.y);
  await menu.getByRole('menuitemradio', { name: '15' }).click();
  await expect(menu).toBeHidden();
  await expect(row).toHaveAccessibleDescription('15');
  expect(await row.evaluate(element => element.closest('.panel-container').scrollTop)).toBe(scrollTop);
});

test('animates settings menus, reopens during dismissal, and respects reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('./#/settings');
  const row = page.getByRole('button', { name: 'Theme', exact: true });
  const option = page.getByRole('menuitemradio', { name: 'System' });
  const menu = page.locator('#settings-choice-menu');
  const running = () => menu.evaluate(element => element.getAnimations().some(animation => animation.playState === 'running'));

  await row.press('Enter');
  await expect.poll(running).toBe(true);
  await expect.poll(running).toBe(false);
  await option.press('Escape');
  await expect(row).toHaveAttribute('aria-expanded', 'false');
  await expect.poll(running).toBe(true);
  await row.press('Enter');
  await expect(option).toBeFocused();
  await expect.poll(running).toBe(false);
  await expect(menu).toBeVisible();

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await option.press('Escape');
  await expect(menu).toBeHidden();
  await row.press('Enter');
  await expect(menu).toBeVisible();
  expect(await running()).toBe(false);
});

test('exports a backup and restores it after subsequent local edits', async ({ page }) => {
  await seed(page);
  await page.getByRole('tab', { name: 'Settings' }).click();
  const backupActions = page.getByRole('region', { name: 'Backup & sync' }).getByRole('group', { name: 'Backup and sync actions' });
  await expect(backupActions.getByRole('button')).toHaveText(['Export', 'Import', 'Sync']);
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    backupActions.getByRole('button', { name: 'Export', exact: true }).click()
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

test('builds a first deck from Study and reflects the daily review', async ({ page }) => {
  await page.goto('./#/study');
  await page.getByRole('button', { name: 'Add a word' }).click();
  await page.getByRole('textbox', { name: 'English', exact: true }).fill('mountain');
  await page.getByRole('textbox', { name: 'Indefinite Singular', exact: true }).fill('et fjell');
  await page.getByRole('button', { name: 'Save Word' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Added' })).toBeVisible();
  await page.getByRole('button', { name: 'Close add word sheet' }).click();
  await page.getByRole('tab', { name: 'Study' }).click();
  await expect(page.getByRole('progressbar', { name: 'Words learned' })).toHaveAttribute('value', '1');
  await page.getByRole('button', { name: 'Start study session' }).click();
  await page.locator('#flashcard').click();
  await page.getByRole('button', { name: 'Good (3)' }).click();
  await expect(page.getByRole('heading', { name: 'Session complete' })).toBeVisible();
  await expect(page.getByRole('progressbar', { name: 'Words reviewed' })).toHaveAttribute('value', '1');
  await page.getByRole('link', { name: 'View streak' }).click();
  await expect(page.getByRole('heading', { name: 'Achievements' })).toBeVisible();
});

test('uses accessible switches and saves audio speed from Settings', async ({ page }) => {
  await seed(page);
  await page.getByRole('tab', { name: 'Settings' }).click();
  const swipe = page.getByRole('switch', { name: 'Swipe to rate' });
  const breeze = page.getByRole('switch', { name: 'Breeze sound' });
  await expect(swipe).toBeChecked();
  await swipe.click();
  await expect(breeze).toBeDisabled();
  await swipe.press('Space');
  await expect(breeze).toBeEnabled();
  await breeze.click();
  await expect(breeze).toBeChecked();

  const speed = page.getByRole('slider', { name: 'Default audio speed' });
  await page.getByRole('radio', { name: '1.25x' }).click();
  await expect(speed).toHaveValue('1.25');
  await speed.press('ArrowRight');
  await expect(speed).toHaveValue('1.3');
  await expect(page.locator('#default-rate-badge')).toHaveText('1.30x');
  await page.reload();
  await expect(speed).toHaveValue('1.3');
  await expect(breeze).toBeChecked();
});
