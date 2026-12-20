import type { Order } from '../types/order';
import { calculatePriorityScore } from './priority';

export type SortMode = 'dueDate' | 'priority';

export function compareOrdersByDueDate(a: Order, b: Order): number {
  if (a.dueDate !== b.dueDate) return a.dueDate < b.dueDate ? -1 : 1;
  if (a.createdAt !== b.createdAt) return a.createdAt < b.createdAt ? -1 : 1;
  if (a.id !== b.id) return a.id < b.id ? -1 : 1;
  return 0;
}

/** Default order: due date ascending, then created time ascending, then ID. */
export function sortOrders(orders: readonly Order[], mode: SortMode, today: string): Order[] {
  const copy = [...orders];
  if (mode === 'dueDate') return copy.sort(compareOrdersByDueDate);
  return copy.sort((a, b) => {
    const scoreA = calculatePriorityScore(a, today);
    const scoreB = calculatePriorityScore(b, today);
    if (scoreA === null && scoreB === null) return compareOrdersByDueDate(a, b);
    if (scoreA === null) return 1;
    if (scoreB === null) return -1;
    if (scoreA !== scoreB) return scoreB - scoreA;
    return compareOrdersByDueDate(a, b);
  });
}
