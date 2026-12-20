import { Component, ElementRef, Injector, afterNextRender, computed, inject, input, output, viewChild, viewChildren } from '@angular/core';
import { PageSwipe } from '../../../shared/page-swipe';
import { dayKey, firstOfMonth, shiftMonth, weekdayDate, type DateRange } from '../calendar-dates';
import { CalendarDatePipe } from '../calendar-date.pipe';

@Component({
  styleUrl: './calendar-grid.component.css',
  selector: 'table[appCalendarGrid]',
  imports: [PageSwipe, CalendarDatePipe],
  templateUrl: './calendar-grid.component.html',
  host: {
    class: 'achievement-calendar-grid',
    '[class.is-range-picker]': 'picker()',
    '(keydown)': 'keyboard($event)'
  }
})
export class CalendarGrid {
  readonly month = input.required<string>();
  readonly today = input.required<string>();
  readonly selected = input.required<string>();
  readonly picker = input(false);
  readonly minimum = input('0001-01-01');
  readonly ranges = input<DateRange[]>([]);
  readonly picked = output<string>();
  readonly moved = output<number>();
  readonly weekdays = Array.from({ length: 7 }, (_, index) => weekdayDate.format(new Date(Date.UTC(2025, 0, 6 + index))));
  readonly rows = computed(() => {
    const date = new Date(this.month());
    const start = (date.getUTCDay() + 6) % 7;
    const last = new Date(shiftMonth(this.month(), 1));
    last.setUTCDate(0);
    const length = last.getUTCDate();
    return Array.from({ length: Math.ceil((length + start) / 7) }, (_, row) =>
      Array.from({ length: 7 }, (_, column) => {
        const number = row * 7 + column - start + 1;
        if (number < 1 || number > length) return null;
        const day = this.month().slice(0, 7) + '-' + String(number).padStart(2, '0');
        const range = this.ranges().find(range => day >= range.start && day <= range.end);
        return { day, number, range,
          start: !!range && (day === range.start || number === 1 || column === 0),
          end: !!range && (day === range.end || number === length || column === 6) };
      }));
  });
  private readonly injector = inject(Injector);
  private readonly grid = viewChild<ElementRef<HTMLTableSectionElement>>('grid');
  private readonly buttons = viewChildren<ElementRef<HTMLButtonElement>>('dayButton');

  animateMonth(direction: number, scale: number): void {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    afterNextRender(() => this.grid()?.nativeElement.animate({
      opacity: [0, 1], transform: [`translateX(${direction * 14}px)`, 'translateX(0)']
    }, { duration: 220 * scale, easing: 'cubic-bezier(.4,0,.2,1)' }), { injector: this.injector });
  }

  private focusDay(day?: string): void {
    afterNextRender(() => this.buttons().map(ref => ref.nativeElement).find(button => !button.disabled &&
      (day ? button.dataset['day'] === day : button.getAttribute('aria-pressed') === 'true'))?.focus(),
    { injector: this.injector });
  }

  isEndpoint(day: string): boolean {
    return this.ranges().some(range => day === range.start || day === range.end);
  }

  keyboard(event: KeyboardEvent): void {
    const button = event.target instanceof HTMLButtonElement ? event.target : undefined;
    const day = button?.dataset['day'];
    if (!day) return;
    const offsets: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
    const offset = offsets[event.key];
    if (event.key === 'PageUp' || event.key === 'PageDown') {
      event.preventDefault();
      this.moved.emit(event.key === 'PageUp' ? -1 : 1);
      this.focusDay();
    } else if (offset) {
      const date = new Date(day);
      date.setUTCDate(date.getUTCDate() + offset);
      const next = dayKey(date);
      if (next > this.today() || next < this.minimum()) return;
      event.preventDefault();
      if (firstOfMonth(next) !== this.month()) this.moved.emit(next < this.month() ? -1 : 1);
      this.focusDay(next);
    }
  }
}
