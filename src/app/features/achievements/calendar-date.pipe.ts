import { Pipe, type PipeTransform } from '@angular/core';
import { calendarFormats } from './calendar-dates';

@Pipe({ name: 'calendarDate' })
export class CalendarDatePipe implements PipeTransform {
  transform(day: string, format: keyof typeof calendarFormats = 'full'): string {
    return calendarFormats[format].format(new Date(day));
  }
}
