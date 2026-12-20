import type { OrderStatus } from '../types/order';

const CALENDAR_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const MILLISECONDS_PER_DAY = 86_400_000;

export interface CalendarDateParts {
  year: number;
  month: number;
  day: number;
}

/** Validates a real calendar date in YYYY-MM-DD format. */
export function parseCalendarDateParts(value: string): CalendarDateParts | null {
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
  return parseCalendarDateParts(value) !== null;
}

/** Local calendar date (YYYY-MM-DD) for a Date object — avoids the UTC shift of toISOString(). */
export function toCalendarDate(date: Date): string {
  const year = String(date.getFullYear()).padStart(4, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function calendarDayNumber(value: string): number {
  const parts = parseCalendarDateParts(value);
  if (!parts) throw new Error(`Invalid calendar date: ${value}`);
  const date = new Date(0);
  date.setUTCHours(0, 0, 0, 0);
  date.setUTCFullYear(parts.year, parts.month - 1, parts.day);
  return Math.round(date.getTime() / MILLISECONDS_PER_DAY);
}

/** Signed number of calendar days from `fromDate` to `toDate`. */
export function daysBetweenCalendarDates(fromDate: string, toDate: string): number {
  return calendarDayNumber(toDate) - calendarDayNumber(fromDate);
}

/** Parses YYYY-MM-DD as a local calendar date (never via `new Date("YYYY-MM-DD")`, which is UTC). */
export function parseLocalCalendarDate(value: string): Date {
  const parts = parseCalendarDateParts(value);
  if (!parts) throw new Error(`Invalid calendar date: ${value}`);
  return new Date(parts.year, parts.month - 1, parts.day);
}

export function formatDisplayDate(value: string): string {
  const date = parseLocalCalendarDate(value);
  return new Intl.DateTimeFormat(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

export type DueBucket = 'overdue' | 'due-today' | 'due-soon' | 'upcoming' | 'completed';

export interface DueInfo {
  daysUntil: number;
  bucket: DueBucket;
  label: string;
  isUrgent: boolean;
}

export function getDueInfo(dueDate: string, today: string, status: OrderStatus): DueInfo {
  const daysUntil = daysBetweenCalendarDates(today, dueDate);
  if (status === 'Completed') {
    return { daysUntil, bucket: 'completed', label: 'Completed', isUrgent: false };
  }
  if (daysUntil < 0) {
    const count = Math.abs(daysUntil);
    return {
      daysUntil,
      bucket: 'overdue',
      label: count === 1 ? '1 day overdue' : `${count} days overdue`,
      isUrgent: true,
    };
  }
  if (daysUntil === 0) {
    return { daysUntil, bucket: 'due-today', label: 'Due today', isUrgent: true };
  }
  if (daysUntil === 1) {
    return { daysUntil, bucket: 'due-soon', label: 'Due tomorrow', isUrgent: false };
  }
  if (daysUntil <= 7) {
    return { daysUntil, bucket: 'due-soon', label: `Due in ${daysUntil} days`, isUrgent: false };
  }
  return {
    daysUntil,
    bucket: 'upcoming',
    label: `Due in ${daysUntil} days`,
    isUrgent: false,
  };
}

export function isDueSoonBucket(bucket: DueBucket): boolean {
  return bucket === 'due-today' || bucket === 'due-soon';
}
