import { describe, expect, it } from 'vitest';
import { calculatePriorityScore } from '../priority';
import { nextSortState, sortOrdersBy } from '../sorting';
import type { Order } from '../../types/order';

const TODAY = '2026-05-01';

function order(overrides: Partial<Order>): Order {
  return {
    id: 'PO-0001',
    productName: 'Widget',
    quantity: 100,
    completedQuantity: 0,
    remainingQuantity: 100,
    progressUpdates: [],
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
    attachment: null,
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

describe('sortOrdersBy', () => {
  const orders: Order[] = [
    order({
      id: 'PO-0001',
      productName: 'Replacement Parts',
      quantity: 100,
      unit: 'sets',
      status: 'Pending',
      dueDate: '2026-05-20',
      createdAt: '2026-05-01T09:00:00.000Z',
      updatedAt: '2026-05-03T09:00:00.000Z',
    }),
    order({
      id: 'PO-0002',
      productName: 'Assembly Kits',
      quantity: 40,
      unit: 'boxes',
      status: 'In Progress',
      dueDate: '2026-05-10',
      createdAt: '2026-05-01T08:00:00.000Z',
      updatedAt: '2026-05-01T09:00:00.000Z',
    }),
    order({
      id: 'PO-0003',
      productName: 'Control Units',
      quantity: 900,
      unit: 'pcs',
      status: 'Completed',
      dueDate: '2026-05-05',
      createdAt: '2026-05-01T08:00:00.000Z',
      updatedAt: '2026-05-04T09:00:00.000Z',
    }),
    order({
      id: 'PO-0004',
      productName: 'Packaging Supplies',
      quantity: 250,
      unit: 'pcs',
      status: 'Pending',
      dueDate: '2026-05-03',
      createdAt: '2026-05-01T10:00:00.000Z',
      updatedAt: '2026-05-02T09:00:00.000Z',
    }),
    order({
      id: 'PO-0005',
      productName: 'Assembly Kits',
      quantity: 40,
      unit: 'boxes',
      status: 'Pending',
      dueDate: '2026-05-25',
      createdAt: '2026-05-01T07:00:00.000Z',
      updatedAt: '2026-05-05T09:00:00.000Z',
    }),
  ];

  function ids(sorted: Order[]): string[] {
    return sorted.map((item) => item.id);
  }

  it('defaults to due date ascending, then creation time, then ID without mutating input', () => {
    const originalIds = ids(orders);
    const sorted = sortOrdersBy(orders, { field: 'dueDate', direction: 'asc' }, TODAY);

    expect(ids(sorted)).toEqual(['PO-0004', 'PO-0003', 'PO-0002', 'PO-0001', 'PO-0005']);
    expect(orders.map((item) => item.id)).toEqual(originalIds);
  });

  it('sorts due date descending on the second click', () => {
    const sorted = sortOrdersBy(orders, { field: 'dueDate', direction: 'desc' }, TODAY);

    expect(ids(sorted)).toEqual(['PO-0005', 'PO-0001', 'PO-0002', 'PO-0003', 'PO-0004']);
  });

  it('sorts product name alphabetically with due-date tie-breaks', () => {
    const sorted = sortOrdersBy(orders, { field: 'productName', direction: 'asc' }, TODAY);

    expect(ids(sorted)).toEqual(['PO-0002', 'PO-0005', 'PO-0003', 'PO-0004', 'PO-0001']);
  });

  it('sorts quantity numerically in both directions', () => {
    expect(ids(sortOrdersBy(orders, { field: 'quantity', direction: 'asc' }, TODAY))).toEqual([
      'PO-0002',
      'PO-0005',
      'PO-0001',
      'PO-0004',
      'PO-0003',
    ]);
    expect(ids(sortOrdersBy(orders, { field: 'quantity', direction: 'desc' }, TODAY))).toEqual([
      'PO-0003',
      'PO-0004',
      'PO-0001',
      'PO-0002',
      'PO-0005',
    ]);
  });

  it('sorts status by workflow order rather than alphabetically', () => {
    expect(ids(sortOrdersBy(orders, { field: 'status', direction: 'asc' }, TODAY))).toEqual([
      'PO-0004',
      'PO-0001',
      'PO-0005',
      'PO-0002',
      'PO-0003',
    ]);
    expect(ids(sortOrdersBy(orders, { field: 'status', direction: 'desc' }, TODAY))).toEqual([
      'PO-0003',
      'PO-0002',
      'PO-0004',
      'PO-0001',
      'PO-0005',
    ]);
  });

  it('sorts by latest activity timestamp', () => {
    expect(ids(sortOrdersBy(orders, { field: 'activity', direction: 'asc' }, TODAY))).toEqual([
      'PO-0002',
      'PO-0004',
      'PO-0001',
      'PO-0003',
      'PO-0005',
    ]);
    expect(ids(sortOrdersBy(orders, { field: 'activity', direction: 'desc' }, TODAY))).toEqual([
      'PO-0005',
      'PO-0003',
      'PO-0001',
      'PO-0004',
      'PO-0002',
    ]);
  });

  it('sorts by order ID and priority score, keeping completed orders last in both directions', () => {
    expect(ids(sortOrdersBy(orders, { field: 'id', direction: 'desc' }, TODAY))).toEqual([
      'PO-0005',
      'PO-0004',
      'PO-0003',
      'PO-0002',
      'PO-0001',
    ]);

    const asc = sortOrdersBy(orders, { field: 'priority', direction: 'asc' }, TODAY);
    const desc = sortOrdersBy(orders, { field: 'priority', direction: 'desc' }, TODAY);
    expect(ids(asc)).toEqual(['PO-0005', 'PO-0001', 'PO-0002', 'PO-0004', 'PO-0003']);
    expect(ids(desc)).toEqual(['PO-0004', 'PO-0002', 'PO-0001', 'PO-0005', 'PO-0003']);

    const ascScores = asc
      .slice(0, -1)
      .map((item) => calculatePriorityScore(item, TODAY))
      .filter((score): score is number => score !== null);
    for (let index = 1; index < ascScores.length; index += 1) {
      expect(ascScores[index - 1]).toBeLessThanOrEqual(ascScores[index] as number);
    }
  });

  it('toggles the active field direction and starts new fields ascending', () => {
    expect(nextSortState({ field: 'dueDate', direction: 'asc' }, 'dueDate')).toEqual({
      field: 'dueDate',
      direction: 'desc',
    });
    expect(nextSortState({ field: 'dueDate', direction: 'desc' }, 'dueDate')).toEqual({
      field: 'dueDate',
      direction: 'asc',
    });
    expect(nextSortState({ field: 'dueDate', direction: 'asc' }, 'quantity')).toEqual({
      field: 'quantity',
      direction: 'asc',
    });
  });
});
