const CALENDAR_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const MILLISECONDS_PER_DAY = 86_400_000;

export interface CalendarDateParts {
  year: number;
  month: number;
  day: number;
}

export function parseCalendarDate(value: string): CalendarDateParts | null {
  const match = CALENDAR_DATE_PATTERN.exec(value);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 1 || month < 1 || month > 12 || day < 1 || day > 31) return null;
  const date = new Date(0);
  date.setUTCHours(0, 0, 0, 0);
  date.setUTCFullYear(year, month - 1, day);
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  return { year, month, day };
}

export function isValidCalendarDate(value: string): boolean {
  return parseCalendarDate(value) !== null;
}

/** Converts a Date to its UTC calendar day (YYYY-MM-DD). */
export function toUtcCalendarDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** Whole days since 1970-01-01 for a validated calendar date. */
export function calendarDayNumber(value: string): number {
  const parts = parseCalendarDate(value);
  if (!parts) throw new Error(`Invalid calendar date: ${value}`);
  const date = new Date(0);
  date.setUTCHours(0, 0, 0, 0);
  date.setUTCFullYear(parts.year, parts.month - 1, parts.day);
  return Math.round(date.getTime() / MILLISECONDS_PER_DAY);
}

/** Signed number of calendar days from `fromDate` to `toDate` (positive when `toDate` is later). */
export function daysBetweenCalendarDates(fromDate: string, toDate: string): number {
  return calendarDayNumber(toDate) - calendarDayNumber(fromDate);
}

export function addCalendarDays(value: string, days: number): string {
  const dayNumber = calendarDayNumber(value) + days;
  const date = new Date(dayNumber * MILLISECONDS_PER_DAY);
  return date.toISOString().slice(0, 10);
}
