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
  dropOrder: vi.fn(),
  extractOrderDocument: vi.fn(),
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
  return {
    id: 'PO-0002',
    productName: 'Hydraulic Valve Assembly',
    quantity: 40,
    unit: 'boxes',
    status: 'In Progress',
    dueDate: '2026-05-10',
    createdAt: '2026-05-01T08:00:00.000Z',
    updatedAt: '2026-05-01T08:00:00.000Z',
    createdBy: 'manager',
    startedBy: 'manager',
    completedBy: null,
    droppedBy: null,
    droppedAt: null,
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
    expect(wrapper.find('.sort-control').exists()).toBe(false);

    pending.resolve([]);
    await flushPromises();

    expect(wrapper.find('.orders-section').exists()).toBe(false);
    expect(wrapper.find('.empty').exists()).toBe(true);
  });

  it('confirms before completing an order and keeps it in progress when cancelled', async () => {
    const order = makeOrder();
    const completed = makeOrder({ status: 'Completed', completedBy: 'manager' });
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

  it('filters the queue from summary cards and shows the priority explainer', async () => {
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

    expect(wrapper.find('.priority-info__body').text()).toContain('Not AI');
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
