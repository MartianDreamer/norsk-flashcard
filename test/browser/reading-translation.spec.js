import { expect, test } from '@playwright/test';
import { seed } from './fixtures.js';

test.use({ serviceWorkers: 'block' });

test('translates selected reading text and offers a fallback on failure', async ({ page }) => {
  await seed(page);
  await page.route('https://translate.googleapis.com/translate_a/single**', route => {
    expect(route.request().url()).toContain('sl=no');
    expect(route.request().url()).toContain('tl=en');
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([[['I', 'Jeg']]]) });
  });
  await page.getByRole('tab', { name: 'Read' }).click();
  await page.getByRole('button', { name: 'Read Eksempel' }).click();
  const word = page.locator('.read-word[data-word="Jeg"]');
  await word.click({ button: 'right' });
  await page.getByRole('button', { name: 'Translate', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Translation' });
  await expect(dialog).toBeVisible();
  await expect(dialog.locator('.read-translation-result')).toHaveText('I');
  await expect(dialog.locator('.read-translation-text').first()).toHaveText('Jeg');
  await dialog.getByRole('button', { name: 'Close' }).click();

  await page.unrouteAll();
  await page.route('https://translate.googleapis.com/translate_a/single**', route => route.fulfill({ status: 503 }));
  await word.click({ button: 'right' });
  await page.getByRole('button', { name: 'Translate', exact: true }).click();
  await expect(dialog.getByRole('alert')).toHaveText('Google Translate returned 503.');
  await page.route('https://translate.google.com/**', route => route.fulfill({ contentType: 'text/html', body: '<h1>Google Translate</h1>' }));
  await dialog.getByRole('button', { name: 'Open in Google Translate' }).click();
  await expect(page).toHaveURL(/https:\/\/translate\.google\.com\/\?.*text=Jeg/);
  await expect(page.getByRole('heading', { name: 'Google Translate' })).toBeVisible();
});

test('shows a connection error when translation cannot be reached', async ({ page }) => {
  await seed(page);
  await page.route('https://translate.googleapis.com/translate_a/single**', route => route.abort('failed'));
  await page.getByRole('tab', { name: 'Read' }).click();
  await page.getByRole('button', { name: 'Read Eksempel' }).click();
  await page.locator('.read-word[data-word="Jeg"]').click({ button: 'right' });
  await page.getByRole('button', { name: 'Translate', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Translation' });
  await expect(dialog.getByRole('alert')).toHaveText('Could not connect to Google Translate.');
  await expect(dialog.getByRole('button', { name: 'Open in Google Translate' })).toBeEnabled();
});

test('shows an invalid response error when Google returns a non-translation page', async ({ page }) => {
  await seed(page);
  await page.route('https://translate.googleapis.com/translate_a/single**', route =>
    route.fulfill({ status: 200, contentType: 'text/html', body: '<h1>Unavailable</h1>' }));
  await page.getByRole('tab', { name: 'Read' }).click();
  await page.getByRole('button', { name: 'Read Eksempel' }).click();
  await page.locator('.read-word[data-word="Jeg"]').click({ button: 'right' });
  await page.getByRole('button', { name: 'Translate', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Translation' }).getByRole('alert'))
    .toHaveText('Google Translate returned an invalid response.');
});

test('translates a selection across sentences', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'Mouse drag interaction');
  await seed(page);
  await page.route('https://translate.googleapis.com/translate_a/single**', route => {
    expect(new URL(route.request().url()).searchParams.get('q')).toBe('Jeg bor i en by. I dag skinner sola');
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([[['I live in a city. Today the sun shines.', 'Jeg bor i en by. I dag skinner sola']]]) });
  });
  await page.getByRole('tab', { name: 'Read' }).click();
  await page.getByRole('button', { name: 'Read Eksempel' }).click();
  const words = page.locator('#read-paragraph .read-word');
  const first = await words.first().boundingBox();
  const last = await words.nth(8).boundingBox();
  await page.mouse.move(first.x + first.width / 2, first.y + first.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(350);
  await page.mouse.move(last.x + last.width / 2, last.y + last.height / 2, { steps: 8 });
  await page.mouse.up();
  await page.getByRole('button', { name: 'Translate', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Translation' });
  await expect(dialog.locator('.read-translation-result')).toHaveText('I live in a city. Today the sun shines.');
});

test('asks Gemini for another translation inside the dialog', async ({ page }) => {
  await seed(page);
  await page.evaluate(() => localStorage.setItem('norsk_flashkort_gemini_key', 'test-key'));
  let prompt = '';
  await page.route('https://translate.googleapis.com/translate_a/single**', route =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([[['I', 'Jeg']]]) }));
  await page.route('https://generativelanguage.googleapis.com/**', route => {
    prompt = route.request().postDataJSON().contents[0].parts[0].text;
    return route.fulfill({ json: { candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify({ translation: 'Me' }) }] } }] } });
  });
  await page.getByRole('tab', { name: 'Read' }).click();
  await page.getByRole('button', { name: 'Read Eksempel' }).click();
  await page.locator('.read-word[data-word="Jeg"]').click({ button: 'right' });
  await page.getByRole('button', { name: 'Translate', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Translation' });
  await expect(dialog.locator('.read-translation-result')).toHaveText('I');
  await dialog.getByRole('button', { name: 'Ask AI' }).click();
  await expect(dialog.locator('.read-translation-ai-result')).toHaveText('Me');
  expect(prompt).toContain('Norwegian Bokmål text into English');
  expect(prompt).toContain('TEXT:\nJeg');
  await page.evaluate(() => localStorage.removeItem('norsk_flashkort_gemini_key'));
  await dialog.getByRole('button', { name: 'Ask AI' }).click();
  await expect(dialog.getByRole('alert')).toHaveText('Enter your Gemini API key in Settings to translate with AI.');
  await expect(dialog.locator('.read-translation-text').filter({ hasText: 'I' })).toBeVisible();
});
