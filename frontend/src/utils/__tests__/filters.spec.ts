import { describe, expect, it } from 'vitest';
import type { Order } from '../../types/order';
import {
  countActiveAdvancedFilters,
  createEmptyAdvancedFilters,
  describeAdvancedFilters,
  filterOrdersAdvanced,
  parseFilterNumber,
  removeAdvancedFilter,
  type AdvancedOrderFilters,
} from '../filters';

const TODAY = '2026-05-01';

function order(overrides: Partial<Order> = {}): Order {
  return {
    id: 'PO-0001',
    productName: 'Replacement Parts',
    quantity: 100,
    completedQuantity: 0,
    remainingQuantity: 100,
    progressUpdates: [],
    unit: 'sets',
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

const ORDERS: Order[] = [
  order({
    id: 'PO-0001',
    productName: 'Replacement Parts',
    quantity: 100,
    unit: 'sets',
    status: 'Pending',
    dueDate: '2026-05-20',
  }),
  order({
    id: 'PO-0002',
    productName: 'Replacement Parts',
    quantity: 250,
    unit: 'sets',
    status: 'Pending',
    dueDate: '2026-05-20',
  }),
  order({
    id: 'PO-0003',
    productName: 'Hydraulic Valve Assembly',
    quantity: 80,
    unit: 'boxes',
    status: 'In Progress',
    dueDate: '2026-05-10',
  }),
  order({
    id: 'PO-0004',
    productName: 'Replacement Parts',
    quantity: 100,
    unit: 'pcs',
    status: 'Completed',
    dueDate: '2026-05-05',
  }),
  order({
    id: 'PO-0005',
    productName: 'Packaging Supplies',
    quantity: 100,
    unit: 'pcs',
    status: 'Pending',
    dueDate: '2026-05-03',
  }),
];

function ids(orders: Order[]): string[] {
  return orders.map((item) => item.id);
}

function filters(overrides: Partial<AdvancedOrderFilters> = {}): AdvancedOrderFilters {
  return { ...createEmptyAdvancedFilters(), ...overrides };
}

describe('advanced order filters', () => {
  it('returns all orders when no advanced filters are active', () => {
    expect(ids(filterOrdersAdvanced(ORDERS, createEmptyAdvancedFilters(), TODAY))).toEqual([
      'PO-0001',
      'PO-0002',
      'PO-0003',
      'PO-0004',
      'PO-0005',
    ]);
  });

  it('filters by product name case-insensitively', () => {
    const result = filterOrdersAdvanced(ORDERS, filters({ product: '  replacement ' }), TODAY);
    expect(ids(result)).toEqual(['PO-0001', 'PO-0002', 'PO-0004']);
  });

  it('filters by status', () => {
    expect(ids(filterOrdersAdvanced(ORDERS, filters({ status: 'Completed' }), TODAY))).toEqual([
      'PO-0004',
    ]);
    expect(ids(filterOrdersAdvanced(ORDERS, filters({ status: 'In Progress' }), TODAY))).toEqual([
      'PO-0003',
    ]);
    expect(ids(filterOrdersAdvanced(ORDERS, filters({ status: 'Pending' }), TODAY))).toEqual([
      'PO-0001',
      'PO-0002',
      'PO-0005',
    ]);
  });

  it('filters quantity by condition and selected units together', () => {
    const result = filterOrdersAdvanced(
      ORDERS,
      filters({ quantityOperator: 'lte', quantityValue: '100', units: ['sets', 'boxes'] }),
      TODAY,
    );
    // PO-0001 fits quantity and sets; PO-0003 fits 80 boxes even with a 100 limit; PO-0005 is pcs.
    expect(ids(result)).toEqual(['PO-0001', 'PO-0003']);
  });

  it('supports at-least and exactly quantity conditions and unit-only filters', () => {
    expect(
      ids(
        filterOrdersAdvanced(
          ORDERS,
          filters({ quantityOperator: 'gte', quantityValue: '100' }),
          TODAY,
        ),
      ),
    ).toEqual(['PO-0001', 'PO-0002', 'PO-0004', 'PO-0005']);
    expect(
      ids(
        filterOrdersAdvanced(
          ORDERS,
          filters({ quantityOperator: 'eq', quantityValue: '80' }),
          TODAY,
        ),
      ),
    ).toEqual(['PO-0003']);
    expect(ids(filterOrdersAdvanced(ORDERS, filters({ units: ['pcs'] }), TODAY))).toEqual([
      'PO-0004',
      'PO-0005',
    ]);
  });

  it('ignores a quantity condition until a valid whole number is entered', () => {
    expect(
      ids(
        filterOrdersAdvanced(
          ORDERS,
          filters({ quantityOperator: 'lte', quantityValue: '' }),
          TODAY,
        ),
      ),
    ).toHaveLength(5);
    expect(
      ids(
        filterOrdersAdvanced(
          ORDERS,
          filters({ quantityOperator: 'lte', quantityValue: '12.5' }),
          TODAY,
        ),
      ),
    ).toHaveLength(5);
  });

  it('filters by minimum priority score and excludes completed orders when set', () => {
    // Scores on 2026-05-01: PO-0001 29, PO-0002 33, PO-0003 51, PO-0004 no score, PO-0005 68.
    const result = filterOrdersAdvanced(ORDERS, filters({ minPriority: '50' }), TODAY);
    expect(ids(result)).toEqual(['PO-0003', 'PO-0005']);
  });

  it('combines all advanced filters', () => {
    const result = filterOrdersAdvanced(
      ORDERS,
      filters({
        product: 'replacement',
        status: 'Pending',
        quantityOperator: 'lte',
        quantityValue: '100',
        units: ['sets'],
        minPriority: '20',
      }),
      TODAY,
    );
    expect(ids(result)).toEqual(['PO-0001']);
  });

  it('describes active filters as removable chips', () => {
    const active = filters({
      product: ' Replacement Parts ',
      status: 'Pending',
      quantityOperator: 'lte',
      quantityValue: '100',
      units: ['pcs', 'sets'],
      minPriority: '50',
    });

    expect(describeAdvancedFilters(active)).toEqual([
      { key: 'product', label: 'Product: Replacement Parts' },
      { key: 'status', label: 'Status: Pending' },
      { key: 'quantity', label: 'Quantity ≤ 100' },
      { key: 'units', label: 'Units: pcs, sets' },
      { key: 'priority', label: 'Priority ≥ 50' },
    ]);
    expect(countActiveAdvancedFilters(active)).toBe(5);
    expect(countActiveAdvancedFilters(createEmptyAdvancedFilters())).toBe(0);
  });

  it('removes individual filter facets without mutating the source', () => {
    const active = filters({
      product: 'Parts',
      status: 'Pending',
      quantityOperator: 'lte',
      quantityValue: '100',
      units: ['pcs'],
      minPriority: '50',
    });

    expect(removeAdvancedFilter(active, 'product').product).toBe('');
    expect(removeAdvancedFilter(active, 'status').status).toBe('all');
    expect(removeAdvancedFilter(active, 'quantity')).toMatchObject({
      quantityOperator: 'any',
      quantityValue: '',
    });
    expect(removeAdvancedFilter(active, 'units').units).toEqual([]);
    expect(removeAdvancedFilter(active, 'priority').minPriority).toBe('');
    expect(active.product).toBe('Parts');
  });

  it('parses non-negative whole numbers safely', () => {
    expect(parseFilterNumber(' 100 ')).toBe(100);
    expect(parseFilterNumber('0')).toBe(0);
    expect(parseFilterNumber('')).toBeNull();
    expect(parseFilterNumber('12.5')).toBeNull();
    expect(parseFilterNumber('-3')).toBeNull();
    expect(parseFilterNumber('1e3')).toBeNull();
  });
});
