import { expect, test } from '@playwright/test';
import { seed } from './fixtures.js';

test('edits a matched word from the reading context menu', async ({ page }, testInfo) => {
  await seed(page);
  await page.getByRole('tab', { name: 'Read' }).click();
  await page.getByRole('button', { name: 'Read Eksempel' }).click();
  const phrase = page.locator('.read-word', { hasText: /^by$/i });
  await expect(phrase).toHaveClass(/is-matched/);
  await phrase.click({ button: 'right' });
  await expect(page.getByRole('dialog', { name: 'Actions for by' })).toBeVisible();
  expect(await page.locator('#read-word-menu [data-action]').evaluateAll(buttons => buttons.map(button => button.getAttribute('data-action'))))
    .toEqual(['add', 'context', 'link', 'edit', 'delete', 'speak-selection', 'speak', 'translate']);
  await page.screenshot({ path: testInfo.outputPath('read-word-context-menu.png') });
  await page.getByRole('button', { name: 'Edit word' }).click();
  const editor = page.getByRole('form', { name: 'Edit word' });
  await expect(editor).toBeVisible();
  await expect(editor.getByRole('textbox', { name: 'English', exact: true })).toHaveValue('city');
  await editor.getByRole('textbox', { name: 'English', exact: true }).fill('town');
  await editor.getByRole('button', { name: 'Save changes' }).click();
  await expect(editor).toBeHidden();
  await expect(page.locator('#read-stats-text')).toHaveText('2 matched · 8 unique');
  await phrase.click();
  await expect(page.locator('#read-study-sheet')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#read-study-sheet')).toBeHidden();
  await phrase.click({ button: 'right' });
  await page.getByRole('button', { name: 'Edit word' }).click();
  await expect(editor.getByRole('textbox', { name: 'English', exact: true })).toHaveValue('town');
});

test('chooses which matching word to edit', async ({ page }) => {
  await seed(page, [{ sheet: 'misc', row: 4, values: ['this day', 'i dag', 'Time'], rate: null }]);
  await page.getByRole('tab', { name: 'Read' }).click();
  await page.getByRole('button', { name: 'Read Eksempel' }).click();
  await page.locator('.read-word.is-phrase-start', { hasText: /^I$/ }).click({ button: 'right' });
  await page.getByRole('button', { name: 'Edit word' }).click();
  const picker = page.getByRole('dialog', { name: 'Choose a word to edit' });
  await expect(picker.getByRole('option', { name: /this day/ })).toBeVisible();
  await picker.getByRole('option', { name: /this day/ }).click();
  await expect(page.getByRole('form', { name: 'Edit word' })).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'English', exact: true })).toHaveValue('this day');
});

test('deletes a matched card from the reading view', async ({ page }, testInfo) => {
  const activate = locator => testInfo.project.name === 'mobile' ? locator.tap() : locator.click();
  await seed(page);
  await activate(page.getByRole('tab', { name: 'Read' }));
  await activate(page.getByRole('button', { name: 'Read Eksempel' }));
  const phrase = page.locator('.read-word.is-phrase-start', { hasText: /^I$/ });
  await phrase.click({ button: 'right' });
  await expect(page.getByRole('button', { name: 'Delete word', exact: true })).toBeVisible();
  page.once('dialog', dialog => dialog.dismiss());
  await activate(page.getByRole('button', { name: 'Delete word', exact: true }));
  await expect(page.locator('#read-stats-text')).toHaveText('2 matched · 8 unique');
  await phrase.click({ button: 'right' });
  page.once('dialog', dialog => dialog.accept());
  await activate(page.getByRole('button', { name: 'Delete word', exact: true }));
  await expect(page.locator('#read-stats-text')).toHaveText('1 matched · 8 unique');
  await page.reload();
  await activate(page.getByRole('tab', { name: 'Read' }));
  await activate(page.getByRole('button', { name: 'Read Eksempel' }));
  await expect(page.locator('#read-stats-text')).toHaveText('1 matched · 8 unique');
  await activate(page.getByRole('button', { name: 'Close', exact: true }));
  await activate(page.getByRole('tab', { name: 'Words' }));
  await expect(page.getByRole('button', { name: 'Edit i dag' })).toHaveCount(0);
});

test('chooses which matching card to delete', async ({ page }) => {
  await seed(page, [{ sheet: 'misc', row: 4, values: ['this day', 'i dag', 'Time'], rate: null }]);
  await page.getByRole('tab', { name: 'Read' }).click();
  await page.getByRole('button', { name: 'Read Eksempel' }).click();
  await page.locator('.read-word.is-phrase-start', { hasText: /^I$/ }).click({ button: 'right' });
  await page.getByRole('button', { name: 'Delete word', exact: true }).click();
  const picker = page.getByRole('dialog', { name: 'Choose a word to delete' });
  await expect(picker.getByRole('button', { name: /this day/ })).toBeVisible();
  page.once('dialog', dialog => dialog.accept());
  await picker.getByRole('button', { name: /this day/ }).click();
  await expect(picker).toBeHidden();
  await expect(page.locator('#read-stats-text')).toHaveText('2 matched · 8 unique');
  await page.locator('.read-word.is-phrase-start', { hasText: /^I$/ }).click();
  await expect(page.locator('#read-study-prompt')).toHaveText('i dag');
});

test('re-chooses a saved reading match', async ({ page }, testInfo) => {
  const activate = locator => testInfo.project.name === 'mobile' ? locator.tap() : locator.click();
  await seed(page, [{ sheet: 'misc', row: 4, values: ['this day', 'i dag', 'Time'], rate: null }]);
  await activate(page.getByRole('tab', { name: 'Read' }));
  await activate(page.getByRole('button', { name: 'Read Eksempel' }));
  const phrase = page.locator('.read-word.is-phrase-start', { hasText: /^I$/ });
  await activate(phrase);
  const options = page.getByRole('listbox', { name: 'Matching cards' }).getByRole('option');
  await expect(options).toHaveCount(2);
  await activate(options.filter({ hasText: 'today' }));
  await expect(page.locator('#read-study-sheet')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#read-study-sheet')).toBeHidden();

  await phrase.click({ button: 'right' });
  await activate(page.getByRole('button', { name: 'Re-choose word' }));
  await expect(options.filter({ hasText: 'today' })).toHaveAttribute('aria-selected', 'true');
  await activate(options.filter({ hasText: 'this day' }));
  await expect(page.locator('#read-study-sheet')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#read-study-sheet')).toBeHidden();

  await page.reload();
  await activate(page.getByRole('tab', { name: 'Read' }));
  await activate(page.getByRole('button', { name: 'Read Eksempel' }));
  await phrase.click({ button: 'right' });
  await activate(page.getByRole('button', { name: 'Re-choose word' }));
  await expect(options.filter({ hasText: 'this day' })).toHaveAttribute('aria-selected', 'true');
});

test('links a word to a card and restores it after reload', async ({ page }, testInfo) => {
  await seed(page);
  await page.getByRole('tab', { name: 'Read' }).click();
  await page.getByRole('button', { name: 'Read Eksempel' }).click();
  const word = page.locator('.read-word').filter({ hasText: /^bor$/ });
  await word.click({ button: 'right' });
  await page.getByRole('button', { name: 'Link word' }).click();
  const search = page.getByRole('searchbox', { name: 'Search existing words' });
  await expect(page.getByRole('button', { name: 'Unlink word' })).toHaveCount(0);
  await expect(search).toHaveValue('bor');
  await expect(page.getByText('No words found. Try a different search.')).toBeVisible();
  await search.fill('city');
  await expect(page.getByRole('button', { name: /en by.*city/ })).toBeVisible();
  await page.getByRole('button', { name: /en by.*city/ }).click();
  await expect(word).toHaveClass(/is-matched/);
  await word.click();
  await expect(page.locator('#read-study-sheet')).toBeVisible();
  await page.reload();
  await page.getByRole('tab', { name: 'Read' }).click();
  await page.getByRole('button', { name: 'Read Eksempel' }).click();
  await expect(word).toHaveClass(/is-matched/);
  const activate = locator => testInfo.project.name === 'mobile' ? locator.tap() : locator.click();
  await word.click({ button: 'right' });
  await activate(page.locator('#read-word-menu').getByRole('button', { name: 'Unlink word' }));
  await activate(page.locator('.read-link-picker-modal').getByRole('button', { name: 'Unlink word' }));
  await expect(word).not.toHaveClass(/is-matched/);
  await page.reload();
  await page.getByRole('tab', { name: 'Read' }).click();
  await page.getByRole('button', { name: 'Read Eksempel' }).click();
  await expect(word).not.toHaveClass(/is-matched/);
  await word.click({ button: 'right' });
  await expect(page.getByRole('button', { name: 'Link word', exact: true })).toBeVisible();
});

test('deletes the linked card from its reading context menu', async ({ page }) => {
  await seed(page);
  await page.getByRole('tab', { name: 'Read' }).click();
  await page.getByRole('button', { name: 'Read Eksempel' }).click();
  const word = page.locator('.read-word').filter({ hasText: /^bor$/ });
  await word.click({ button: 'right' });
  await page.getByRole('button', { name: 'Link word' }).click();
  await page.getByRole('searchbox', { name: 'Search existing words' }).fill('city');
  await page.getByRole('button', { name: /en by.*city/ }).click();
  await expect(word).toHaveClass(/is-matched/);
  await word.click({ button: 'right' });
  let confirmation = '';
  page.once('dialog', dialog => { confirmation = dialog.message(); return dialog.accept(); });
  await page.getByRole('button', { name: 'Delete word', exact: true }).click();
  await expect(word).not.toHaveClass(/is-matched/);
  expect(confirmation).toContain('en by');
  await page.reload();
  await page.getByRole('tab', { name: 'Read' }).click();
  await page.getByRole('button', { name: 'Read Eksempel' }).click();
  await expect(word).not.toHaveClass(/is-matched/);
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await page.getByRole('tab', { name: 'Words' }).click();
  await expect(page.getByRole('button', { name: 'Edit en by' })).toHaveCount(0);
});
