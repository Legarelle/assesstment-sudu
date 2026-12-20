import { daysBetweenCalendarDates, isValidCalendarDate } from '../../lib/calendarDate.js';
import type { OrderStatus } from './order.schema.js';

export interface PriorityInput {
  quantity: number;
  dueDate: string;
  status: OrderStatus;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

/**
 * Deterministic heuristic priority score (0–100).
 * urgency = clamp(1 - daysUntilDue / 30, 0, 1)  (overdue ⇒ 1)
 * size    = clamp(quantity / 1000, 0, 1)
 * score   = round(100 * (0.7 * urgency + 0.3 * size))
 * Completed orders have no priority score (null).
 */
export function calculatePriorityScore(order: PriorityInput, today: string): number | null {
  if (order.status === 'Completed') return null;
  if (!isValidCalendarDate(today) || !isValidCalendarDate(order.dueDate)) {
    throw new Error('calculatePriorityScore requires valid YYYY-MM-DD calendar dates.');
  }
  const daysUntilDue = daysBetweenCalendarDates(today, order.dueDate);
  const urgency = clamp(1 - daysUntilDue / 30, 0, 1);
  const size = clamp(order.quantity / 1000, 0, 1);
  return Math.round(100 * (0.7 * urgency + 0.3 * size));
}
