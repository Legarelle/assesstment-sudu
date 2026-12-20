import type { OrderStatus } from '../types/order';

export interface NextAction {
  nextStatus: OrderStatus;
  label: string;
  busyLabel: string;
}

/** Mirrors the backend's allowed transitions so the UI only offers valid moves. */
export function getNextAction(status: OrderStatus): NextAction | null {
  if (status === 'Pending') {
    return { nextStatus: 'In Progress', label: 'Start', busyLabel: 'Starting…' };
  }
  if (status === 'In Progress') {
    return { nextStatus: 'Completed', label: 'Complete', busyLabel: 'Completing…' };
  }
  return null;
}

export function getActionAriaLabel(orderId: string, nextStatus: OrderStatus): string {
  if (nextStatus === 'In Progress') {
    return `Start order ${orderId} (move to In Progress)`;
  }
  return `Complete order ${orderId} (move to Completed)`;
}
