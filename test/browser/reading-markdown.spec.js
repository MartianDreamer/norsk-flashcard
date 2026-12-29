import { expect, test } from '@playwright/test';
import { importReadingMarkdown, seed } from './fixtures.js';

test('checks and links words in formatted Markdown', async ({ page }, testInfo) => {
  await seed(page);
  await importReadingMarkdown(page, [
    '# En **by**', '', 'Jeg bor i en by. *I* **dag** ser jeg bl**å**bær &amp; sola.', '',
    '- Endelig', '- [Se kilden](https://example.com/kilde)', '', '```js', 'today()', '```'
  ].join('\n'));

  const markdown = page.locator('.read-markdown-body');
  const stats = page.locator('#read-stats-text');
  const activate = locator => testInfo.project.name === 'mobile' ? locator.tap() : locator.click();
  await expect(markdown.getByRole('heading', { name: 'En by' })).toBeVisible();
  await expect(markdown.getByRole('link', { name: 'Se kilden' })).toHaveAttribute('href', 'https://example.com/kilde');
  await expect(markdown.locator('pre code')).toHaveText('today()');
  await expect(stats).toHaveText('3 matched · 12 unique');

  const phraseEnd = markdown.locator('strong .read-word[data-word="dag"]');
  await expect(phraseEnd).toHaveClass(/is-phrase-end/);
  await expect(phraseEnd).toHaveCSS('background-color', 'rgb(241, 245, 249)');
  await activate(phraseEnd);
  await expect(page.locator('#read-study-prompt')).toHaveText('i dag');
  await activate(page.locator('#read-study-card'));
  await expect(page.locator('#read-study-no')).toHaveText('today');
  await page.keyboard.press('3');
  await expect(phraseEnd).toHaveClass(/is-rated-3/);
  await expect(page.locator('#read-study-sheet')).toBeHidden();

  const word = markdown.getByRole('button', { name: 'blåbær', exact: true });
  await word.press('Shift+F10');
  await expect(page.getByRole('dialog', { name: 'Actions for blåbær' })).toBeVisible();
  await activate(page.getByRole('button', { name: 'Link word' }));
  await page.getByRole('searchbox', { name: 'Search existing words' }).fill('city');
  await activate(page.getByRole('button', { name: /en by.*city/ }));
  await expect(word).toHaveClass(/is-matched/);

  await activate(page.getByRole('button', { name: 'Markdown display options' }));
  await activate(page.getByRole('button', { name: 'Plain text', exact: true }));
  await expect(markdown).toBeHidden();
  await activate(page.getByRole('button', { name: 'Plain text display options' }));
  await activate(page.getByRole('button', { name: 'Markdown', exact: true }));
  await expect(word).toHaveClass(/is-matched/);
  await expect(stats).toHaveText('4 matched · 12 unique');
  await page.reload();
  await activate(page.getByRole('button', { name: 'Read En by' }));
  await expect(word).toHaveClass(/is-matched/);
  await activate(markdown.locator('strong .read-word[data-word="blåbær"]'));
  await expect(page.locator('#read-study-prompt')).toHaveText('blåbær');
});

test('paginates formatted Markdown and remembers its position across formats and reloads', async ({ page }) => {
  await seed(page);
  await page.getByRole('tab', { name: 'Settings' }).click();
  await page.getByRole('radio', { name: 'Paginated' }).click();
  await importReadingMarkdown(page, '# Lang Markdown\n\n' + Array.from({ length: 40 }, (_, index) => [
    `## Del ${index + 1}`, '', 'Jeg **bor** i en by. *I dag* skinner sola.', '', '- Et punkt', '- Et annet punkt', ''
  ].join('\n')).join('\n'));

  const surface = page.locator('#read-paragraph-scroll');
  const pages = page.locator('#read-page-count');
  await expect(pages).toHaveText(/^Page 1 of (?:[3-9]|\d{2,})$/);
  await surface.press('ArrowRight');
  await expect(pages).toHaveText(/^Page 2 of /);
  await surface.press('ArrowRight');
  await expect(pages).toHaveText(/^Page 3 of /);

  const viewport = page.locator('#read-page-viewport');
  const index = await viewport.evaluate(element => {
    const bounds = element.getBoundingClientRect();
    return [...element.querySelectorAll('.read-word')].find(word => {
      const rect = word.getBoundingClientRect();
      return rect.left >= bounds.left - 1 && rect.right <= bounds.right + 1 && rect.top < bounds.bottom;
    })?.dataset.idx;
  });
  const anchor = viewport.locator(`.read-markdown-body .read-word[data-idx="${index}"]`);
  await expect(anchor).toBeInViewport();

  await page.getByRole('button', { name: 'Markdown display options' }).click();
  await page.locator('#read-format-alternative').click();
  await expect(pages).toHaveText(/^Page 1 of /);
  await page.getByRole('button', { name: 'Plain text display options' }).click();
  await page.locator('#read-format-alternative').click();
  await expect(pages).toHaveText(/^Page 3 of /);

  await page.reload();
  await page.getByRole('button', { name: 'Read Lang Markdown' }).click();
  await expect(pages).toHaveText(/^Page 3 of /);
  await expect(anchor).toBeInViewport();
  await page.setViewportSize({ width: 680, height: 650 });
  await expect(anchor).toBeInViewport();

  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await page.getByRole('tab', { name: 'Settings' }).click();
  await page.getByRole('radio', { name: 'Continuous' }).click();
  await page.getByRole('tab', { name: 'Read' }).click();
  await page.getByRole('button', { name: 'Read Lang Markdown' }).click();
  await expect(anchor).toBeInViewport();
});

test('restores a Markdown page with a scrollable code block', async ({ page }) => {
  await seed(page);
  await page.getByRole('tab', { name: 'Settings' }).click();
  await page.getByRole('radio', { name: 'Paginated' }).click();
  await importReadingMarkdown(page, '# Kode\n\nEn kort innledning.\n\n~~~\n' +
    'console.log("En linje");\n'.repeat(100) + '~~~\n\nVidere til neste avsnitt.');

  const surface = page.locator('#read-paragraph-scroll');
  const pages = page.locator('#read-page-count');
  const code = page.locator('.read-markdown-body pre');
  await expect(pages).toHaveText(/^Page 1 of 3$/);
  await surface.press('ArrowRight');
  await expect(pages).toHaveText('Page 2 of 3');
  await expect(code).toBeInViewport({ ratio: 0.9 });
  expect(await code.evaluate(element => {
    element.scrollTop = element.scrollHeight;
    return element.scrollTop;
  })).toBeGreaterThan(0);

  await page.reload();
  await page.getByRole('button', { name: 'Read Kode' }).click();
  await expect(pages).toHaveText('Page 2 of 3');
  await expect(code).toBeInViewport({ ratio: 0.9 });
  await surface.press('ArrowRight');
  await expect(pages).toHaveText('Page 3 of 3');
  await expect(page.locator('.read-word[data-word="Videre"]')).toBeInViewport();
});
