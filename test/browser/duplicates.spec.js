import { expect, test } from '@playwright/test';
import { seed } from './fixtures.js';

test('reviews and deletes a possible duplicate across categories', async ({ page }, testInfo) => {
  const activate = locator => testInfo.project.name === 'mobile' ? locator.tap() : locator.click();
  await seed(page, [{ sheet: 'misc', row: 4, values: ['town', 'by', 'Place'], rate: null }]);
  await activate(page.getByRole('tab', { name: 'Words' }));
  await activate(page.getByRole('button', { name: 'Review possible duplicates' }));
  await expect(page.getByText('Norwegian: Same base form')).toBeVisible();
  await expect(page.getByText('town', { exact: true })).toBeVisible();
  page.once('dialog', dialog => dialog.accept());
  await activate(page.getByRole('button', { name: 'Delete by', exact: true }));
  await expect(page.getByText('No possible duplicates found.')).toBeVisible();
  await activate(page.getByRole('button', { name: 'Back to all words' }));
  await expect(page.getByText('en by', { exact: true })).toBeVisible();
  await expect(page.getByText('town', { exact: true })).toHaveCount(0);
});
