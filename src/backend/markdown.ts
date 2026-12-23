import { Marked, type Token } from 'marked';

const escapeHtml = (text: string): string => text.replace(/[&<>"']/g, character => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[character]!);

const markdown = new Marked({
  gfm: true,
  renderer: {
    html({ text }) { return escapeHtml(text); },
    link({ href, text, tokens }) {
      if (!/^(https?:\/\/|mailto:)/i.test(href)) return escapeHtml(text);
      return `<a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">${this.parser.parseInline(tokens)}</a>`;
    },
    image({ href, text }) {
      if (!/^https?:\/\//i.test(href)) return escapeHtml(text);
      return `<img src="${escapeHtml(href)}" alt="${escapeHtml(text)}">`;
    }
  }
});

export function renderMarkdown(text: string): string {
  return markdown.parse(text, { async: false });
}

function plainHeadingText(tokens: Token[]): string {
  return tokens.map(token => {
    if ('tokens' in token && token.tokens?.length) return plainHeadingText(token.tokens);
    if (token.type === 'html') return '';
    if (token.type === 'br') return ' ';
    return 'text' in token ? String(token.text) : '';
  }).join('');
}

function decodeHeadingEntities(text: string): string {
  const named: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
  return text.replace(/&(#(?:x[\da-f]+|\d+)|amp|lt|gt|quot|apos|nbsp);/gi, (match, entity: string) => {
    if (entity[0] !== '#') return named[entity.toLowerCase()] ?? match;
    const code = entity[1]?.toLowerCase() === 'x'
      ? parseInt(entity.slice(2), 16) : parseInt(entity.slice(1), 10);
    return code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff)
      ? String.fromCodePoint(code) : match;
  });
}

export function firstMarkdownHeading(text: string): { depth: number; title: string } | null {
  for (const token of markdown.lexer(text)) {
    if (token.type !== 'heading') continue;
    const title = decodeHeadingEntities(plainHeadingText(token.tokens ?? [])).replace(/\s+/g, ' ').trim();
    if (title) return { depth: token.depth, title };
  }
  return null;
}
