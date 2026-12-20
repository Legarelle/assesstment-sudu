import type { Order } from '../types/order';

export type OrderActivityKind = 'created' | 'started' | 'completed' | 'dropped';

export interface OrderActivity {
  kind: OrderActivityKind;
  label: string;
  actor: string;
  timestamp: string | null;
}

export function orderActivities(order: Order): OrderActivity[] {
  const activities: OrderActivity[] = [
    { kind: 'created', label: 'Created', actor: order.createdBy, timestamp: order.createdAt },
  ];
  if (order.startedBy) {
    activities.push({
      kind: 'started',
      label: 'Started',
      actor: order.startedBy,
      timestamp: null,
    });
  }
  if (order.completedBy) {
    activities.push({
      kind: 'completed',
      label: 'Completed',
      actor: order.completedBy,
      timestamp: null,
    });
  }
  if (order.droppedBy) {
    activities.push({
      kind: 'dropped',
      label: 'Dropped',
      actor: order.droppedBy,
      timestamp: order.droppedAt,
    });
  }
  return activities;
}

const timeFormatter = new Intl.DateTimeFormat(undefined, {
  dateStyle: 'medium',
  timeStyle: 'short',
});

export function formatActivityTime(iso: string | null): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return timeFormatter.format(date);
}
