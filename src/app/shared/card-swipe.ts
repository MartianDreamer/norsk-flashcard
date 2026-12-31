import { DestroyRef, Directive, ElementRef, afterNextRender, computed, inject, input, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { fromEvent, timer, type Subscription } from 'rxjs';
import type { Score } from '../../backend/models';
import { AudioPlayer } from './audio.service';

interface Drag {
  x: number;
  y: number;
  score: Score | null;
  progress: number;
}

@Directive({
  selector: '[appCardSwipe]',
  exportAs: 'cardSwipe',
  host: {
    '(pointerdown)': 'start($event)',
    '(pointermove)': 'move($event)',
    '(pointerup)': 'finish($event)',
    '(pointercancel)': 'finish($event, true)',
    '[class.is-dragging]': 'drag() !== null',
    '[class.no-scroll]': '!scrollable()',
    '[class.swipe-tint-1]': 'tint() === 1',
    '[class.swipe-tint-2]': 'tint() === 2',
    '[class.swipe-tint-3]': 'tint() === 3',
    '[class.swipe-tint-4]': 'tint() === 4',
    '[style.transform]': 'transform()'
  }
})
export class CardSwipe {
  readonly appCardSwipe = input.required<boolean>();
  readonly scrollTarget = input.required<HTMLElement>();
  readonly unfolded = input.required<boolean>();
  readonly canRate = input(true);
  readonly holdMs = input(0);
  readonly disabled = input(false);
  readonly unfold = output<void>();
  readonly swipeRating = output<Score>();
  readonly held = output<void>();
  readonly drag = signal<Drag | null>(null);
  readonly scrollable = signal(false);
  readonly tint = computed(() => {
    const drag = this.drag();
    return drag && drag.progress > 0.22 ? drag.score : null;
  });
  readonly transform = computed(() => {
    const drag = this.drag();
    if (!drag) return null;
    if (!drag.score) return `translate3d(0, ${Math.max(0, Math.min(88, drag.y * 0.55))}px, 0)`;
    const rotate = Math.max(-10, Math.min(10, drag.x * 0.045));
    return `translate3d(${drag.x}px, ${drag.y}px, 0) rotate(${rotate}deg)`;
  });
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly destroy = inject(DestroyRef);
  private readonly audio = inject(AudioPlayer);
  private pointer?: { id: number; x: number; y: number; started: number; unfolded: boolean };
  private hold?: Subscription;
  private blockClickUntil = 0;
  private haptic = false;

  constructor() {
    afterNextRender(() => {
      const target = this.scrollTarget();
      const measure = () => this.scrollable.set(target.scrollHeight > target.clientHeight + 2);
      const resize = new ResizeObserver(measure);
      resize.observe(target);
      const observer = new MutationObserver(measure);
      observer.observe(target, { subtree: true, childList: true, attributes: true, characterData: true });
      fromEvent(this.element, 'click', { capture: true }).pipe(takeUntilDestroyed(this.destroy)).subscribe(event => {
        if (performance.now() >= this.blockClickUntil) return;
        event.stopPropagation();
        event.preventDefault();
        this.blockClickUntil = 0;
      });
      fromEvent(this.element, 'touchmove', { passive: false }).pipe(takeUntilDestroyed(this.destroy)).subscribe(event => {
        if (this.drag() && event.cancelable) event.preventDefault();
      });
      measure();
      this.destroy.onDestroy(() => { resize.disconnect(); observer.disconnect(); });
    });
  }

  start(event: PointerEvent): void {
    if (this.disabled() || !event.isPrimary || event.button !== 0 ||
        (event.target instanceof Element && event.target.closest('input, button, select, textarea, a'))) return;
    this.hold?.unsubscribe();
    this.pointer = { id: event.pointerId, x: event.clientX, y: event.clientY, started: performance.now(), unfolded: this.unfolded() };
    this.haptic = false;
    const delay = this.holdMs();
    if (delay) this.hold = timer(delay).pipe(takeUntilDestroyed(this.destroy)).subscribe(() => {
      this.pointer = undefined;
      this.blockClickUntil = performance.now() + 260;
      navigator.vibrate?.(16);
      this.held.emit();
    });
  }

  move(event: PointerEvent): void {
    const pointer = this.pointer;
    if (!pointer || event.pointerId !== pointer.id) return;
    const x = event.clientX - pointer.x;
    const y = event.clientY - pointer.y;
    const distance = Math.hypot(x, y);
    if (distance > 10) this.hold?.unsubscribe();
    if (!this.appCardSwipe() || (pointer.unfolded && !this.canRate())) return;
    if (!this.drag()) {
      if (Math.max(Math.abs(x), Math.abs(y)) < 10) return;
      const vertical = Math.abs(y) > Math.abs(x);
      const target = this.scrollTarget();
      const atTop = target.scrollTop <= 2;
      const atBottom = target.scrollTop + target.clientHeight >= target.scrollHeight - 2;
      if (pointer.unfolded ? vertical && (y > 0 ? !atTop : !atBottom) : !vertical || y <= 0) {
        this.pointer = undefined;
        return;
      }
      if (this.element.isConnected) this.element.setPointerCapture(event.pointerId);
    }

    const score = !pointer.unfolded ? null : Math.abs(x) >= Math.abs(y) ? (x < 0 ? 2 : 3) : (y < 0 ? 4 : 1);
    const progress = score === null ? y / 96 : distance / 135;
    this.drag.set({ x, y, score, progress });
    if (progress >= 1 && !this.haptic) {
      this.haptic = true;
      navigator.vibrate?.(10);
    } else if (progress < 0.8) this.haptic = false;
  }

  finish(event: PointerEvent, canceled = false): void {
    const pointer = this.pointer;
    if (!pointer || event.pointerId !== pointer.id) return;
    this.hold?.unsubscribe();
    this.pointer = undefined;
    if (this.element.hasPointerCapture(event.pointerId)) this.element.releasePointerCapture(event.pointerId);
    const drag = this.drag();
    this.drag.set(null);
    if (!drag) return;
    this.blockClickUntil = performance.now() + 260;
    if (canceled) return;
    const elapsed = Math.max(1, performance.now() - pointer.started);
    if (drag.score === null) {
      if (drag.y >= 96 || (drag.y >= 52 && drag.y / elapsed >= 0.75)) this.unfold.emit();
      return;
    }
    const distance = Math.hypot(drag.x, drag.y);
    if (distance >= 135 || (distance >= 75 && distance / elapsed >= 0.85)) {
      this.audio.swipe(drag.score);
      this.swipeRating.emit(drag.score);
    }
  }
}
