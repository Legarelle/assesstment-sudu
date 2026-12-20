import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../api/client';
import * as ordersApi from '../../api/orders';
import type { Order } from '../../types/order';
import { useAuthStore } from '../auth';
import { useOrdersStore } from '../orders';

vi.mock('../../api/orders', () => ({
  fetchOrders: vi.fn(),
  fetchOrderHistory: vi.fn(),
  createOrder: vi.fn(),
  updateOrderStatus: vi.fn(),
  dropOrder: vi.fn(),
  attachOrderDocument: vi.fn(),
  addOrderProgress: vi.fn(),
  removeOrderDocument: vi.fn(),
  fetchOrderDocument: vi.fn(),
}));

const TODAY = '2026-05-01';

function makeOrder(overrides: Partial<Order> = {}): Order {
  const quantity = overrides.quantity ?? 120;
  const status = overrides.status ?? 'Pending';
  return {
    id: 'PO-0001',
    productName: 'Widget A',
    quantity,
    completedQuantity: status === 'Completed' ? quantity : 0,
    remainingQuantity: status === 'Completed' ? 0 : quantity,
    progressUpdates: [],
    unit: 'pcs',
    status,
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
    vi.mocked(ordersApi.addOrderProgress).mockReset();
    vi.mocked(ordersApi.attachOrderDocument).mockReset();
    vi.mocked(ordersApi.removeOrderDocument).mockReset();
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

  it('supports column sorting with direction toggles and keeps due-date ascending as default', () => {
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

    expect(store.sortField).toBe('dueDate');
    expect(store.sortDirection).toBe('asc');
    expect(store.sortedOrders.map((order) => order.id)).toEqual(['PO-0002', 'PO-0003', 'PO-0001']);

    store.toggleSort('dueDate');
    expect(store.sortDirection).toBe('desc');
    expect(store.sortedOrders.map((order) => order.id)).toEqual(['PO-0001', 'PO-0003', 'PO-0002']);

    store.toggleSort('priority');
    expect(store.sortField).toBe('priority');
    expect(store.sortDirection).toBe('asc');
    expect(store.sortedOrders.map((order) => order.id)).toEqual(['PO-0001', 'PO-0002', 'PO-0003']);

    store.toggleSort('priority');
    expect(store.sortDirection).toBe('desc');
    expect(store.sortedOrders.map((order) => order.id)).toEqual(['PO-0002', 'PO-0001', 'PO-0003']);

    store.setSort({ field: 'quantity', direction: 'desc' });
    expect(store.sortField).toBe('quantity');
    expect(store.sortDirection).toBe('desc');
    expect(store.sortedOrders.map((order) => order.id)).toEqual(['PO-0001', 'PO-0003', 'PO-0002']);

    store.reset();
    expect(store.sortField).toBe('dueDate');
    expect(store.sortDirection).toBe('asc');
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

  it('createOrder uploads the selected document and keeps the attached order', async () => {
    const store = useOrdersStore();
    store.$patch({ orders: [makeOrder({ id: 'PO-0001' })], loadStatus: 'ready' });
    const file = new File(['%PDF-1.4'], 'Factory Production Order.pdf', {
      type: 'application/pdf',
    });

    const created = makeOrder({
      id: 'PO-0002',
      productName: 'New Widget',
      dueDate: '2026-05-05',
    });
    const attached = makeOrder({
      ...created,
      attachment: {
        fileName: 'Factory Production Order.pdf',
        mimeType: 'application/pdf',
        sizeBytes: file.size,
        updatedAt: '2026-05-01T10:00:00.000Z',
      },
    });
    vi.mocked(ordersApi.createOrder).mockResolvedValueOnce(created);
    vi.mocked(ordersApi.attachOrderDocument).mockResolvedValueOnce(attached);

    const result = await store.createOrder(
      { productName: 'New Widget', quantity: 10, unit: 'boxes', dueDate: '2026-05-05' },
      file,
    );

    expect(ordersApi.attachOrderDocument).toHaveBeenCalledWith('PO-0002', file);
    expect(result).toEqual({ ok: true, order: attached });
    expect(store.sortedOrders.find((order) => order.id === 'PO-0002')?.attachment).toEqual(
      attached.attachment,
    );
    expect(store.notice).toMatchObject({
      kind: 'success',
      message: 'Order PO-0002 created with the document attached.',
    });
  });

  it('addProgress persists the server response in the order list', async () => {
    const store = useOrdersStore();
    const existing = makeOrder({ status: 'In Progress', startedBy: 'manager' });
    const updated = makeOrder({
      status: 'In Progress',
      completedQuantity: 24,
      remainingQuantity: 96,
      progressUpdates: [
        {
          id: 1,
          quantityCompleted: 24,
          completedQuantity: 24,
          remainingQuantity: 96,
          createdAt: '2026-05-01T10:00:00.000Z',
          createdBy: 'manager',
        },
      ],
    });
    store.$patch({ orders: [existing], loadStatus: 'ready' });
    vi.mocked(ordersApi.addOrderProgress).mockResolvedValue(updated);

    const outcome = await store.addProgress(existing.id, 24);

    expect(ordersApi.addOrderProgress).toHaveBeenCalledWith(existing.id, 24);
    expect(outcome).toEqual({ ok: true, order: updated });
    expect(store.orders[0]).toEqual(updated);
    expect(store.notice?.message).toContain('96 pcs remaining');
  });

  it('createOrder still succeeds with a warning when the document upload fails', async () => {
    const store = useOrdersStore();
    const created = makeOrder({ id: 'PO-0001' });
    vi.mocked(ordersApi.createOrder).mockResolvedValueOnce(created);
    vi.mocked(ordersApi.attachOrderDocument).mockRejectedValueOnce(
      new ApiError(502, 'INTERNAL_ERROR', 'Document storage is unavailable.'),
    );

    const result = await store.createOrder(
      { productName: 'Widget A', quantity: 120, unit: 'pcs', dueDate: '2026-05-20' },
      new File(['%PDF-1.4'], 'order.pdf', { type: 'application/pdf' }),
    );

    expect(result).toEqual({
      ok: true,
      order: created,
      attachmentError: 'Document storage is unavailable.',
    });
    expect(store.orders).toHaveLength(1);
    expect(store.notice).toMatchObject({ kind: 'error' });
  });

  it('attachDocument and removeDocument update the stored order', async () => {
    const store = useOrdersStore();
    const original = makeOrder();
    store.$patch({ orders: [original], loadStatus: 'ready' });
    const file = new File(['png'], 'reference.png', { type: 'image/png' });
    const attached = makeOrder({
      attachment: {
        fileName: 'reference.png',
        mimeType: 'image/png',
        sizeBytes: 3,
        updatedAt: '2026-05-01T10:00:00.000Z',
      },
    });
    vi.mocked(ordersApi.attachOrderDocument).mockResolvedValueOnce(attached);

    const attachOutcome = await store.attachDocument('PO-0001', file);

    expect(ordersApi.attachOrderDocument).toHaveBeenCalledWith('PO-0001', file);
    expect(attachOutcome).toEqual({ ok: true, order: attached });
    expect(store.orders[0]).toEqual(attached);
    expect(store.pendingIds).toEqual([]);
    expect(store.notice).toMatchObject({
      kind: 'success',
      message: 'Document attached to order PO-0001.',
    });

    const cleared = makeOrder({ attachment: null });
    vi.mocked(ordersApi.removeOrderDocument).mockResolvedValueOnce(cleared);

    const removeOutcome = await store.removeDocument('PO-0001');

    expect(ordersApi.removeOrderDocument).toHaveBeenCalledWith('PO-0001');
    expect(removeOutcome).toEqual({ ok: true, order: cleared });
    expect(store.orders[0]?.attachment).toBeNull();
    expect(store.notice).toMatchObject({
      kind: 'success',
      message: 'Document removed from order PO-0001.',
    });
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
