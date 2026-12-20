import { Component, DestroyRef, ElementRef, computed, effect, inject, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import type { ObservedValueOf, Subscription } from 'rxjs';
import { PageVisibility } from '../../shared/page-visibility.service';
import { localDay, summarizeDailyActivity } from '../../../backend/achievements.ts';
import { AppState } from '../../data/app-state.service';
import { errorMessage } from '../../shared/errors';
import { ScrollHint } from '../../shared/scroll-hint/scroll-hint.component';
import { DismissBackdrop } from '../../shared/dismiss-backdrop.directive';
import { dayKey, firstOfMonth, shortDate, shiftMonth, type DateRange } from './calendar-dates';
import { CalendarDatePipe } from './calendar-date.pipe';
import { CalendarGrid } from './calendar-grid/calendar-grid.component';

type Preset = '1w' | '1m' | '3m' | '6m' | '1y' | 'custom';

@Component({
  styleUrls: [
    '../../shared/route-view.css',
    '../../shared/panel.css',
    '../../shared/panel-card.css',
    './achievements.component.css'
  ],
  selector: 'app-achievements',
  imports: [CalendarGrid, CalendarDatePipe, DismissBackdrop, ScrollHint],
  templateUrl: './achievements.component.html',
  host: { '(window:focus)': 'foreground()', id: 'view-achievements', class: 'app-view achievements-view', role: 'tabpanel', 'aria-labelledby': 'tab-achievements' }
})
export class Achievements {
  private readonly destroy = inject(DestroyRef);
  private readonly visibility = inject(PageVisibility);
  private readonly app = inject(AppState);
  readonly data = signal<ObservedValueOf<ReturnType<AppState['data']['achievements']>> | null>(null);
  readonly error = signal('');
  readonly today = computed(() => this.data()?.today ?? localDay());
  readonly currentMonth = computed(() => firstOfMonth(this.today()));
  readonly calendarMonth = signal(this.currentMonth());
  readonly selectedDay = signal(this.today());
  readonly dayActivity = computed(() => this.data()?.activity.find(item => item.day === this.selectedDay()));
  readonly calendarNote = computed(() => {
    const day = this.selectedDay();
    const streak = this.data()?.streaks.find(streak => streak.start <= day && streak.end >= day);
    if (streak) return `${streak.days}-day streak · ${shortDate.formatRange(new Date(streak.start), new Date(streak.end))}`;
    const activity = this.dayActivity();
    return activity?.added || activity?.reviewed ? '' : 'No study activity.';
  });
  readonly preset = signal<Preset>('1w');
  readonly range = signal<DateRange>({ start: this.today(), end: this.today() });
  readonly draft = signal<DateRange>({ ...this.range() });
  readonly endpoint = signal<'start' | 'end'>('start');
  readonly pickerDay = signal(this.today());
  readonly pickerMonth = computed(() => firstOfMonth(this.pickerDay()));
  readonly minimum = computed(() => this.endpoint() === 'start' ? '0001-01-01' : this.draft().start);
  readonly statistics = computed(() => {
    const view = this.data();
    if (!view) return null;
    const preset = this.preset();
    const { start, end, reviewed, added } = summarizeDailyActivity(view.activity, view.today, preset === 'custom' ? this.range() : preset);
    const format = (value: number) => value > 0 && value < 0.01 ? '<0.01' :
      new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(value);
    return { start, end, period: shortDate.formatRange(new Date(start), new Date(end)), reviewed: format(reviewed.mean), added: format(added.mean) };
  });
  private readonly calendar = viewChild<ElementRef<HTMLDialogElement>>('calendar');
  private readonly custom = viewChild<ElementRef<HTMLDialogElement>>('custom');
  private readonly calendarGrid = viewChild<CalendarGrid>('calendarGrid');
  private readonly pickerGrid = viewChild<CalendarGrid>('pickerGrid');
  private request?: Subscription;

  constructor() {
    effect(() => {
      this.app.activityRevision();
      this.load();
    });
    effect(() => {
      if (!this.visibility.hidden()) this.foreground();
    });
  }

  protected foreground(): void {
    if (this.data() && this.today() !== localDay()) this.load();
  }

  private load(): void {
    this.request?.unsubscribe();
    this.request = this.app.data.achievements().pipe(takeUntilDestroyed(this.destroy)).subscribe({
      next: data => {
        this.data.set(data);
        this.error.set('');
      },
      error: error => this.error.set(errorMessage(error, 'Unable to load progress.'))
    });
  }

  streak(days: number): string { return `${days} ${days === 1 ? 'day' : 'days'}`; }
  readonly firstMonth = firstOfMonth;

  openCalendar(): void {
    this.calendarMonth.set(this.currentMonth());
    this.selectedDay.set(this.today());
    this.calendar()?.nativeElement.showModal();
  }

  moveMonth(delta: number): void {
    const next = shiftMonth(this.calendarMonth(), delta);
    if (next > this.currentMonth() || next < '0001-01-01') return;
    this.calendarMonth.set(next);
    const last = new Date(shiftMonth(next, 1));
    last.setUTCDate(0);
    this.selectedDay.set(next === this.currentMonth() ? this.today() : dayKey(last));
    this.calendarGrid()?.animateMonth(delta, this.app.scale());
  }

  selectPreset(preset: Preset): void {
    if (preset !== 'custom') {
      this.preset.set(preset);
      return;
    }
    const result = this.statistics();
    if (!result) return;
    this.draft.set({ start: result.start, end: result.end });
    this.endpoint.set('start');
    this.pickerDay.set(result.start);
    this.custom()?.nativeElement.showModal();
  }

  selectEndpoint(endpoint: 'start' | 'end'): void {
    this.endpoint.set(endpoint);
    this.pickerDay.set(this.draft()[endpoint]);
  }

  movePicker(delta: number): void {
    const next = shiftMonth(this.pickerMonth(), delta);
    if (next > this.currentMonth() || next < firstOfMonth(this.minimum())) return;
    this.pickerDay.set(next < this.minimum() ? this.minimum() : next);
    this.pickerGrid()?.animateMonth(delta, this.app.scale());
  }

  pickDate(day: string): void {
    const key = this.endpoint();
    this.draft.update(range => ({ ...range, [key]: day, end: key === 'end' || day > range.end ? day : range.end }));
    this.pickerDay.set(day);
    if (key === 'start') this.endpoint.set('end');
  }

  applyRange(): void {
    this.range.set(this.draft());
    this.preset.set('custom');
    this.custom()?.nativeElement.close();
  }

}
