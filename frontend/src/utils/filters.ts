import type { Order } from '../types/order';
import { getDueInfo, isDueSoonBucket } from './calendarDate';

export type OrderFilter = 'all' | 'overdue' | 'due-soon' | 'pending' | 'in-progress' | 'completed';

export const ORDER_FILTER_LABELS: Record<OrderFilter, string> = {
  all: 'all',
  overdue: 'overdue',
  'due-soon': 'due within 7 days',
  pending: 'pending',
  'in-progress': 'in progress',
  completed: 'completed',
};

export function filterOrders(orders: Order[], filter: OrderFilter, today: string): Order[] {
  if (filter === 'all') return orders;

  return orders.filter((order) => {
    if (filter === 'pending') return order.status === 'Pending';
    if (filter === 'in-progress') return order.status === 'In Progress';
    if (filter === 'completed') return order.status === 'Completed';
    if (order.status === 'Completed') return false;
    const bucket = getDueInfo(order.dueDate, today, order.status).bucket;
    if (filter === 'overdue') return bucket === 'overdue';
    return isDueSoonBucket(bucket);
  });
}
