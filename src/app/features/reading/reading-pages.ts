import { DestroyRef, Directive, ElementRef, afterRenderEffect, computed, inject, input, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { animationFrameScheduler, fromEvent, merge, take, type Subscription } from 'rxjs';

export interface ReadingAnchor {
  element: HTMLElement;
  position: number;
}

@Directive({
  selector: '[appReadingPages]',
  exportAs: 'readingPages',
  host: {
    '(pointerdown)': 'start($event)',
    '(pointermove)': 'move($event)',
    '(pointerup)': 'finish($event)',
    '(pointercancel)': 'finish($event, true)',
    '(keydown.arrowleft)': 'keyboard($event, -1)',
    '(keydown.arrowright)': 'keyboard($event, 1)',
    '(focusin)': 'followFocus($event)',
    '(scroll)': 'scrolled()'
  }
})
export class ReadingPages {
  readonly appReadingPages = input.required<boolean>();
  readonly markdown = input(false);
  readonly initialPosition = input(0);
  readonly viewport = input.required<HTMLElement>();
  readonly paragraph = input.required<HTMLElement>();
  readonly anchors = input.required<readonly ReadingAnchor[]>();
  readonly changed = output<void>();
  readonly positionChange = output<number>();
  readonly index = signal(0);
  readonly count = signal(1);
  readonly width = signal(0);
  readonly height = signal(0);
  readonly lineHeight = signal<number | null>(null);
  readonly ready = signal(false);
  readonly swiping = signal(false);
  private readonly displacement = signal(0);
  private readonly restoreRevision = signal(0);
  private readonly stride = computed(() => this.width() + 32);
  readonly transform = computed(() => this.appReadingPages() ?
    `translate3d(${-this.index() * this.stride() + this.displacement()}px, 0, 0)` : null);
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly destroy = inject(DestroyRef);
  private motion?: Animation;
  private pointer?: { id: number; x: number; y: number; time: number; locked: boolean };
  private frame?: Subscription;
  private anchor = 0;
  private restoring = true;

  constructor() {
    let initialPosition: number | undefined;
    let initialMarkdown: boolean | undefined;
    afterRenderEffect(onCleanup => {
      const paginated = this.appReadingPages();
      const markdown = this.markdown();
      const position = this.initialPosition();
      this.restoreRevision();
      if (position !== initialPosition || markdown !== initialMarkdown) {
        this.anchor = Number.isSafeInteger(position) && position >= 0 ? position : 0;
        initialPosition = position;
        initialMarkdown = markdown;
      }
      this.restoring = true;
      this.ready.set(false);
      const viewport = this.viewport();
      const paragraph = this.paragraph();
      let previousWidth = 0;
      let previousHeight = 0;
      let previousLineHeight: number | null = null;
      let initialized = false;
      const refresh = () => {
        this.frame?.unsubscribe();
        this.frame = animationFrameScheduler.schedule(() => {
          if (!viewport.clientWidth || !viewport.clientHeight) return;
          const resized = previousWidth !== viewport.clientWidth || previousHeight !== viewport.clientHeight;
          previousWidth = viewport.clientWidth;
          previousHeight = viewport.clientHeight;
          if (!paginated) {
            this.lineHeight.set(null);
            if (!initialized || resized) this.restoreContinuous();
            initialized = true;
            this.restoring = false;
            this.ready.set(true);
            return;
          }
          this.width.set(viewport.clientWidth);
          this.height.set(viewport.clientHeight);
          // In the iOS installed app, distribute the leftover fraction of a line
          // across the page so it does not collect at the bottom.
          const standalone = (navigator as Navigator & { standalone?: boolean }).standalone === true;
          const fontSize = parseFloat(getComputedStyle(paragraph).fontSize);
          const baseLineHeight = fontSize * 1.9;
          const lines = Math.floor((viewport.clientHeight - 1) / baseLineHeight);
          const lineHeight = !markdown && standalone && lines > 0 ? (viewport.clientHeight - 1) / lines : null;
          const lineHeightChanged = previousLineHeight !== lineHeight;
          previousLineHeight = lineHeight;
          this.lineHeight.set(lineHeight);
          // Measure after the template has applied the new column dimensions.
          this.frame = animationFrameScheduler.schedule(() => {
            if (!viewport.clientWidth || !viewport.clientHeight) return;
            const count = Math.max(1, 1 + Math.round((paragraph.scrollWidth - this.width()) / this.stride()));
            const changed = count !== this.count();
            this.count.set(count);
            if (!initialized || resized || changed || lineHeightChanged || markdown) this.restorePage();
            initialized = true;
            this.restoring = false;
            this.ready.set(true);
          });
        });
      };
      const resize = new ResizeObserver(refresh);
      resize.observe(viewport);
      if (!paginated) resize.observe(this.element);
      const updates = new MutationObserver(refresh);
      updates.observe(paragraph, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['data-font-size', 'data-font'] });
      paragraph.addEventListener('load', refresh, true);
      paragraph.addEventListener('error', refresh, true);
      refresh();
      onCleanup(() => {
        resize.disconnect();
        updates.disconnect();
        paragraph.removeEventListener('load', refresh, true);
        paragraph.removeEventListener('error', refresh, true);
        this.frame?.unsubscribe();
        this.motion?.cancel();
      });
    });
  }

  restore(): void {
    // The browser can reset scroll offsets when a route is detached.
    this.restoring = true;
    this.restoreRevision.update(revision => revision + 1);
  }

  private storeAnchor(index: number): void {
    if (index === this.anchor) return;
    this.anchor = index;
    this.positionChange.emit(index);
  }

  private elementAtAnchor(): HTMLElement | undefined {
    return this.anchors().find(anchor => anchor.position >= this.anchor)?.element;
  }

  private restoreContinuous(): void {
    if (!this.anchor) { this.element.scrollTop = 0; return; }
    const element = this.elementAtAnchor();
    if (element) this.element.scrollTop += element.getBoundingClientRect().top - this.element.getBoundingClientRect().top - 18;
  }

  private restorePage(): void {
    const element = this.anchor ? this.elementAtAnchor() : undefined;
    this.index.set(element ? Math.min(this.count() - 1, Math.max(0, this.pageFor(element))) : 0);
  }

  private pageFor(element: HTMLElement, origin = this.paragraph().getBoundingClientRect().left): number {
    const rect = element.getClientRects()[0] ?? element.getBoundingClientRect();
    return Math.floor((rect.left - origin + 2) / this.stride());
  }

  private savePage(target: number): void {
    if (!target) { this.storeAnchor(0); return; }
    const origin = this.paragraph().getBoundingClientRect().left;
    const anchor = this.anchors().find(({ element }) => this.pageFor(element, origin) === target);
    if (anchor) this.storeAnchor(anchor.position);
  }

  scrolled(): void {
    if (this.restoring || this.appReadingPages() || !this.element.clientHeight) return;
    const top = this.element.getBoundingClientRect().top + 18;
    const anchor = this.anchors().find(({ element }) => element.getBoundingClientRect().bottom > top);
    if (anchor) this.storeAnchor(this.element.scrollTop ? anchor.position : 0);
  }

  turn(delta: number): void {
    if (!this.appReadingPages() || this.motion) return;
    const target = Math.min(this.count() - 1, Math.max(0, this.index() + delta));
    const from = this.transform();
    const changed = target !== this.index();
    this.index.set(target);
    this.displacement.set(0);
    const to = this.transform();
    if (changed) { this.savePage(target); this.changed.emit(); }
    if (!from || !to || from === to || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const motion = this.paragraph().animate([{ transform: from }, { transform: to }],
      { duration: 220, easing: 'cubic-bezier(.22,1,.36,1)' });
    this.motion = motion;
    merge(fromEvent(motion, 'finish'), fromEvent(motion, 'cancel')).pipe(
      take(1), takeUntilDestroyed(this.destroy)
    ).subscribe(() => { if (this.motion === motion) this.motion = undefined; });
  }

  keyboard(event: Event, delta: number): void {
    if (!this.appReadingPages()) return;
    event.preventDefault();
    this.turn(delta);
  }

  followFocus(event: FocusEvent): void {
    if (!this.appReadingPages() || !(event.target instanceof HTMLElement) ||
        !this.paragraph().contains(event.target)) return;
    const target = this.pageFor(event.target.closest('pre, table') ?? event.target);
    if (target >= 0 && target < this.count() && target !== this.index()) {
      this.index.set(target);
      this.savePage(target);
    }
  }

  start(event: PointerEvent): void {
    if (!this.appReadingPages() || this.motion || !event.isPrimary || event.button !== 0) return;
    const block = event.target instanceof Element ? event.target.closest('pre, table') : null;
    if (block && block.scrollWidth > block.clientWidth) return;
    this.pointer = { id: event.pointerId, x: event.clientX, y: event.clientY, time: event.timeStamp, locked: false };
  }

  cancelPending(): void { if (!this.pointer?.locked) this.pointer = undefined; }

  move(event: PointerEvent): void {
    const pointer = this.pointer;
    if (!pointer || pointer.id !== event.pointerId) return;
    const x = event.clientX - pointer.x;
    const y = event.clientY - pointer.y;
    if (!pointer.locked) {
      if (Math.hypot(x, y) <= 10) return;
      if (Math.abs(x) <= Math.abs(y) * 1.25) { this.pointer = undefined; return; }
      pointer.locked = true;
      this.swiping.set(true);
      this.element.setPointerCapture(event.pointerId);
      this.changed.emit();
    }
    const atEdge = x > 0 ? this.index() === 0 : this.index() === this.count() - 1;
    this.displacement.set(Math.max(-this.stride(), Math.min(this.stride(), x * (atEdge ? .22 : 1))));
  }

  finish(event: PointerEvent, canceled = false): void {
    const pointer = this.pointer;
    if (!pointer || pointer.id !== event.pointerId) return;
    this.pointer = undefined;
    if (!pointer.locked) return;
    this.swiping.set(false);
    if (this.element.hasPointerCapture(event.pointerId)) this.element.releasePointerCapture(event.pointerId);
    const x = event.clientX - pointer.x;
    const distance = Math.abs(x);
    const velocity = distance / Math.max(1, event.timeStamp - pointer.time);
    const turn = !canceled && (distance >= Math.min(80, this.width() * .25) || (distance >= 32 && velocity > .6));
    this.turn(turn ? -Math.sign(x) : 0);
  }
}
