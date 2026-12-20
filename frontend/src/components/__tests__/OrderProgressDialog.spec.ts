import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as ordersApi from '../../api/orders';
import { useOrdersStore } from '../../stores/orders';
import type { Order } from '../../types/order';
import OrderProgressDialog from '../OrderProgressDialog.vue';

vi.mock('../../api/orders', () => ({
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

const existingOrder: Order = {
  id: 'PO-0001',
  productName: 'Hydraulic Valve Assembly',
  quantity: 20,
  completedQuantity: 8,
  remainingQuantity: 12,
  progressUpdates: [
    {
      id: 1,
      quantityCompleted: 8,
      completedQuantity: 8,
      remainingQuantity: 12,
      createdAt: '2026-05-01T10:00:00.000Z',
      createdBy: 'manager',
    },
  ],
  unit: 'boxes',
  status: 'In Progress',
  dueDate: '2026-05-20',
  createdAt: '2026-05-01T08:00:00.000Z',
  updatedAt: '2026-05-01T08:00:00.000Z',
  createdBy: 'manager',
  startedBy: 'manager',
  completedBy: null,
  droppedBy: null,
  droppedAt: null,
  attachment: null,
};

let wrapper: VueWrapper | null = null;

async function mountDialog(order: Order | null = existingOrder) {
  const pinia = createPinia();
  setActivePinia(pinia);
  const store = useOrdersStore();
  if (order) store.$patch({ orders: [order], loadStatus: 'ready' });
  wrapper = mount(OrderProgressDialog, {
    props: { order },
    global: { plugins: [pinia] },
    attachTo: document.body,
  });
  await flushPromises();
  return { wrapper, store };
}

beforeEach(() => {
  vi.mocked(ordersApi.addOrderProgress).mockReset();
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

describe('OrderProgressDialog', () => {
  it('shows remaining quantity and a dated, attributed shift timeline', async () => {
    const { wrapper: target } = await mountDialog();

    expect(target.text()).toContain('8 boxes completed');
    expect(target.text()).toContain('12 boxes left');
    expect(target.text()).toContain('+8 boxes');
    expect(target.text()).toContain('Logged by manager');
    expect(target.find('progress').attributes('max')).toBe('20');
  });

  it('submits a quantity increment and emits the updated order', async () => {
    const updated: Order = {
      ...existingOrder,
      completedQuantity: 12,
      remainingQuantity: 8,
      progressUpdates: [
        ...existingOrder.progressUpdates,
        {
          id: 2,
          quantityCompleted: 4,
          completedQuantity: 12,
          remainingQuantity: 8,
          createdAt: '2026-05-02T10:00:00.000Z',
          createdBy: 'manager',
        },
      ],
    };
    vi.mocked(ordersApi.addOrderProgress).mockResolvedValue(updated);
    const { wrapper: target } = await mountDialog();
    const input = target.get<HTMLInputElement>('#quantity-completed');
    await input.setValue('4');
    await target.get('form').trigger('submit');
    await flushPromises();

    expect(ordersApi.addOrderProgress).toHaveBeenCalledWith('PO-0001', 4);
    expect(target.emitted('updated')).toEqual([[updated]]);
    expect(target.text()).toContain('12 boxes left');
  });

  it('does not allow reporting more than the remaining quantity', async () => {
    const { wrapper: target } = await mountDialog();
    const input = target.get<HTMLInputElement>('#quantity-completed');
    await input.setValue('13');

    expect(target.get('button[type="submit"]').attributes('disabled')).toBeDefined();
    expect(ordersApi.addOrderProgress).not.toHaveBeenCalled();
  });

  it('explains when no quantity remains to be recorded', async () => {
    await mountDialog({ ...existingOrder, completedQuantity: 20, remainingQuantity: 0 });

    expect(wrapper?.find('form').exists()).toBe(false);
    expect(wrapper?.text()).toContain('All 20 boxes are accounted for');
  });
});
