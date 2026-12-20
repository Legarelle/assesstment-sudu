import { describe, expect, it } from 'vitest';
import {
  formatDisplayDate,
  getDueInfo,
  isValidCalendarDate,
  parseCalendarDateParts,
  toCalendarDate,
} from '../calendarDate';

describe('frontend calendar date helpers', () => {
  it('validates real calendar dates', () => {
    expect(isValidCalendarDate('2026-05-20')).toBe(true);
    expect(isValidCalendarDate('2024-02-29')).toBe(true);
    expect(isValidCalendarDate('2026-02-30')).toBe(false);
    expect(isValidCalendarDate('2026-5-1')).toBe(false);
  });

  it('parses YYYY-MM-DD parts without a UTC shift', () => {
    expect(parseCalendarDateParts('2026-05-01')).toEqual({ year: 2026, month: 5, day: 1 });
  });

  it('derives the local calendar date from a local Date', () => {
    expect(toCalendarDate(new Date(2026, 4, 1, 23, 59))).toBe('2026-05-01');
    expect(toCalendarDate(new Date(2026, 0, 1, 0, 0))).toBe('2026-01-01');
  });

  it('formats a calendar date without shifting the day', () => {
    const formatted = formatDisplayDate('2026-05-01');
    expect(formatted).toMatch(/2026/);
    expect(formatted).toMatch(/May|1/);
    expect(formatDisplayDate('2026-05-20')).not.toBe(formatDisplayDate('2026-05-01'));
  });

  it.each([
    ['2026-04-29', '2026-05-01', 'Pending', 'overdue', '2 days overdue', true],
    ['2026-04-30', '2026-05-01', 'Pending', 'overdue', '1 day overdue', true],
    ['2026-05-01', '2026-05-01', 'Pending', 'due-today', 'Due today', true],
    ['2026-05-02', '2026-05-01', 'Pending', 'due-soon', 'Due tomorrow', false],
    ['2026-05-08', '2026-05-01', 'Pending', 'due-soon', 'Due in 7 days', false],
    ['2026-05-09', '2026-05-01', 'Pending', 'upcoming', 'Due in 8 days', false],
    ['2026-04-01', '2026-05-01', 'Completed', 'completed', 'Completed', false],
  ] as const)(
    'classifies due date %s relative to %s with status %s',
    (dueDate, today, status, bucket, label, isUrgent) => {
      expect(getDueInfo(dueDate, today, status)).toMatchObject({ bucket, label, isUrgent });
    },
  );
});
