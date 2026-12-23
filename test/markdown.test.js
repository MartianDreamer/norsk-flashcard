import test from 'node:test';
import assert from 'node:assert/strict';
import { firstMarkdownHeading, renderMarkdown } from '../src/backend/markdown.ts';

test('renders common Markdown structure', () => {
  const html = renderMarkdown('# Hei verden\n\n- **God** dag\n- _Takk_\n\n```\n<code>\n```');
  assert.match(html, /<h1>Hei verden<\/h1>/);
  assert.match(html, /<ul>\s*<li><strong>God<\/strong> dag<\/li>\s*<li><em>Takk<\/em><\/li>\s*<\/ul>/);
  assert.match(html, /<pre><code>&lt;code&gt;\s*<\/code><\/pre>/);
});

test('escapes raw HTML and unsafe links', () => {
  const html = renderMarkdown('<script>alert(1)</script>\n\n[bad](javascript:alert) [good](https://example.com)');
  assert.doesNotMatch(html, /<script|href="javascript:/);
  assert.match(html, /&lt;script&gt;/);
  assert.match(html, /href="https:\/\/example.com"/);
});

test('finds the first H1–H6 title and strips inline Markdown', () => {
  assert.deepEqual(firstMarkdownHeading('# En liten tur\n\nBody'), { depth: 1, title: 'En liten tur' });
  assert.deepEqual(firstMarkdownHeading('En liten tur\n===\n\nBody'), { depth: 1, title: 'En liten tur' });
  assert.deepEqual(firstMarkdownHeading('Intro\n\n### A **bold** [title](https://example.com)\n'), { depth: 3, title: 'A bold title' });
  assert.deepEqual(firstMarkdownHeading('##### Minor\n\n## Major'), { depth: 5, title: 'Minor' });
  assert.deepEqual(firstMarkdownHeading('###### Smallest'), { depth: 6, title: 'Smallest' });
  assert.deepEqual(firstMarkdownHeading('## Salt &amp; pepper'), { depth: 2, title: 'Salt & pepper' });
  assert.equal(firstMarkdownHeading('No heading here'), null);
});
