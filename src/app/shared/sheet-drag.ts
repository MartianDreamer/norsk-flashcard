import { DestroyRef, Directive, ElementRef, inject, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { timer, type Subscription } from 'rxjs';

@Directive({
  selector: '[appSheetDrag]',
  exportAs: 'sheetDrag',
  host: {
    '(pointerdown)': 'start($event)',
    '(pointermove)': 'move($event)',
    '(pointerup)': 'finish($event)',
    '(pointercancel)': 'finish($event, true)'
  }
})
export class SheetDrag {
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly destroy = inject(DestroyRef);
  private pointer?: { id: number; y: number };
  private timer?: Subscription;
  readonly transform = signal<string | null>(null);
  readonly transition = signal<string | null>(null);
  readonly dismiss = output<void>();

  start(event: PointerEvent): void {
    if (!event.isPrimary || event.button !== 0 || (event.target instanceof Element && event.target.closest('button'))) return;
    this.timer?.unsubscribe();
    this.pointer = { id: event.pointerId, y: event.clientY };
    this.transition.set('none');
    this.element.setPointerCapture(event.pointerId);
  }

  move(event: PointerEvent): void {
    if (this.pointer?.id !== event.pointerId) return;
    this.transform.set(`translateY(${Math.max(0, event.clientY - this.pointer.y)}px)`);
  }

  finish(event: PointerEvent, canceled = false): void {
    if (this.pointer?.id !== event.pointerId) return;
    const close = !canceled && event.clientY - this.pointer.y >= 78;
    this.pointer = undefined;
    if (this.element.hasPointerCapture(event.pointerId)) this.element.releasePointerCapture(event.pointerId);
    this.transition.set(close ? 'transform .16s ease-out' : 'transform .18s cubic-bezier(.22,1,.36,1)');
    this.transform.set(close ? 'translateY(100%)' : 'translateY(0)');
    this.timer = timer(close ? 155 : 190).pipe(takeUntilDestroyed(this.destroy)).subscribe(() => {
      if (close) this.dismiss.emit();
      this.transition.set(null);
      this.transform.set(null);
    });
  }
}
