import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import type { Order } from '../../types/order';
import OrderCardList from '../OrderCardList.vue';

const TODAY = '2026-05-01';

function inProgressOrder(remainingQuantity = 7): Order {
  const quantity = 20;
  return {
    id: 'PO-0001',
    productName: 'Valve Housing',
    quantity,
    completedQuantity: quantity - remainingQuantity,
    remainingQuantity,
    progressUpdates: [],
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
}

describe('OrderCardList progress actions', () => {
  it('shows completed and remaining quantities and opens the progress timeline', async () => {
    const order = inProgressOrder();
    const wrapper = mount(OrderCardList, {
      props: { orders: [order], pendingIds: [], today: TODAY },
    });

    expect(wrapper.find('.order-card__progress-summary').text()).toBe(
      '13 boxes done · 7 boxes left',
    );
    const progressButton = wrapper.get('.order-card__action');
    expect(progressButton.text()).toBe('Log progress');
    expect(progressButton.attributes('aria-label')).toBe(
      'Log progress for order PO-0001; 7 boxes left',
    );
    await progressButton.trigger('click');
    expect(wrapper.emitted('progress')).toEqual([[order]]);
  });

  it('offers completion only after no quantity remains', () => {
    const wrapper = mount(OrderCardList, {
      props: { orders: [inProgressOrder(0)], pendingIds: [], today: TODAY },
    });

    expect(wrapper.get('.order-card__action').text()).toBe('Complete');
    expect(wrapper.find('.order-card__timeline').exists()).toBe(true);
  });
});
