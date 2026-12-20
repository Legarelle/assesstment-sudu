import { describe, expect, it } from 'vitest';
import { calculatePriorityScore } from '../priority';
import { sortOrders } from '../sorting';
import type { Order } from '../../types/order';

const TODAY = '2026-05-01';

function order(overrides: Partial<Order>): Order {
  return {
    id: 'PO-0001',
    productName: 'Widget',
    quantity: 100,
    unit: 'pcs',
    status: 'Pending',
    dueDate: '2026-05-20',
    createdAt: '2026-05-01T08:00:00.000Z',
    updatedAt: '2026-05-01T08:00:00.000Z',
    createdBy: 'manager',
    startedBy: null,
    completedBy: null,
    droppedBy: null,
    droppedAt: null,
    ...overrides,
  };
}

describe('frontend priority heuristic (mirrors backend)', () => {
  it('matches the documented formula and returns null for completed orders', () => {
    expect(
      calculatePriorityScore({ quantity: 100, dueDate: '2026-04-20', status: 'Pending' }, TODAY),
    ).toBe(73);
    expect(
      calculatePriorityScore({ quantity: 500, dueDate: '2026-05-16', status: 'Pending' }, TODAY),
    ).toBe(50);
    expect(
      calculatePriorityScore({ quantity: 1000, dueDate: '2026-05-31', status: 'Pending' }, TODAY),
    ).toBe(30);
    expect(
      calculatePriorityScore({ quantity: 120, dueDate: '2026-05-11', status: 'Pending' }, TODAY),
    ).toBe(50);
    expect(
      calculatePriorityScore({ quantity: 500, dueDate: '2026-05-01', status: 'Completed' }, TODAY),
    ).toBeNull();
  });
});

describe('sortOrders', () => {
  const orders: Order[] = [
    order({ id: 'PO-0001', dueDate: '2026-05-20', createdAt: '2026-05-01T09:00:00.000Z' }),
    order({ id: 'PO-0002', dueDate: '2026-05-10', createdAt: '2026-05-01T08:00:00.000Z' }),
    order({ id: 'PO-0003', dueDate: '2026-05-10', createdAt: '2026-05-01T08:00:00.000Z' }),
    order({ id: 'PO-0004', dueDate: '2026-05-05', status: 'Completed', quantity: 1 }),
    order({ id: 'PO-0005', dueDate: '2026-05-03', quantity: 900 }),
  ];

  it('defaults to due date, then creation time, then ID without mutating input', () => {
    const originalIds = orders.map((item) => item.id);
    const sorted = sortOrders(orders, 'dueDate', TODAY);

    expect(sorted.map((item) => item.id)).toEqual([
      'PO-0005',
      'PO-0004',
      'PO-0002',
      'PO-0003',
      'PO-0001',
    ]);
    expect(orders.map((item) => item.id)).toEqual(originalIds);
  });

  it('sorts by priority score descending with completed orders last', () => {
    const sorted = sortOrders(orders, 'priority', TODAY);

    expect(sorted[sorted.length - 1]?.id).toBe('PO-0004');
    expect(sorted.map((item) => item.id)).not.toEqual(
      sortOrders(orders, 'dueDate', TODAY).map((item) => item.id),
    );
    const scores = sorted
      .filter((item) => item.status !== 'Completed')
      .map((item) => calculatePriorityScore(item, TODAY));
    for (let i = 1; i < scores.length; i += 1) {
      const previous = scores[i - 1];
      const current = scores[i];
      if (previous == null || current == null) throw new Error('Expected numeric scores');
      expect(previous).toBeGreaterThanOrEqual(current);
    }
  });
});
