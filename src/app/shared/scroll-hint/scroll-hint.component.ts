import { Component, afterRenderEffect, input, signal } from '@angular/core';
import { fromEvent, merge } from 'rxjs';

@Component({
  styleUrl: './scroll-hint.component.css',
  selector: 'div[appScroll]',
  host: { class: 'scroll-wrap', '[class.can-scroll-up]': 'up()', '[class.can-scroll-down]': 'down()' },
  template: `
    <ng-content />
    <button type="button" class="scroll-cue scroll-up-cue" aria-label="Scroll up" title="Scroll up" (click)="scroll($event, -1)">
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <polyline points="6 15 12 9 18 15"></polyline>
      </svg>
    </button>
    <button type="button" class="scroll-cue scroll-down-cue" aria-label="Scroll down" title="Scroll down" (click)="scroll($event, 1)">
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <polyline points="6 9 12 15 18 9"></polyline>
      </svg>
    </button>
  `
})
export class ScrollHint {
  readonly appScroll = input.required<HTMLElement>();
  readonly scrollHints = input(true);
  readonly up = signal(false);
  readonly down = signal(false);

  constructor() {
    afterRenderEffect(onCleanup => {
      const target = this.appScroll();
      if (!this.scrollHints()) {
        this.up.set(false);
        this.down.set(false);
        return;
      }
      const measure = () => {
        const max = target.scrollHeight - target.clientHeight;
        this.up.set(max > 6 && target.scrollTop > 6);
        this.down.set(max > 6 && max - target.scrollTop > 6);
      };
      const resize = new ResizeObserver(measure);
      resize.observe(target);
      const observedChildren = new Set<Element>();
      const observeChildren = () => {
        const children = new Set(target.children);
        for (const child of observedChildren) {
          if (children.has(child)) continue;
          resize.unobserve(child);
          observedChildren.delete(child);
        }
        for (const child of children) {
          if (observedChildren.has(child)) continue;
          resize.observe(child);
          observedChildren.add(child);
        }
      };
      const content = new MutationObserver(records => {
        if (records.some(record => record.target === target && record.type === 'childList')) observeChildren();
        measure();
      });
      content.observe(target, { childList: true, subtree: true, characterData: true, attributes: true });
      const changes = merge(fromEvent(target, 'scroll', { passive: true }), fromEvent(target, 'input')).subscribe(measure);
      observeChildren();
      measure();
      onCleanup(() => {
        resize.disconnect();
        content.disconnect();
        changes.unsubscribe();
      });
    });
  }

  scroll(event: Event, direction: -1 | 1): void {
    event.stopPropagation();
    const target = this.appScroll();
    const behavior = matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth';
    target.scrollBy({ top: direction * Math.max(1, Math.round(target.clientHeight * 0.65)), behavior });
  }
}
