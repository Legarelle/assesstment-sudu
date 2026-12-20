import type { OrderStatus } from '../types/order';
import { daysBetweenCalendarDates, isValidCalendarDate } from './calendarDate';

export interface PriorityInput {
  quantity: number;
  dueDate: string;
  status: OrderStatus;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

/**
 * Heuristic priority score (0–100), mirroring backend/src/modules/orders/priority.ts.
 * urgency = clamp(1 - daysUntilDue / 30, 0, 1)  (overdue ⇒ 1)
 * size    = clamp(quantity / 1000, 0, 1)
 * score   = round(100 * (0.7 * urgency + 0.3 * size))
 */
export function calculatePriorityScore(order: PriorityInput, today: string): number | null {
  if (order.status === 'Completed') return null;
  if (!isValidCalendarDate(today) || !isValidCalendarDate(order.dueDate)) return null;
  const daysUntilDue = daysBetweenCalendarDates(today, order.dueDate);
  const urgency = clamp(1 - daysUntilDue / 30, 0, 1);
  const size = clamp(order.quantity / 1000, 0, 1);
  return Math.round(100 * (0.7 * urgency + 0.3 * size));
}
