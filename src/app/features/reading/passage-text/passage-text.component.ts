import { Component, DestroyRef, ElementRef, afterNextRender, computed, inject, input, output, signal, viewChildren } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { fromEvent, timer, type Subscription } from 'rxjs';
import type { Card, Score } from '../../../../backend/models';
import type { Passage } from '../../../../backend/passage';
import { RatingLabelPipe } from '../../../shared/rating-label.pipe';

export interface PassageSelection {
  keyboard?: boolean;
  start: number;
  end: number;
  x: number;
  y: number;
}

@Component({
  styleUrl: './passage-text.component.css',
  selector: 'div[appPassageText]',
  imports: [RatingLabelPipe],
  templateUrl: './passage-text.component.html',
  host: {
    class: 'read-paragraph',
    '[class.is-selecting]': 'selecting()',
    '(pointerdown)': 'press($event)',
    '(window:pointermove)': 'move($event)',
    '(window:pointerup)': 'release($event)',
    '(window:pointercancel)': 'cancel($event)',
    '(lostpointercapture)': 'lostCapture($event)',
    '(window:blur)': 'reset()',
    '(contextmenu)': 'context($event)',
    '(keydown)': 'key($event)',
    '(selectstart)': '$event.preventDefault()'
  }
})
export class PassageText {
  readonly appPassageText = input.required<Passage>();
  readonly cards = input.required<Record<string, Card>>();
  readonly choices = input.required<Record<string, string>>();
  readonly selected = input<PassageSelection | null>(null);
  readonly maxPhrase = input(3);
  readonly holdDelay = input(200);
  readonly activated = output<number>();
  readonly selectionStarted = output<void>();
  readonly selection = output<PassageSelection>();
  readonly holding = signal<[number, number] | null>(null);
  readonly selecting = signal(false);
  readonly highlighted = computed(() => this.holding() ?? (this.selected() ?
    [this.selected()!.start, this.selected()!.end] : null));
  readonly element = inject<ElementRef<HTMLDivElement>>(ElementRef).nativeElement;
  readonly words = viewChildren<ElementRef<HTMLElement>>('readWord');
  private readonly destroy = inject(DestroyRef);
  private pointer?: { id: number; token: number; x: number; y: number };
  private timer?: Subscription;

  constructor() {
    afterNextRender(() => {
      fromEvent<TouchEvent>(this.element, 'touchmove', { passive: false })
        .pipe(takeUntilDestroyed(this.destroy)).subscribe(event => {
          if (this.selecting() && event.cancelable) event.preventDefault();
        });
    });
  }

  ratingAt(index: number): Score | null {
    const occurrence = this.appPassageText().occurrences[index];
    if (!occurrence) return null;
    const entries = occurrence.entries;
    const choice = this.choices()[occurrence.key];
    const key = entries.length === 1 ? entries[0].key : entries.find(entry => entry.key === choice)?.key;
    const score = key ? this.cards()[key]?.lastScore : 0;
    return score && score >= 1 && score <= 4 ? score as Score : null;
  }

  press(event: PointerEvent): void {
    this.reset();
    if (!event.isPrimary || event.button !== 0) return;
    const token = this.targetIndex(event.target);
    if (token === null) return;
    this.pointer = { id: event.pointerId, token, x: event.clientX, y: event.clientY };
    this.holding.set([token, token]);
    this.timer = timer(this.holdDelay()).pipe(takeUntilDestroyed(this.destroy)).subscribe(() => {
      if (!this.pointer || !this.element.isConnected) return;
      this.selecting.set(true);
      this.selectionStarted.emit();
      this.element.setPointerCapture(event.pointerId);
    });
  }

  move(event: PointerEvent): void {
    const pointer = this.pointer;
    if (!pointer || pointer.id !== event.pointerId) return;
    if (this.selecting()) this.updateSelection(this.element.ownerDocument.elementFromPoint(event.clientX, event.clientY));
    else if (Math.hypot(event.clientX - pointer.x, event.clientY - pointer.y) > 10) this.reset();
  }

  release(event: PointerEvent): void {
    const pointer = this.pointer;
    if (!pointer || pointer.id !== event.pointerId) return;
    const target = this.element.ownerDocument.elementFromPoint(event.clientX, event.clientY);
    const held = this.selecting();
    if (held) this.updateSelection(target);
    const range = this.holding();
    this.reset();
    if (held && range && this.element.parentElement?.parentElement?.contains(target)) {
      this.selection.emit({ start: range[0], end: range[1], x: event.clientX, y: event.clientY });
    } else if (!held && this.targetIndex(target) === pointer.token) this.activated.emit(pointer.token);
  }

  cancel(event: PointerEvent): void {
    if (this.pointer?.id === event.pointerId) this.reset();
  }

  lostCapture(event: PointerEvent): void {
    if (event.target === this.element) this.cancel(event);
  }

  reset(): void {
    const pointer = this.pointer;
    this.pointer = undefined;
    this.timer?.unsubscribe();
    this.holding.set(null);
    this.selecting.set(false);
    if (pointer && this.element.hasPointerCapture(pointer.id)) this.element.releasePointerCapture(pointer.id);
  }

  context(event: MouseEvent): void {
    event.preventDefault();
    const index = this.targetIndex(event.target);
    if (index === null || event.button !== 2 || this.selecting()) return;
    this.reset();
    this.selection.emit({ start: index, end: index, x: event.clientX, y: event.clientY });
  }

  key(event: KeyboardEvent): void {
    if (event.key === 'Escape' && this.selecting()) {
      event.preventDefault();
      this.reset();
      return;
    }
    const index = this.targetIndex(event.target);
    if (index === null || event.repeat) return;
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      this.activated.emit(index);
    } else if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) {
      event.preventDefault();
      const bounds = (event.target as HTMLElement).getBoundingClientRect();
      this.selection.emit({ start: index, end: index, x: bounds.left, y: bounds.bottom, keyboard: true });
    }
  }

  private targetIndex(target: EventTarget | null): number | null {
    const word = target instanceof Element ? target.closest<HTMLElement>('.read-word, .read-sep.is-phrase-sep') : null;
    if (!word || !this.element.contains(word)) return null;
    const index = Number(word.dataset['idx']);
    return word.classList.contains('read-sep') ? index - 1 : index;
  }

  private updateSelection(target: Element | null): void {
    const endpoint = this.targetIndex(target);
    const start = this.pointer?.token;
    if (endpoint === null || start === undefined) return;
    const step = Math.sign(endpoint - start);
    let end = start;
    let count = 1;
    while (end !== endpoint && count < this.maxPhrase()) {
      end += step;
      if (this.appPassageText().tokens[end].type === 'word') count++;
    }
    this.holding.set([Math.min(start, end), Math.max(start, end)]);
  }

  isHeld(index: number): boolean {
    const selection = this.highlighted();
    return !!selection && index >= selection[0] && index <= selection[1];
  }

}
