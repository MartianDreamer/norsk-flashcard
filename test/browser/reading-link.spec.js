import { expect, test } from '@playwright/test';
import { seed } from './fixtures.js';

test('links a word to a card and restores it after reload', async ({ page }) => {
  await seed(page);
  await page.getByRole('tab', { name: 'Read' }).click();
  await page.getByRole('button', { name: 'Read Eksempel' }).click();
  const word = page.locator('.read-word').filter({ hasText: /^bor$/ });
  await word.click({ button: 'right' });
  await page.getByRole('button', { name: 'Link word' }).click();
  const search = page.getByRole('searchbox', { name: 'Search existing words' });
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
  await word.click();
  await expect(page.locator('#read-study-sheet')).toBeVisible();
});
