import type { Order, OrderStatus } from '../types/order';
import { calculatePriorityScore } from './priority';

export type SortField =
  'id' | 'productName' | 'quantity' | 'status' | 'activity' | 'dueDate' | 'priority';
export type SortDirection = 'asc' | 'desc';

export interface SortState {
  field: SortField;
  direction: SortDirection;
}

export const SORT_FIELDS: readonly SortField[] = [
  'id',
  'productName',
  'quantity',
  'status',
  'activity',
  'dueDate',
  'priority',
];

export const SORT_FIELD_LABELS: Record<SortField, string> = {
  id: 'Order ID',
  productName: 'Product',
  quantity: 'Quantity',
  status: 'Status',
  activity: 'Activity',
  dueDate: 'Due date',
  priority: 'Priority',
};

export const DEFAULT_SORT: SortState = { field: 'dueDate', direction: 'asc' };

const STATUS_RANK: Record<OrderStatus, number> = {
  Pending: 0,
  'In Progress': 1,
  Completed: 2,
};

function compareText(a: string, b: string): number {
  const left = a.toLowerCase();
  const right = b.toLowerCase();
  if (left === right) return 0;
  return left < right ? -1 : 1;
}

export function compareOrdersByDueDate(a: Order, b: Order): number {
  if (a.dueDate !== b.dueDate) return a.dueDate < b.dueDate ? -1 : 1;
  if (a.createdAt !== b.createdAt) return a.createdAt < b.createdAt ? -1 : 1;
  if (a.id !== b.id) return a.id < b.id ? -1 : 1;
  return 0;
}

export function compareOrders(a: Order, b: Order, sort: SortState, today: string): number {
  if (sort.field === 'priority') {
    const scoreA = calculatePriorityScore(a, today);
    const scoreB = calculatePriorityScore(b, today);
    if (scoreA === null && scoreB === null) return compareOrdersByDueDate(a, b);
    // Completed orders have no score and always stay at the end of the queue.
    if (scoreA === null) return 1;
    if (scoreB === null) return -1;
    if (scoreA !== scoreB) return sort.direction === 'asc' ? scoreA - scoreB : scoreB - scoreA;
    return compareOrdersByDueDate(a, b);
  }

  let primary = 0;
  switch (sort.field) {
    case 'id':
      primary = compareText(a.id, b.id);
      break;
    case 'productName':
      primary = compareText(a.productName, b.productName);
      break;
    case 'quantity':
      primary = a.quantity - b.quantity;
      break;
    case 'status':
      primary = STATUS_RANK[a.status] - STATUS_RANK[b.status];
      break;
    case 'activity':
      primary = compareText(a.updatedAt, b.updatedAt);
      break;
    case 'dueDate':
      primary = compareText(a.dueDate, b.dueDate);
      break;
  }

  if (primary !== 0) return sort.direction === 'asc' ? primary : -primary;
  return compareOrdersByDueDate(a, b);
}

export function sortOrdersBy(orders: readonly Order[], sort: SortState, today: string): Order[] {
  return [...orders].sort((a, b) => compareOrders(a, b, sort, today));
}

/** Clicking a new header sorts ascending; clicking the active header flips the direction. */
export function nextSortState(current: SortState, field: SortField): SortState {
  if (current.field === field) {
    return { field, direction: current.direction === 'asc' ? 'desc' : 'asc' };
  }
  return { field, direction: 'asc' };
}
