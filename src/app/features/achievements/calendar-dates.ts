export const dayKey = (date: Date): string => date.toISOString().slice(0, 10);
export const firstOfMonth = (day: string): string => day.slice(0, 7) + '-01';
const fullDate = new Intl.DateTimeFormat(undefined, { dateStyle: 'long', timeZone: 'UTC' });
export const shortDate = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeZone: 'UTC' });
const monthDate = new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric', timeZone: 'UTC' });
export const weekdayDate = new Intl.DateTimeFormat(undefined, { weekday: 'short', timeZone: 'UTC' });

export const calendarFormats = { full: fullDate, short: shortDate, month: monthDate, weekday: weekdayDate };

export interface DateRange { start: string; end: string }

export function shiftMonth(day: string, offset: number): string {
  const date = new Date(firstOfMonth(day));
  date.setUTCMonth(date.getUTCMonth() + offset);
  return dayKey(date);
}
