import { DestroyRef, Directive, ElementRef, afterRenderEffect, computed, inject, input, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { animationFrameScheduler, fromEvent, merge, take, type Subscription } from 'rxjs';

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
  readonly initialPosition = input(0);
  readonly viewport = input.required<HTMLElement>();
  readonly paragraph = input.required<HTMLElement>();
  readonly wordElements = input.required<readonly ElementRef<HTMLElement>[]>();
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
    afterRenderEffect(onCleanup => {
      const paginated = this.appReadingPages();
      const position = this.initialPosition();
      this.anchor = Number.isSafeInteger(position) && position >= 0 ? position : 0;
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
          const lineHeight = standalone && lines > 0 ? (viewport.clientHeight - 1) / lines : null;
          const lineHeightChanged = previousLineHeight !== lineHeight;
          previousLineHeight = lineHeight;
          this.lineHeight.set(lineHeight);
          // Measure after the template has applied the new column dimensions.
          this.frame = animationFrameScheduler.schedule(() => {
            const count = Math.max(1, 1 + Math.round((paragraph.scrollWidth - this.width()) / this.stride()));
            const changed = count !== this.count();
            this.count.set(count);
            if (!initialized || resized || changed || lineHeightChanged) this.restorePage();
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
      updates.observe(paragraph, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['data-font-size'] });
      refresh();
      onCleanup(() => { resize.disconnect(); updates.disconnect(); this.frame?.unsubscribe(); this.motion?.cancel(); });
    });
  }

  private words(): HTMLElement[] {
    return this.wordElements().map(word => word.nativeElement);
  }

  private storeAnchor(index: number): void {
    if (index === this.anchor) return;
    this.anchor = index;
    this.positionChange.emit(index);
  }

  private wordAtAnchor(): HTMLElement | undefined {
    return this.words().find(word => Number(word.dataset['idx']) >= this.anchor);
  }

  private restoreContinuous(): void {
    if (!this.anchor) { this.element.scrollTop = 0; return; }
    const word = this.wordAtAnchor();
    if (word) this.element.scrollTop += word.getBoundingClientRect().top - this.element.getBoundingClientRect().top - 18;
  }

  private restorePage(): void {
    const word = this.wordAtAnchor();
    if (!word) { this.index.set(0); return; }
    const x = word.getBoundingClientRect().left - this.paragraph().getBoundingClientRect().left;
    this.index.set(Math.min(this.count() - 1, Math.max(0, Math.floor((x + 2) / this.stride()))));
  }

  private savePage(target: number): void {
    const origin = this.paragraph().getBoundingClientRect().left;
    const word = this.words().find(item => {
      const x = item.getBoundingClientRect().left - origin;
      return Math.floor((x + 2) / this.stride()) === target;
    });
    if (word) this.storeAnchor(Number(word.dataset['idx']) || 0);
  }

  scrolled(): void {
    if (this.restoring || this.appReadingPages()) return;
    const top = this.element.getBoundingClientRect().top + 18;
    const word = this.words().find(item => item.getBoundingClientRect().bottom > top);
    if (word) this.storeAnchor(Number(word.dataset['idx']) || 0);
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
        !event.target.classList.contains('read-word')) return;
    const x = event.target.getBoundingClientRect().left - this.paragraph().getBoundingClientRect().left;
    const target = Math.floor((x + 2) / this.stride());
    if (target >= 0 && target < this.count() && target !== this.index()) {
      this.index.set(target);
      this.savePage(target);
    }
  }

  start(event: PointerEvent): void {
    if (!this.appReadingPages() || this.motion || !event.isPrimary || event.button !== 0) return;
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
