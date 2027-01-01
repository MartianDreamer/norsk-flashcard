import { Component, ElementRef, Injector, afterNextRender, inject, input, output, signal, viewChild } from '@angular/core';
import { ScrollHint } from '../../../shared/scroll-hint/scroll-hint.component';
import type { PassageSelection } from '../passage-text/passage-text.component';

export type WordAction = 'add' | 'edit' | 'link' | 'rechoose' | 'context' | 'delete' | 'speak-selection' | 'speak' | 'translate';

@Component({
  styleUrls: [
    '../read-chip.css',
    './word-actions.component.css'
  ],
  selector: 'dialog[appWordActions]',
  imports: [ScrollHint],
  templateUrl: './word-actions.component.html',
  host: {
    id: 'read-word-menu',
    '[attr.aria-label]': '"Actions for " + selectionText()',
    '[class.is-closing]': 'closing()',
    '(pointerdown)': 'pressed = true',
    '(click)': 'backdrop($event)',
    '(cancel)': '$event.preventDefault(); dismiss()',
    '(keydown)': '$event.stopPropagation()'
  }
})
export class WordActions {
  readonly selectionText = input.required<string>();
  readonly linked = input(false);
  readonly canDelete = input(false);
  readonly canEdit = input(false);
  readonly canRechoose = input(false);
  readonly canAddWithContext = input(true);
  readonly canReadSentence = input(true);
  readonly chosen = output<WordAction>();
  readonly closed = output<void>();
  protected readonly closing = signal(false);
  protected readonly position = signal({ x: 8, y: 8, width: 300, height: 500 });
  protected pressed = false;
  private readonly panel = viewChild.required<ScrollHint, ElementRef<HTMLElement>>('panel', { read: ElementRef });
  private readonly dialog = inject<ElementRef<HTMLDialogElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);
  private dismissal?: { action?: WordAction; pointer: boolean };

  get isOpen(): boolean { return this.dialog.open; }

  open(selection: PassageSelection): void {
    if (this.isOpen) return;
    this.pressed = false;
    this.dialog.autofocus = !selection.keyboard;
    this.dialog.showModal();
    const panel = this.panel().nativeElement;
    const viewport = window.visualViewport;
    const left = viewport?.offsetLeft ?? 0;
    const top = viewport?.offsetTop ?? 0;
    const width = (viewport?.width ?? this.dialog.clientWidth) - 16;
    const height = (viewport?.height ?? this.dialog.clientHeight) - 16;
    this.position.set({ x: left + 8, y: top + 8, width, height });
    afterNextRender(() => {
      if (!this.isOpen) return;
      const maxX = left + width - panel.offsetWidth + 8;
      const maxY = top + height - panel.offsetHeight + 8;
      const y = selection.y + 8 <= maxY ? selection.y + 8 : selection.y - panel.offsetHeight - 8;
      this.position.set({ x: Math.max(left + 8, Math.min(selection.x, maxX)), y: Math.max(top + 8, Math.min(y, maxY)), width, height });
    }, { injector: this.injector });
  }

  close(): void {
    this.dismissal = undefined;
    this.dialog.close();
    this.closing.set(false);
    this.closed.emit();
  }

  protected choose(event: MouseEvent, action: WordAction): void {
    event.stopPropagation();
    if ((action === 'context' && !this.canAddWithContext()) || (action === 'speak' && !this.canReadSentence())) return;
    if (!event.detail || this.pressed) this.dismiss(action, event.detail > 0);
  }

  protected backdrop(event: MouseEvent): void {
    if (event.target === this.dialog && (!event.detail || this.pressed)) this.dismiss(undefined, event.detail > 0);
  }

  protected dismiss(action?: WordAction, pointer = false): void {
    if (!this.isOpen || this.closing()) return;
    if (action === 'speak' || action === 'speak-selection') this.chosen.emit(action);
    this.dismissal = { action, pointer };
    this.closing.set(true);
    afterNextRender(() => {
      if (!this.panel().nativeElement.getAnimations().some(animation => animation.playState === 'running')) {
        this.finishDismissal();
      }
    }, { injector: this.injector });
  }

  protected animationFinished(event: AnimationEvent): void {
    if (event.target === this.panel().nativeElement && event.animationName.endsWith('readWordMenuOut')) this.finishDismissal();
  }

  private finishDismissal(): void {
    const dismissal = this.dismissal;
    if (!dismissal) return;
    this.dialog.close();
    if (dismissal.pointer) this.dialog.closest('app-reading')?.querySelector<HTMLElement>('#read-reader-panel :focus')?.blur();
    if (dismissal.action === 'add' || dismissal.action === 'edit' || dismissal.action === 'link' || dismissal.action === 'rechoose' || dismissal.action === 'context' || dismissal.action === 'delete' || dismissal.action === 'translate') this.chosen.emit(dismissal.action);
    this.close();
  }
}
