import { Directive, ElementRef, inject, input, output, signal } from '@angular/core';

@Directive({
  selector: '[appPageSwipe]',
  host: {
    '(pointerdown)': 'start($event)',
    '(pointermove)': 'move($event)',
    '(pointerup)': 'finish($event)',
    '(pointercancel)': 'finish($event, true)',
    '[class.is-swiping]': 'offset() !== null',
    '[style.transform]': 'offset() === null ? null : "translateX(" + offset() + "px)"'
  }
})
export class PageSwipe {
  readonly appPageSwipe = input.required<boolean>();
  readonly swipeFromButtons = input(false);
  readonly swiped = output<-1 | 1>();
  readonly offset = signal<number | null>(null);
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private pointer?: { id: number; x: number; y: number; time: number };

  start(event: PointerEvent): void {
    if (!this.appPageSwipe() || !event.isPrimary || event.button !== 0 ||
        (event.target instanceof Element && event.target.closest(this.swipeFromButtons() ? 'input, a' : 'button, input, a'))) return;
    this.pointer = { id: event.pointerId, x: event.clientX, y: event.clientY, time: performance.now() };
  }

  move(event: PointerEvent): void {
    if (this.pointer?.id !== event.pointerId) return;
    const dx = event.clientX - this.pointer.x;
    const dy = event.clientY - this.pointer.y;
    if (this.offset() === null) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 10) return;
      if (Math.abs(dx) <= Math.abs(dy) * 1.05) {
        this.pointer = undefined;
        return;
      }
      this.element.setPointerCapture(event.pointerId);
    }
    this.offset.set(Math.max(-56, Math.min(56, dx * 0.32)));
  }

  finish(event: PointerEvent, canceled = false): void {
    if (this.pointer?.id !== event.pointerId) return;
    const delta = event.clientX - this.pointer.x;
    const distance = Math.abs(delta);
    const elapsed = Math.max(1, performance.now() - this.pointer.time);
    const dragged = this.offset() !== null;
    this.pointer = undefined;
    this.offset.set(null);
    if (this.element.hasPointerCapture(event.pointerId)) this.element.releasePointerCapture(event.pointerId);
    if (!canceled && dragged && (distance >= 64 || (distance >= 32 && distance / elapsed >= 0.55))) {
      this.swiped.emit(delta < 0 ? 1 : -1);
    }
  }
}
