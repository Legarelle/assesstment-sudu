import { describe, expect, it } from 'vitest';
import {
  addCalendarDays,
  calendarDayNumber,
  daysBetweenCalendarDates,
  isValidCalendarDate,
  toUtcCalendarDate,
} from '../src/lib/calendarDate.js';

describe('calendar date helpers', () => {
  it('accepts real calendar dates including leap days', () => {
    expect(isValidCalendarDate('2024-02-29')).toBe(true);
    expect(isValidCalendarDate('2026-05-20')).toBe(true);
    expect(isValidCalendarDate('0001-01-01')).toBe(true);
    expect(isValidCalendarDate('9999-12-31')).toBe(true);
  });

  it.each([
    '2026-02-29',
    '2026-02-30',
    '2026-04-31',
    '2026-13-01',
    '2026-00-10',
    '2026-05-00',
    '2026-5-1',
    '2026/05/01',
    '2026-05-01T00:00:00Z',
    '0000-01-01',
    '',
  ])('rejects invalid date "%s"', (value) => {
    expect(isValidCalendarDate(value)).toBe(false);
  });

  it('computes signed calendar day differences across month, year, and leap boundaries', () => {
    expect(daysBetweenCalendarDates('2026-05-01', '2026-05-20')).toBe(19);
    expect(daysBetweenCalendarDates('2026-05-20', '2026-05-01')).toBe(-19);
    expect(daysBetweenCalendarDates('2026-05-01', '2026-05-01')).toBe(0);
    expect(daysBetweenCalendarDates('2025-12-31', '2026-01-01')).toBe(1);
    expect(daysBetweenCalendarDates('2024-02-28', '2024-03-01')).toBe(2);
    expect(daysBetweenCalendarDates('2025-02-28', '2025-03-01')).toBe(1);
  });

  it('adds and subtracts calendar days', () => {
    expect(addCalendarDays('2026-05-01', 19)).toBe('2026-05-20');
    expect(addCalendarDays('2026-05-01', -2)).toBe('2026-04-29');
    expect(addCalendarDays('2024-02-28', 1)).toBe('2024-02-29');
    expect(addCalendarDays('2025-12-31', 1)).toBe('2026-01-01');
  });

  it('converts calendar dates to epoch day numbers consistently', () => {
    expect(calendarDayNumber('1970-01-01')).toBe(0);
    expect(calendarDayNumber('1970-01-02')).toBe(1);
  });

  it('derives the UTC calendar date from a timestamp', () => {
    expect(toUtcCalendarDate(new Date('2026-05-01T23:59:59.999Z'))).toBe('2026-05-01');
    expect(toUtcCalendarDate(new Date('2026-05-01T00:00:00.000Z'))).toBe('2026-05-01');
  });
});
