import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../api/client';
import * as ordersApi from '../../api/orders';
import type { Order } from '../../types/order';
import { useAuthStore } from '../auth';
import { useOrdersStore } from '../orders';

vi.mock('../../api/orders', () => ({
  fetchOrders: vi.fn(),
  createOrder: vi.fn(),
  updateOrderStatus: vi.fn(),
}));

const TODAY = '2026-05-01';

function makeOrder(overrides: Partial<Order> = {}): Order {
  return {
    id: 'PO-0001',
    productName: 'Widget A',
    quantity: 120,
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

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe('orders store', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 4, 1, 10, 0, 0));
    vi.mocked(ordersApi.fetchOrders).mockReset();
    vi.mocked(ordersApi.createOrder).mockReset();
    vi.mocked(ordersApi.updateOrderStatus).mockReset();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('fetchOrders loads, sorts, and derives summary counts from real data', async () => {
    const serverOrders = [
      makeOrder({ id: 'PO-0002', dueDate: '2026-05-20' }),
      makeOrder({ id: 'PO-0001', status: 'In Progress', dueDate: '2026-04-30' }),
      makeOrder({ id: 'PO-0003', status: 'Completed', dueDate: '2026-04-01' }),
      makeOrder({ id: 'PO-0004', dueDate: '2026-05-08' }),
      makeOrder({ id: 'PO-0005', dueDate: '2026-05-01' }),
    ];
    vi.mocked(ordersApi.fetchOrders).mockResolvedValue(serverOrders);
    const store = useOrdersStore();

    const outcome = await store.fetchOrders();

    expect(outcome).toEqual({ ok: true, unauthorized: false });
    expect(store.loadStatus).toBe('ready');
    expect(store.today).toBe(TODAY);
    expect(store.sortedOrders.map((order) => order.id)).toEqual([
      'PO-0003',
      'PO-0001',
      'PO-0005',
      'PO-0004',
      'PO-0002',
    ]);
    expect(store.totalOrders).toBe(5);
    expect(store.pendingCount).toBe(3);
    expect(store.inProgressCount).toBe(1);
    expect(store.completedCount).toBe(1);
    expect(store.overdueCount).toBe(1);
    // Due today (PO-0005) and in 7 days (PO-0004); completed/overdue excluded.
    expect(store.dueSoonCount).toBe(2);
  });

  it('supports priority sorting without changing the default due-date ordering', () => {
    const store = useOrdersStore();
    store.$patch({
      today: TODAY,
      loadStatus: 'ready',
      orders: [
        makeOrder({ id: 'PO-0001', quantity: 1000, dueDate: '2026-05-25' }),
        makeOrder({ id: 'PO-0002', quantity: 10, dueDate: '2026-05-02' }),
        makeOrder({ id: 'PO-0003', status: 'Completed', dueDate: '2026-05-10' }),
      ],
    });

    expect(store.sortMode).toBe('dueDate');
    expect(store.sortedOrders.map((order) => order.id)).toEqual(['PO-0002', 'PO-0003', 'PO-0001']);

    store.setSortMode('priority');
    expect(store.sortedOrders.map((order) => order.id)).toEqual(['PO-0002', 'PO-0001', 'PO-0003']);

    store.setSortMode('dueDate');
    expect(store.sortedOrders.map((order) => order.id)).toEqual(['PO-0002', 'PO-0003', 'PO-0001']);
  });

  it('fetchOrders records an error state without discarding previous data', async () => {
    const store = useOrdersStore();
    store.$patch({ orders: [makeOrder()], loadStatus: 'ready' });
    vi.mocked(ordersApi.fetchOrders).mockRejectedValue(
      new ApiError(0, 'NETWORK_ERROR', 'Unable to reach the server.'),
    );

    const outcome = await store.fetchOrders();

    expect(outcome).toEqual({ ok: false, unauthorized: false });
    expect(store.loadStatus).toBe('error');
    expect(store.error).toBe('Unable to reach the server.');
    expect(store.orders).toHaveLength(1);
    expect(store.notice?.kind).toBe('error');
  });

  it('fetchOrders hands a 401 to the auth store instead of showing a load error', async () => {
    const auth = useAuthStore();
    auth.status = 'checking';
    vi.mocked(ordersApi.fetchOrders).mockRejectedValue(
      new ApiError(401, 'UNAUTHORIZED', 'Authentication is required.'),
    );
    const store = useOrdersStore();

    const outcome = await store.fetchOrders();

    expect(outcome).toEqual({ ok: false, unauthorized: true });
    expect(store.loadStatus).toBe('idle');
    expect(store.error).toBeNull();
    expect(auth.status).toBe('login-required');
  });

  it('createOrder inserts the server-confirmed order and blocks duplicate submissions', async () => {
    const store = useOrdersStore();
    store.$patch({ orders: [makeOrder({ id: 'PO-0001' })], loadStatus: 'ready' });
    const serverOrder = makeOrder({
      id: 'PO-0002',
      productName: 'New Widget',
      dueDate: '2026-05-05',
    });
    const pending = deferred<Order>();
    vi.mocked(ordersApi.createOrder).mockReturnValue(pending.promise);

    const first = store.createOrder({
      productName: 'New Widget',
      quantity: 10,
      unit: 'boxes',
      dueDate: '2026-05-05',
    });
    expect(store.isCreating).toBe(true);

    const second = await store.createOrder({
      productName: 'Duplicate',
      quantity: 10,
      unit: 'boxes',
      dueDate: '2026-05-05',
    });
    expect(second.ok).toBe(false);
    expect(ordersApi.createOrder).toHaveBeenCalledTimes(1);
    expect(ordersApi.createOrder).toHaveBeenCalledWith({
      productName: 'New Widget',
      quantity: 10,
      unit: 'boxes',
      dueDate: '2026-05-05',
    });

    pending.resolve(serverOrder);
    const result = await first;

    expect(result.ok).toBe(true);
    expect(store.isCreating).toBe(false);
    expect(store.sortedOrders.map((order) => order.id)).toEqual(['PO-0002', 'PO-0001']);
    expect(store.notice).toMatchObject({ kind: 'success', message: 'Order PO-0002 created.' });
  });

  it('createOrder preserves server field errors for the form', async () => {
    const store = useOrdersStore();
    vi.mocked(ordersApi.createOrder).mockRejectedValue(
      new ApiError(422, 'VALIDATION_ERROR', 'Request validation failed.', [
        { field: 'quantity', message: 'Quantity must be a positive whole number.' },
      ]),
    );

    const result = await store.createOrder({
      productName: 'Widget',
      quantity: 0,
      unit: 'pcs',
      dueDate: '2026-05-05',
    });

    expect(result).toEqual({
      ok: false,
      message: 'Request validation failed.',
      fieldErrors: [{ field: 'quantity', message: 'Quantity must be a positive whole number.' }],
      unauthorized: false,
    });
    expect(store.orders).toHaveLength(0);
    expect(store.isCreating).toBe(false);
    expect(store.notice?.kind).toBe('error');
  });

  it('advanceStatus updates local state only after the server confirms', async () => {
    const store = useOrdersStore();
    store.$patch({ orders: [makeOrder()], loadStatus: 'ready' });
    const updated = makeOrder({
      status: 'In Progress',
      updatedAt: '2026-05-01T10:00:00.000Z',
    });
    const pending = deferred<Order>();
    vi.mocked(ordersApi.updateOrderStatus).mockReturnValue(pending.promise);

    const firstRequest = store.advanceStatus('PO-0001', 'In Progress');

    expect(store.pendingIds).toEqual(['PO-0001']);
    expect(store.isPending('PO-0001')).toBe(true);
    expect(store.orders[0]?.status).toBe('Pending');

    const duplicate = await store.advanceStatus('PO-0001', 'In Progress');
    expect(duplicate).toBe(false);
    expect(ordersApi.updateOrderStatus).toHaveBeenCalledTimes(1);

    pending.resolve(updated);
    expect(await firstRequest).toBe(true);
    expect(store.orders[0]).toEqual(updated);
    expect(store.pendingIds).toEqual([]);
    expect(store.notice).toMatchObject({
      kind: 'success',
      message: 'Order PO-0001 moved to In Progress.',
    });
  });

  it('advanceStatus leaves state unchanged and reports a clear error when the server rejects', async () => {
    const store = useOrdersStore();
    const original = makeOrder();
    store.$patch({ orders: [original], loadStatus: 'ready' });
    vi.mocked(ordersApi.updateOrderStatus).mockRejectedValue(
      new ApiError(409, 'INVALID_TRANSITION', 'Invalid status transition.'),
    );

    const result = await store.advanceStatus('PO-0001', 'Completed');

    expect(result).toBe(false);
    expect(store.orders[0]).toEqual(original);
    expect(store.pendingIds).toEqual([]);
    expect(store.actionError).toBe('Could not update order PO-0001: Invalid status transition.');
    expect(store.notice?.kind).toBe('error');
  });
});
