import type { Order, OrderStatus, OrderUnit } from '../types/order';
import { getDueInfo, isDueSoonBucket } from './calendarDate';
import { calculatePriorityScore } from './priority';

export type OrderFilter = 'all' | 'overdue' | 'due-soon' | 'pending' | 'in-progress' | 'completed';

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

export type QuantityOperator = 'any' | 'lte' | 'gte' | 'eq';

export interface AdvancedOrderFilters {
  product: string;
  status: OrderStatus | 'all';
  quantityOperator: QuantityOperator;
  quantityValue: string;
  units: OrderUnit[];
  minPriority: string;
}

export const QUANTITY_OPERATOR_LABELS: Record<QuantityOperator, string> = {
  any: 'Any quantity',
  lte: 'At most (≤)',
  gte: 'At least (≥)',
  eq: 'Exactly (=)',
};

const QUANTITY_OPERATOR_SYMBOLS: Record<Exclude<QuantityOperator, 'any'>, string> = {
  lte: '≤',
  gte: '≥',
  eq: '=',
};

export function createEmptyAdvancedFilters(): AdvancedOrderFilters {
  return {
    product: '',
    status: 'all',
    quantityOperator: 'any',
    quantityValue: '',
    units: [],
    minPriority: '',
  };
}

export function parseFilterNumber(raw: string): number | null {
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const value = Number(trimmed);
  return Number.isSafeInteger(value) ? value : null;
}

function normalizeMinPriority(raw: string): number | null {
  const value = parseFilterNumber(raw);
  if (value === null) return null;
  return Math.min(100, Math.max(0, value));
}

/** Applies the advanced filters on top of the quick summary filters. */
export function filterOrdersAdvanced(
  orders: readonly Order[],
  filters: AdvancedOrderFilters,
  today: string,
): Order[] {
  const productQuery = filters.product.trim().toLowerCase();
  const quantityLimit = parseFilterNumber(filters.quantityValue);
  const minPriority = normalizeMinPriority(filters.minPriority);
  const selectedUnits = new Set(filters.units);

  return orders.filter((order) => {
    if (productQuery && !order.productName.toLowerCase().includes(productQuery)) return false;
    if (filters.status !== 'all' && order.status !== filters.status) return false;
    if (selectedUnits.size > 0 && !selectedUnits.has(order.unit)) return false;

    if (filters.quantityOperator !== 'any' && quantityLimit !== null) {
      if (filters.quantityOperator === 'lte' && order.quantity > quantityLimit) return false;
      if (filters.quantityOperator === 'gte' && order.quantity < quantityLimit) return false;
      if (filters.quantityOperator === 'eq' && order.quantity !== quantityLimit) return false;
    }

    if (minPriority !== null) {
      const score = calculatePriorityScore(order, today);
      if (score === null || score < minPriority) return false;
    }

    return true;
  });
}

export type AdvancedFilterKey = 'product' | 'status' | 'quantity' | 'units' | 'priority';

export interface AdvancedFilterChip {
  key: AdvancedFilterKey;
  label: string;
}

export function describeAdvancedFilters(filters: AdvancedOrderFilters): AdvancedFilterChip[] {
  const chips: AdvancedFilterChip[] = [];
  const product = filters.product.trim();
  if (product) chips.push({ key: 'product', label: `Product: ${product}` });

  if (filters.status !== 'all') {
    chips.push({ key: 'status', label: `Status: ${filters.status}` });
  }

  const quantityLimit = parseFilterNumber(filters.quantityValue);
  if (filters.quantityOperator !== 'any' && quantityLimit !== null) {
    const symbol = QUANTITY_OPERATOR_SYMBOLS[filters.quantityOperator];
    chips.push({
      key: 'quantity',
      label: `Quantity ${symbol} ${quantityLimit.toLocaleString('en-US')}`,
    });
  }

  if (filters.units.length > 0) {
    chips.push({ key: 'units', label: `Units: ${filters.units.join(', ')}` });
  }

  const minPriority = normalizeMinPriority(filters.minPriority);
  if (minPriority !== null) {
    chips.push({ key: 'priority', label: `Priority ≥ ${minPriority}` });
  }

  return chips;
}

export function countActiveAdvancedFilters(filters: AdvancedOrderFilters): number {
  return describeAdvancedFilters(filters).length;
}

export function removeAdvancedFilter(
  filters: AdvancedOrderFilters,
  key: AdvancedFilterKey,
): AdvancedOrderFilters {
  switch (key) {
    case 'product':
      return { ...filters, product: '' };
    case 'status':
      return { ...filters, status: 'all' };
    case 'quantity':
      return { ...filters, quantityOperator: 'any', quantityValue: '' };
    case 'units':
      return { ...filters, units: [] };
    case 'priority':
      return { ...filters, minPriority: '' };
  }
}
