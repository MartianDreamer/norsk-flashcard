import { Component, DestroyRef, ElementRef, afterNextRender, afterRenderEffect, computed, inject, input, output, signal, viewChild, viewChildren } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { fromEvent, timer, type Subscription } from 'rxjs';
import type { Card, Score } from '../../../../backend/models';
import { ratings, type Occurrence, type Passage } from '../../../../backend/passage';
import type { ReadingAnchor } from '../reading-pages';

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
  templateUrl: './passage-text.component.html',
  host: {
    class: 'read-paragraph',
    '[class.read-markdown]': '!!markdown()',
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
  readonly title = input.required<string>();
  readonly markdown = input<DocumentFragment>();
  readonly cards = input.required<Record<string, Card>>();
  readonly choices = input.required<Record<string, string>>();
  readonly selected = input<PassageSelection | null>(null);
  readonly holdDelay = input(200);
  readonly activated = output<number>();
  readonly selectionStarted = output<void>();
  readonly selection = output<PassageSelection>();
  readonly holding = signal<[number, number] | null>(null);
  readonly selecting = signal(false);
  readonly highlighted = computed(() => this.holding() ?? (this.selected() ?
    [this.selected()!.start, this.selected()!.end] : null));
  readonly markings = computed(() => {
    const { occurrences, tokens } = this.appPassageText();
    const result: Partial<Record<number, { classes: string; title: string | null }>> = {};
    for (const [key, match] of Object.entries(occurrences)) {
      const index = Number(key);
      const score = this.ratingFor(match);
      const classes = [score ? `is-rated-${score}` : 'is-matched'];
      if (tokens[index].type === 'sep') classes.push('is-phrase-sep');
      else if (match.index !== match.last) {
        if (index === match.index) classes.push('is-phrase-start');
        else if (index === match.last) classes.push('is-phrase-end');
        else classes.push('is-phrase-mid');
      }
      result[index] = { classes: classes.join(' '), title: score ? `Last rating · ${ratings[score]}` : null };
    }
    return result;
  });
  readonly element = inject<ElementRef<HTMLDivElement>>(ElementRef).nativeElement;
  readonly anchors = computed<ReadingAnchor[]>(() => this.markdown() ? this.markdownAnchors() : this.words().map(({ nativeElement }) => ({
    element: nativeElement, position: Number(nativeElement.dataset['idx'])
  })));
  private readonly words = viewChildren<ElementRef<HTMLElement>>('readWord');
  private readonly markdownBody = viewChild<ElementRef<HTMLElement>>('markdownBody');
  private readonly markdownTokens = signal<HTMLElement[]>([]);
  private readonly markdownAnchors = signal<ReadingAnchor[]>([]);
  private readonly destroy = inject(DestroyRef);
  private pointer?: { id: number; token: number; x: number; y: number };
  private timer?: Subscription;

  constructor() {
    afterRenderEffect(() => {
      const body = this.markdownBody()?.nativeElement;
      const markdown = this.markdown();
      if (body && markdown) body.replaceChildren(markdown.cloneNode(true));
      this.markdownTokens.set(body ? [...body.querySelectorAll<HTMLElement>('[data-idx]')] : []);
      const targets = '.read-word[tabindex], a[href], img, pre, table, hr';
      const blocks = `:is(h1, h2, h3, h4, h5, h6, p, li):not(:has(${targets}))`;
      const elements = body ? [...body.querySelectorAll<HTMLElement>(`${targets}, ${blocks}`)] : [];
      this.markdownAnchors.set(elements.filter(element => !element.parentElement?.closest('table'))
        .map((element, index) => ({ element, position: index + 1 })));
    });
    afterRenderEffect(() => {
      for (const element of this.markdownTokens()) {
        const word = element.dataset['word'];
        const mark = this.markings()[Number(element.dataset['idx'])];
        const classes = [word ? 'read-word' : 'read-sep'];
        if (mark) classes.push(mark.classes);
        if (element.classList.contains('is-holding')) classes.push('is-holding');
        element.className = classes.join(' ');
        if (word) {
          if (mark?.title) element.title = mark.title;
          else element.removeAttribute('title');
          if (element.tabIndex !== 0) continue;
          if (mark?.title) element.setAttribute('aria-label', `${word} · ${mark.title}`);
          else if (element.textContent !== word) element.setAttribute('aria-label', word);
          else element.removeAttribute('aria-label');
        }
      }
    });
    afterRenderEffect(() => {
      for (const element of this.markdownTokens()) {
        if (element.classList.contains('read-word')) {
          element.classList.toggle('is-holding', this.isHeld(Number(element.dataset['idx'])));
        }
      }
    });
    afterNextRender(() => {
      fromEvent<TouchEvent>(this.element, 'touchmove', { passive: false })
        .pipe(takeUntilDestroyed(this.destroy)).subscribe(event => {
          if (this.selecting() && event.cancelable) event.preventDefault();
        });
    });
  }

  private ratingFor(occurrence: Occurrence): Score | null {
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
    const index = this.targetIndex(event.target);
    if (!this.markdown() || index !== null) event.preventDefault();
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
    this.holding.set([Math.min(start, endpoint), Math.max(start, endpoint)]);
  }

  isHeld(index: number): boolean {
    const selection = this.highlighted();
    return !!selection && index >= selection[0] && index <= selection[1];
  }

}
