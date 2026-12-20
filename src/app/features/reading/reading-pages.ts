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
    '(focusin)': 'followFocus($event)'
  }
})
export class ReadingPages {
  readonly appReadingPages = input.required<boolean>();
  readonly viewport = input.required<HTMLElement>();
  readonly paragraph = input.required<HTMLElement>();
  readonly changed = output<void>();
  readonly index = signal(0);
  readonly count = signal(1);
  readonly width = signal(0);
  readonly height = signal(0);
  private readonly displacement = signal(0);
  private readonly stride = computed(() => this.width() + 32);
  readonly transform = computed(() => this.appReadingPages() ?
    `translate3d(${-this.index() * this.stride() + this.displacement()}px, 0, 0)` : null);
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly destroy = inject(DestroyRef);
  private motion?: Animation;
  private pointer?: { id: number; x: number; y: number; time: number; locked: boolean };
  private frame?: Subscription;

  constructor() {
    afterRenderEffect(onCleanup => {
      if (!this.appReadingPages()) return;
      const viewport = this.viewport();
      const paragraph = this.paragraph();
      const refresh = () => {
        this.frame?.unsubscribe();
        this.frame = animationFrameScheduler.schedule(() => {
          if (!this.appReadingPages() || !viewport.clientWidth || !viewport.clientHeight) return;
          const progress = this.count() > 1 ? this.index() / (this.count() - 1) : 0;
          this.width.set(viewport.clientWidth);
          this.height.set(viewport.clientHeight);
          // Measure after the template has applied the new column dimensions.
          this.frame = animationFrameScheduler.schedule(() => {
            const count = Math.max(1, 1 + Math.round((paragraph.scrollWidth - this.width()) / this.stride()));
            if (count !== this.count()) this.index.set(Math.round(progress * (count - 1)));
            this.count.set(count);
          });
        });
      };
      const resize = new ResizeObserver(refresh);
      resize.observe(viewport);
      const updates = new MutationObserver(refresh);
      updates.observe(paragraph, { subtree: true, childList: true, characterData: true });
      refresh();
      onCleanup(() => { resize.disconnect(); updates.disconnect(); this.frame?.unsubscribe(); this.motion?.cancel(); });
    });
  }

  turn(delta: number): void {
    if (!this.appReadingPages() || this.motion) return;
    const target = Math.min(this.count() - 1, Math.max(0, this.index() + delta));
    const from = this.transform();
    const changed = target !== this.index();
    this.index.set(target);
    this.displacement.set(0);
    const to = this.transform();
    if (changed) this.changed.emit();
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
    if (target >= 0 && target < this.count()) this.index.set(target);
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
    if (this.element.hasPointerCapture(event.pointerId)) this.element.releasePointerCapture(event.pointerId);
    const x = event.clientX - pointer.x;
    const distance = Math.abs(x);
    const velocity = distance / Math.max(1, event.timeStamp - pointer.time);
    const turn = !canceled && (distance >= Math.min(80, this.width() * .25) || (distance >= 32 && velocity > .6));
    this.turn(turn ? -Math.sign(x) : 0);
  }
}
