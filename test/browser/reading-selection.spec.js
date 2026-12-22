import { expect, test } from '@playwright/test';
import { seed } from './fixtures.js';

test('long selections keep reading actions while limiting context and sentence actions', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'Mouse drag interaction');
  await seed(page);
  await page.getByRole('tab', { name: 'Read' }).click();
  await page.getByRole('button', { name: 'Read Eksempel' }).click();

  const words = page.locator('#read-paragraph .read-word');
  const dragSelection = async (last) => {
    const firstBox = await words.nth(0).boundingBox();
    const lastBox = await words.nth(last).boundingBox();
    await page.mouse.move(firstBox.x + firstBox.width / 2, firstBox.y + firstBox.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(350);
    await page.mouse.move(lastBox.x + lastBox.width / 2, lastBox.y + lastBox.height / 2, { steps: 8 });
    await page.mouse.up();
  };

  await dragSelection(4);
  await expect(page.locator('#read-paragraph .read-word.is-holding')).toHaveCount(5);
  await expect(page.getByRole('button', { name: 'Add with context' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Read sentence' })).toBeEnabled();
  await page.keyboard.press('Escape');

  await dragSelection(8);
  await expect(page.locator('#read-paragraph .read-word.is-holding')).toHaveCount(9);
  await expect(page.getByRole('button', { name: 'Read sentence' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Read aloud' })).toBeEnabled();
  await page.getByRole('button', { name: 'Read aloud' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Reading selection…' })).toBeVisible();
});
