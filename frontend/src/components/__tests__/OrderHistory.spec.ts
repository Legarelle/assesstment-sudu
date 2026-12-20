import { flushPromises, mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import type { Order } from '../../types/order';
import { formatDisplayDate } from '../../utils/calendarDate';
import OrderHistory from '../OrderHistory.vue';

function droppedOrder(index: number): Order {
  const day = String(index).padStart(2, '0');
  return {
    id: `PO-${String(index).padStart(4, '0')}`,
    productName: `Dropped item ${index}`,
    quantity: 10,
    completedQuantity: 0,
    remainingQuantity: 10,
    progressUpdates: [],
    unit: 'pcs',
    status: 'Pending',
    dueDate: '2026-12-24',
    createdAt: '2026-12-01T08:00:00.000Z',
    updatedAt: `2026-12-${day}T09:00:00.000Z`,
    createdBy: 'manager',
    startedBy: null,
    completedBy: null,
    droppedBy: 'manager',
    droppedAt: `2026-12-${day}T09:00:00.000Z`,
    attachment: null,
  };
}

describe('OrderHistory', () => {
  it('starts collapsed, formats dates consistently, and pages the dropped orders', async () => {
    const orders = Array.from({ length: 10 }, (_, index) => droppedOrder(index + 1));
    const wrapper = mount(OrderHistory, {
      props: { orders, status: 'ready', error: null },
    });
    const toggle = wrapper.find('.order-history__toggle');

    expect(toggle.attributes('aria-expanded')).toBe('false');
    expect(toggle.text()).toBe('Show history');
    expect(wrapper.find('#history-panel').exists()).toBe(false);

    await toggle.trigger('click');
    await flushPromises();

    expect(toggle.attributes('aria-expanded')).toBe('true');
    expect(toggle.text()).toBe('Hide history');
    expect(wrapper.find('#history-panel').exists()).toBe(true);
    expect(wrapper.findAll('.history-row')).toHaveLength(8);
    expect(wrapper.findAll('.history-card--item')).toHaveLength(8);
    expect(wrapper.find('.history-date time').text()).toBe(formatDisplayDate('2026-12-24'));
    expect(wrapper.find('.history-date time').attributes('datetime')).toBe('2026-12-24');
    expect(wrapper.find('.order-history__more').text()).toContain('Showing 8 of 10 dropped orders');

    await wrapper.find('.order-history__more button').trigger('click');
    await flushPromises();

    expect(wrapper.findAll('.history-row')).toHaveLength(10);
    expect(wrapper.findAll('.history-card--item')).toHaveLength(10);
    expect(wrapper.find('.order-history__more').exists()).toBe(false);
  });
});
