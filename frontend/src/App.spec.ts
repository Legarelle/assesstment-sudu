import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from './App.vue';
import * as ordersApi from './api/orders';
import { setAuthToken } from './api/client';
import { useOrdersStore } from './stores/orders';
import type { Order } from './types/order';

vi.mock('./api/orders', () => ({
  fetchOrders: vi.fn(),
  fetchOrderHistory: vi.fn(),
  createOrder: vi.fn(),
  updateOrderStatus: vi.fn(),
  addOrderProgress: vi.fn(),
  dropOrder: vi.fn(),
  extractOrderDocument: vi.fn(),
  attachOrderDocument: vi.fn(),
  removeOrderDocument: vi.fn(),
  fetchOrderDocument: vi.fn(),
}));

let wrapper: VueWrapper | null = null;

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

function makeOrder(overrides: Partial<Order> = {}): Order {
  const quantity = overrides.quantity ?? 40;
  const status = overrides.status ?? 'In Progress';
  return {
    id: 'PO-0002',
    productName: 'Hydraulic Valve Assembly',
    quantity,
    completedQuantity: status === 'Completed' ? quantity : 0,
    remainingQuantity: status === 'Completed' ? 0 : quantity,
    progressUpdates: [],
    unit: 'boxes',
    status,
    dueDate: '2026-05-10',
    createdAt: '2026-05-01T08:00:00.000Z',
    updatedAt: '2026-05-01T08:00:00.000Z',
    createdBy: 'manager',
    startedBy: 'manager',
    completedBy: null,
    droppedBy: null,
    droppedAt: null,
    attachment: null,
    ...overrides,
  };
}

async function mountApp() {
  const pinia = createPinia();
  setActivePinia(pinia);
  wrapper = mount(App, {
    global: { plugins: [pinia] },
    attachTo: document.body,
  });
  return { wrapper, store: useOrdersStore() };
}

beforeEach(() => {
  setAuthToken(null);
  vi.mocked(ordersApi.fetchOrders).mockReset();
  vi.mocked(ordersApi.fetchOrderHistory).mockReset().mockResolvedValue([]);
  vi.mocked(ordersApi.updateOrderStatus).mockReset();
  vi.mocked(ordersApi.fetchOrderDocument).mockReset();
  if (typeof HTMLDialogElement !== 'undefined') {
    if (!HTMLDialogElement.prototype.showModal) {
      HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
        this.setAttribute('open', '');
      };
    }
    if (!HTMLDialogElement.prototype.close) {
      HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
        this.removeAttribute('open');
      };
    }
  }
});

afterEach(() => {
  wrapper?.unmount();
  wrapper = null;
  document.body.innerHTML = '';
});

describe('App', () => {
  it('shows loading status instead of a zero count or active sort while orders load', async () => {
    const pending = deferred<Order[]>();
    vi.mocked(ordersApi.fetchOrders).mockReturnValue(pending.promise);
    const { wrapper } = await mountApp();

    expect(wrapper.find('.orders-section__count').text()).toBe('Loading orders…');
    expect(wrapper.find('.order-tools-toggle').exists()).toBe(false);
    expect(wrapper.find('.orders-section__sort-state').exists()).toBe(false);

    pending.resolve([]);
    await flushPromises();

    expect(wrapper.find('.orders-section').exists()).toBe(false);
    expect(wrapper.find('.empty').exists()).toBe(true);
  });

  it('confirms before completing an order and keeps it in progress when cancelled', async () => {
    const order = makeOrder({ completedQuantity: 40, remainingQuantity: 0 });
    const completed = makeOrder({
      status: 'Completed',
      completedQuantity: 40,
      remainingQuantity: 0,
      completedBy: 'manager',
    });
    vi.mocked(ordersApi.fetchOrders).mockResolvedValue([order]);
    vi.mocked(ordersApi.updateOrderStatus).mockResolvedValue(completed);
    const { wrapper } = await mountApp();
    await flushPromises();

    const completeButton = wrapper
      .findAll('.orders-table .row-actions button')
      .find((button) => button.text().includes('Complete'));
    await completeButton?.trigger('click');
    await flushPromises();

    expect(wrapper.find('.complete-panel').exists()).toBe(true);
    expect(ordersApi.updateOrderStatus).not.toHaveBeenCalled();

    await wrapper.find('.complete-panel__footer .btn--ghost').trigger('click');
    await flushPromises();
    expect(wrapper.find('.complete-panel').exists()).toBe(false);
    expect(ordersApi.updateOrderStatus).not.toHaveBeenCalled();

    await completeButton?.trigger('click');
    await flushPromises();
    await wrapper.find('.complete-panel__footer .btn--success').trigger('click');
    await flushPromises();

    expect(ordersApi.updateOrderStatus).toHaveBeenCalledWith('PO-0002', 'Completed');
    expect(wrapper.find('.complete-panel').exists()).toBe(false);
  });

  it('filters the queue from summary cards', async () => {
    const inProgress = makeOrder();
    const pending = makeOrder({
      id: 'PO-0001',
      productName: 'Safety Guard Panel',
      status: 'Pending',
      startedBy: null,
    });
    vi.mocked(ordersApi.fetchOrders).mockResolvedValue([inProgress, pending]);
    const { wrapper } = await mountApp();
    await flushPromises();

    expect(wrapper.find('.priority-head .priority-info-trigger').exists()).toBe(true);
    expect(wrapper.find('.order-tools-toggle').exists()).toBe(true);
    expect(wrapper.find('.orders-section__sort-state').text()).toContain('Due date');
    expect(wrapper.find('.priority-info').exists()).toBe(false);
    expect(wrapper.find('.priority-chip__max').text()).toBe('/100');

    const inProgressCard = wrapper
      .findAll('.summary__card')
      .find((card) => card.text().includes('In Progress'));
    expect(inProgressCard?.attributes('aria-pressed')).toBe('false');

    await inProgressCard?.trigger('click');
    await flushPromises();

    expect(inProgressCard?.attributes('aria-pressed')).toBe('true');
    expect(wrapper.find('.orders-section__count').text()).toBe('1 of 2 orders');
    const filteredRows = wrapper.findAll('.orders-table tbody tr.order-row');
    expect(filteredRows).toHaveLength(1);
    expect(filteredRows[0]?.text()).toContain('PO-0002');

    await inProgressCard?.trigger('click');
    await flushPromises();

    expect(inProgressCard?.attributes('aria-pressed')).toBe('false');
    expect(wrapper.find('.orders-section__count').text()).toBe('2 orders');
    expect(wrapper.findAll('.orders-table tbody tr.order-row')).toHaveLength(2);
  });

  it('sorts the queue from table headers and toggles direction on repeated clicks', async () => {
    const late = makeOrder({
      id: 'PO-0001',
      dueDate: '2026-06-10',
      quantity: 40,
      unit: 'boxes',
    });
    const early = makeOrder({
      id: 'PO-0002',
      dueDate: '2026-05-10',
      quantity: 900,
      unit: 'pcs',
    });
    vi.mocked(ordersApi.fetchOrders).mockResolvedValue([late, early]);
    const { wrapper } = await mountApp();
    await flushPromises();

    const headerButton = (label: string) =>
      wrapper.findAll('.orders-table thead .sort-button').find((button) => button.text() === label);
    const rowIds = () =>
      wrapper.findAll('.orders-table tbody tr.order-row .id-chip').map((chip) => chip.text());

    expect(rowIds()).toEqual(['PO-0002', 'PO-0001']);
    expect(wrapper.find('.orders-section__sort-state').text()).toContain('ascending');

    await headerButton('Due date')?.trigger('click');
    await flushPromises();
    expect(rowIds()).toEqual(['PO-0001', 'PO-0002']);
    expect(wrapper.find('.orders-section__sort-state').text()).toContain('descending');
    expect(
      wrapper
        .findAll('.orders-table thead th')
        .find((th) => th.text() === 'Due date')
        ?.attributes('aria-sort'),
    ).toBe('descending');

    await headerButton('Quantity')?.trigger('click');
    await flushPromises();
    expect(rowIds()).toEqual(['PO-0001', 'PO-0002']);
    expect(wrapper.find('.orders-section__sort-state').text()).toContain('Quantity');
    expect(wrapper.find('.orders-section__sort-state').text()).toContain('ascending');

    await headerButton('Quantity')?.trigger('click');
    await flushPromises();
    expect(rowIds()).toEqual(['PO-0002', 'PO-0001']);
    expect(wrapper.find('.orders-section__sort-state').text()).toContain('descending');
  });

  it('applies advanced filters, shows removable chips, and clears an empty result', async () => {
    const ordersList = [
      makeOrder({
        id: 'PO-0001',
        productName: 'Replacement Parts',
        quantity: 100,
        unit: 'sets',
        status: 'Pending',
        dueDate: '2020-01-02',
        startedBy: null,
      }),
      makeOrder({
        id: 'PO-0002',
        productName: 'Replacement Parts',
        quantity: 250,
        unit: 'sets',
        status: 'In Progress',
        dueDate: '2020-01-03',
      }),
      makeOrder({
        id: 'PO-0003',
        productName: 'Hydraulic Valve Assembly',
        quantity: 80,
        unit: 'boxes',
        status: 'In Progress',
        dueDate: '2020-01-04',
      }),
      makeOrder({
        id: 'PO-0004',
        productName: 'Control Units',
        quantity: 50,
        unit: 'pcs',
        status: 'Completed',
        dueDate: '2020-01-05',
        completedBy: 'manager',
      }),
      makeOrder({
        id: 'PO-0005',
        productName: 'Replacement Parts',
        quantity: 100,
        unit: 'pcs',
        status: 'Pending',
        dueDate: '2020-01-06',
        startedBy: null,
      }),
    ];
    vi.mocked(ordersApi.fetchOrders).mockResolvedValue(ordersList);
    const { wrapper } = await mountApp();
    await flushPromises();

    await wrapper.find('.order-tools-toggle').trigger('click');
    await flushPromises();
    expect(wrapper.find('.order-panel').exists()).toBe(true);

    const rowIds = () =>
      wrapper.findAll('.orders-table tbody tr.order-row .id-chip').map((chip) => chip.text());
    const unitChip = (label: string) =>
      wrapper.findAll('.unit-chip').find((chip) => chip.text() === label);

    await wrapper.find('#order-panel-product').setValue('Replacement');
    await flushPromises();
    expect(wrapper.find('.orders-section__count').text()).toBe('3 of 5 orders');
    expect(rowIds()).toEqual(['PO-0001', 'PO-0002', 'PO-0005']);

    await wrapper.find('#order-panel-status').setValue('Pending');
    await flushPromises();
    expect(wrapper.find('.orders-section__count').text()).toBe('2 of 5 orders');
    expect(rowIds()).toEqual(['PO-0001', 'PO-0005']);

    await wrapper.find('#order-panel-quantity-op').setValue('lte');
    await flushPromises();
    await wrapper.find('[aria-label="Quantity value"]').setValue('100');
    await flushPromises();
    expect(wrapper.find('.orders-section__count').text()).toBe('2 of 5 orders');

    await unitChip('sets')?.trigger('click');
    await flushPromises();
    await unitChip('boxes')?.trigger('click');
    await flushPromises();
    expect(wrapper.find('.orders-section__count').text()).toBe('1 of 5 orders');
    expect(rowIds()).toEqual(['PO-0001']);

    await wrapper.find('#order-panel-priority').setValue('50');
    await flushPromises();
    expect(wrapper.find('.order-panel__result').text()).toBe('Showing 1 of 5 orders');
    expect(wrapper.findAll('.filter-chip').map((chip) => chip.text())).toEqual([
      'Product: Replacement',
      'Status: Pending',
      'Quantity ≤ 100',
      'Units: boxes, sets',
      'Priority ≥ 50',
    ]);

    const unitsChip = wrapper
      .findAll('.filter-chip')
      .find((chip) => chip.text().startsWith('Units:'));
    await unitsChip?.trigger('click');
    await flushPromises();
    expect(wrapper.find('.orders-section__count').text()).toBe('2 of 5 orders');
    expect(rowIds()).toEqual(['PO-0001', 'PO-0005']);

    await wrapper.find('#order-panel-product').setValue('zzzz');
    await flushPromises();
    expect(wrapper.find('.orders-section__count').text()).toBe('0 of 5 orders');
    expect(wrapper.find('.orders-table').exists()).toBe(false);
    expect(wrapper.find('.filter-empty__title').text()).toBe(
      'No orders match the current filters.',
    );

    await wrapper.find('.filter-empty button').trigger('click');
    await flushPromises();
    expect(wrapper.find('.filter-empty').exists()).toBe(false);
    expect(wrapper.find('.orders-section__count').text()).toBe('5 orders');
    expect(rowIds()).toHaveLength(5);
    expect(wrapper.findAll('.filter-chip')).toHaveLength(0);
    expect(wrapper.find('.order-panel__result').text()).toBe('Showing 5 of 5 orders');
  });

  it('resets sort and filters from the panel reset control', async () => {
    const late = makeOrder({ id: 'PO-0001', dueDate: '2026-06-10', quantity: 900 });
    const early = makeOrder({ id: 'PO-0002', dueDate: '2026-05-10', quantity: 40 });
    vi.mocked(ordersApi.fetchOrders).mockResolvedValue([late, early]);
    const { wrapper } = await mountApp();
    await flushPromises();

    const dueDateHeader = wrapper
      .findAll('.orders-table thead .sort-button')
      .find((button) => button.text() === 'Due date');
    await dueDateHeader?.trigger('click');
    await flushPromises();
    expect(wrapper.find('.orders-section__sort-state').text()).toContain('descending');

    await wrapper.find('.order-tools-toggle').trigger('click');
    await flushPromises();
    await wrapper.find('.order-panel__reset').trigger('click');
    await flushPromises();

    expect(wrapper.find('.orders-section__sort-state').text()).toContain('Due date');
    expect(wrapper.find('.orders-section__sort-state').text()).toContain('ascending');
    expect(wrapper.find('.order-panel__reset').exists()).toBe(false);
    expect(
      wrapper.findAll('.orders-table tbody tr.order-row .id-chip').map((chip) => chip.text()),
    ).toEqual(['PO-0002', 'PO-0001']);
  });

  it('opens the document popup from the order document icon and previews the file', async () => {
    const originalCreate = Object.getOwnPropertyDescriptor(URL, 'createObjectURL');
    const originalRevoke = Object.getOwnPropertyDescriptor(URL, 'revokeObjectURL');
    Object.defineProperty(URL, 'createObjectURL', {
      value: vi.fn(() => 'blob:document-preview'),
      configurable: true,
    });
    Object.defineProperty(URL, 'revokeObjectURL', { value: vi.fn(), configurable: true });
    try {
      const order = makeOrder({
        attachment: {
          fileName: 'bracket-photo.png',
          mimeType: 'image/png',
          sizeBytes: 4,
          updatedAt: '2026-05-01T08:00:00.000Z',
        },
      });
      vi.mocked(ordersApi.fetchOrders).mockResolvedValue([order]);
      vi.mocked(ordersApi.fetchOrderDocument).mockResolvedValue(
        new Blob(['png'], { type: 'image/png' }),
      );
      const { wrapper } = await mountApp();
      await flushPromises();

      const documentButton = wrapper.find('.orders-table .doc-button--attached');
      expect(documentButton.exists()).toBe(true);
      expect(documentButton.attributes('aria-label')).toBe(
        'View document for order PO-0002: bracket-photo.png',
      );

      await documentButton.trigger('click');
      await flushPromises();

      expect(ordersApi.fetchOrderDocument).toHaveBeenCalledWith('PO-0002', expect.any(AbortSignal));
      expect(wrapper.find('.document-panel').exists()).toBe(true);
      expect(wrapper.find('.document-panel__image').attributes('src')).toBe(
        'blob:document-preview',
      );
    } finally {
      if (originalCreate) Object.defineProperty(URL, 'createObjectURL', originalCreate);
      else Reflect.deleteProperty(URL, 'createObjectURL');
      if (originalRevoke) Object.defineProperty(URL, 'revokeObjectURL', originalRevoke);
      else Reflect.deleteProperty(URL, 'revokeObjectURL');
    }
  });

  it('opens the create-order dialog with the N shortcut outside editable fields', async () => {
    vi.mocked(ordersApi.fetchOrders).mockResolvedValue([makeOrder()]);
    const { wrapper } = await mountApp();
    await flushPromises();

    const input = document.createElement('input');
    document.body.appendChild(input);
    input.focus();
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'n', bubbles: true }));
    await flushPromises();
    expect(wrapper.find('.create-dialog').attributes('open')).toBeUndefined();

    input.remove();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'n', bubbles: true }));
    await flushPromises();
    expect(wrapper.find('.create-dialog').attributes('open')).toBeDefined();
  });
});
