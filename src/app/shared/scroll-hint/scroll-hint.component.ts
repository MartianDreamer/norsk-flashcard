import { Component, afterRenderEffect, input, signal } from '@angular/core';
import { fromEvent } from 'rxjs';

@Component({
  styleUrl: './scroll-hint.component.css',
  selector: 'div[appScroll]',
  host: { class: 'scroll-wrap', '[class.can-scroll-up]': 'up()', '[class.can-scroll-down]': 'down()' },
  template: `
    <ng-content />
    <button type="button" class="scroll-down-cue" aria-label="Scroll down" title="Scroll down" (click)="scrollDown($event)">
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
        <polyline points="6 9 12 15 18 9"></polyline>
      </svg>
    </button>
  `
})
export class ScrollHint {
  readonly appScroll = input.required<HTMLElement>();
  readonly up = signal(false);
  readonly down = signal(false);

  constructor() {
    afterRenderEffect(onCleanup => {
      const target = this.appScroll();
      const measure = () => {
        const max = target.scrollHeight - target.clientHeight;
        this.up.set(max > 6 && target.scrollTop > 6);
        this.down.set(max > 6 && max - target.scrollTop > 6);
      };
      const resize = new ResizeObserver(measure);
      resize.observe(target);
      const content = new MutationObserver(measure);
      content.observe(target, { childList: true, subtree: true, characterData: true, attributes: true });
      const scroll = fromEvent(target, 'scroll', { passive: true }).subscribe(measure);
      measure();
      onCleanup(() => {
        resize.disconnect();
        content.disconnect();
        scroll.unsubscribe();
      });
    });
  }

  scrollDown(event: Event): void {
    event.stopPropagation();
    const target = this.appScroll();
    target.scrollBy({ top: Math.max(120, Math.round(target.clientHeight * 0.65)), behavior: 'smooth' });
  }
}
