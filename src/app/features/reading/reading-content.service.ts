import { DOCUMENT } from '@angular/common';
import { Injectable, SecurityContext, inject } from '@angular/core';
import { DomSanitizer } from '@angular/platform-browser';
import { renderMarkdown } from '../../../backend/markdown';
import type { SavedText } from '../../../backend/models';
import { hashText, tokenize } from '../../../backend/passage';

export interface ReadingPassage {
  text: string;
  hash: string;
  markdown?: DocumentFragment;
}

export function usesMarkdown(item: Pick<SavedText, 'format' | 'viewFormat'>): boolean {
  return item.viewFormat === 'markdown' || (!item.viewFormat && item.format === 'markdown');
}

const collapseSoftBreaks = (text: string) => text.replace(/[\t\n\r\f]/g, ' ');

@Injectable({ providedIn: 'root' })
export class ReadingContent {
  private readonly document = inject(DOCUMENT);
  private readonly sanitizer = inject(DomSanitizer);

  parse(source: string, markdown: boolean): ReadingPassage {
    const hash = hashText(source);
    if (!markdown) return { text: source, hash };

    const template = this.document.createElement('template');
    template.innerHTML = this.sanitizer.sanitize(SecurityContext.HTML, renderMarkdown(source)) ?? '';
    const fragment = template.content;
    const runs: { node: Text; start: number; end: number }[] = [];
    let text = '';

    const collect = (parent: Node): void => {
      for (const node of parent.childNodes) {
        if (node.nodeType === Node.TEXT_NODE) {
          const start = text.length;
          // HTML collapses soft Markdown line breaks to spaces.
          text += collapseSoftBreaks((node as Text).data);
          runs.push({ node: node as Text, start, end: text.length });
        } else if (node instanceof Element) {
          if (node.matches('a')) {
            // Keep link labels in the reading context and leave the anchor clickable.
            text += collapseSoftBreaks(node.textContent ?? '');
            continue;
          }
          if (node.matches('pre, img, br, hr, input')) {
            text += '\n';
            continue;
          }
          const block = node.matches('blockquote, h1, h2, h3, h4, h5, h6, p, li, td, th');
          if (block) text += '\n';
          collect(node);
          if (block) text += '\n';
        }
      }
    };
    collect(fragment);

    const tokens = tokenize(text);
    let index = 0;
    let tokenStart = 0;
    for (const { node, start, end } of runs) {
      const pieces = this.document.createDocumentFragment();
      for (; index < tokens.length && tokenStart < end; index++) {
        const token = tokens[index];
        const tokenEnd = tokenStart + token.text.length;
        if (tokenEnd > start) {
          const part = node.data.slice(Math.max(tokenStart - start, 0), tokenEnd - start);
          if (token.type === 'sep' && (token.text.includes('\n') || index === 0 || index === tokens.length - 1)) {
            pieces.append(part);
          } else {
            const span = this.document.createElement('span');
            span.dataset['idx'] = String(index);
            span.textContent = part;
            span.className = token.type === 'word' ? 'read-word' : 'read-sep';
            if (token.type === 'word') {
              span.dataset['word'] = token.text;
              // Inline formatting can split one word across several text nodes.
              if (tokenStart >= start) {
                span.tabIndex = 0;
                span.setAttribute('role', 'button');
                if (part !== token.text) span.setAttribute('aria-label', token.text);
              }
            }
            pieces.append(span);
          }
        }
        if (tokenEnd > end) break;
        tokenStart = tokenEnd;
      }
      node.replaceWith(pieces);
    }
    return { text, hash: `md-${hash}`, markdown: fragment };
  }
}
