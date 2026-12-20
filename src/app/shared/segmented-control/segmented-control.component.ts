import { Component, ElementRef, computed, input, output, viewChildren } from '@angular/core';

type SegmentValue = string | number | boolean;

export interface SegmentOption<T extends SegmentValue> {
  value: T;
  label: string;
  dataValue?: string;
}

const arrowDirections: Record<string, number> = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 };

@Component({
  selector: 'div[appSegmentedControl]',
  templateUrl: './segmented-control.component.html',
  styleUrl: './segmented-control.component.css',
  host: {
    class: 'setting-segmented',
    role: 'radiogroup',
    '[style.--segment-count]': 'options().length',
    '(keydown)': 'moveSelection($event)'
  }
})
export class SegmentedControl<T extends SegmentValue> {
  readonly options = input.required<readonly SegmentOption<T>[]>();
  readonly value = input.required<NoInfer<T>>();
  readonly disabled = input(false);
  readonly selected = output<T>();
  protected readonly tabStop = computed(() => Math.max(0, this.options().findIndex(option => option.value === this.value())));
  private readonly buttons = viewChildren<ElementRef<HTMLButtonElement>>('optionButton');

  protected moveSelection(event: KeyboardEvent): void {
    const direction = arrowDirections[event.key];
    if (!direction || this.disabled()) return;
    const buttons = this.buttons();
    const current = buttons.findIndex(button => button.nativeElement === event.target);
    if (current < 0) return;
    event.preventDefault();
    const next = (current + direction + buttons.length) % buttons.length;
    buttons[next].nativeElement.focus();
    this.selected.emit(this.options()[next].value);
  }
}
