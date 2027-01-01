import { expect, test } from '@playwright/test';
import { seed } from './fixtures.js';

test('keeps the Words and Read views and their unsaved edits when switching tabs', async ({ page, isMobile }) => {
  const activate = tab => isMobile ? tab.tap() : tab.click();
  await seed(page);
  const words = page.getByRole('tab', { name: 'Words', exact: true });
  const read = page.getByRole('tab', { name: 'Read', exact: true });
  const study = page.getByRole('tab', { name: 'Study', exact: true });
  await activate(words);
  await page.getByRole('button', { name: 'Edit en by', exact: true }).click();
  const english = page.getByRole('textbox', { name: 'English', exact: true });
  await english.fill('unsaved word');

  await activate(read);
  await page.getByRole('button', { name: 'Edit Eksempel', exact: true }).click();
  const text = page.locator('#read-editor-text');
  await text.fill('Unsaved text.');
  await activate(study);
  await page.keyboard.press('Escape');

  await activate(words);
  await expect(english).toHaveValue('unsaved word');
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await page.getByText('en by', { exact: true }).click();
  await expect(page.locator('#word-detail-no')).toHaveText('en by');

  await activate(read);
  await expect(text).toHaveValue('Unsaved text.');
  await page.getByRole('button', { name: 'Close text editor' }).click();
  await page.getByRole('button', { name: 'Read Eksempel' }).click();
  const phrase = page.locator('.read-word', { hasText: /^by$/i });
  await expect(phrase).toHaveClass(/is-matched/);
  await phrase.click();
  await page.locator('#read-study-card').click();
  await expect(page.locator('#read-study-answer')).toBeVisible();

  await activate(words);
  await expect(page.locator('#word-detail-no')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#word-detail-sheet')).toBeHidden();

  await page.goBack();
  await expect(page.locator('#read-study-answer')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#read-study-sheet')).toBeHidden();
  await expect(phrase).toBeVisible();
});

test('continues the study countdown while another tab is open', async ({ page }) => {
  await seed(page);
  await page.getByRole('tab', { name: 'Settings' }).click();
  const setting = page.getByRole('button', { name: 'Auto-reveal timer' });
  await setting.click();
  await page.getByRole('menuitemradio', { name: '10s', exact: true }).click();
  await expect(setting).toHaveAccessibleDescription('10s');
  await page.clock.install();
  const study = page.getByRole('tab', { name: 'Study', exact: true });
  const words = page.getByRole('tab', { name: 'Words', exact: true });
  await study.click();
  await page.getByRole('button', { name: 'Start study session' }).click();
  const countdown = page.getByLabel('Auto-reveal countdown');
  await expect(countdown).toHaveText('10s');
  const prompt = await page.locator('#english-word').textContent();
  await words.click();
  await page.clock.runFor(5000);

  await study.click();
  await expect(countdown).toHaveText(/^[1-5]s$/);
  await expect(page.locator('#english-word')).toHaveText(prompt);
  await words.click();
  await page.clock.runFor(5000);
  await study.click();
  await expect(page.locator('#answer-box')).toBeVisible();
  await expect(page.locator('#progress')).toHaveText('1 / 3');
});

test('keeps separate Add Word forms open in Words and Read', async ({ page, isMobile }) => {
  const activate = control => isMobile ? control.tap() : control.click();
  await seed(page);
  const words = page.getByRole('tab', { name: 'Words', exact: true });
  const read = page.getByRole('tab', { name: 'Read', exact: true });
  const study = page.getByRole('tab', { name: 'Study', exact: true });
  const form = page.getByRole('form', { name: 'Add word' });
  const english = form.getByRole('textbox', { name: 'English', exact: true });
  await activate(words);
  await activate(page.getByRole('button', { name: 'Add new word' }));
  await english.fill('window');

  await activate(read);
  await activate(page.getByRole('button', { name: 'Read Eksempel' }));
  await page.locator('.read-word', { hasText: /^bor$/ }).click({ button: 'right' });
  await activate(page.getByRole('button', { name: 'Add with context', exact: true }));
  await expect(form.locator('#f-1')).toHaveValue('bor');
  await english.fill('live');

  await activate(study);
  await expect(form).toBeHidden();
  await page.keyboard.press('Escape');
  await activate(words);
  await expect(english).toHaveValue('window');
  await activate(page.getByRole('button', { name: 'Close add word sheet' }));

  await activate(read);
  await expect(english).toHaveValue('live');
  await expect(form.locator('#f-1')).toHaveValue('bor');
  await activate(page.getByRole('button', { name: 'Close add word sheet' }));
  await expect(page.getByRole('region', { name: 'Eksempel', exact: true })).toBeVisible();
});
