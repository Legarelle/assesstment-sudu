import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import SummaryStrip from '../SummaryStrip.vue';

const BASE_PROPS = {
  total: 5,
  pending: 4,
  inProgress: 1,
  completed: 0,
  overdue: 0,
  dueSoon: 1,
};

describe('SummaryStrip', () => {
  it('leads with risk cards, quiets zero risk, and emits filter selections', async () => {
    const wrapper = mount(SummaryStrip, { props: BASE_PROPS });
    const cards = wrapper.findAll('.summary__card');

    expect(cards.map((card) => card.find('.summary__label').text())).toEqual([
      'Overdue',
      'Due within 7 days',
      'Pending',
      'In Progress',
      'Completed',
      'Total orders',
    ]);
    expect(cards[0]?.find('.summary__value').classes()).toContain('summary__value--zero');
    expect(cards[0]?.classes()).not.toContain('summary__card--active');
    expect(cards[1]?.classes()).toContain('summary__card--active');
    expect(cards[5]?.attributes('aria-pressed')).toBe('true');

    await cards[1]?.trigger('click');
    expect(wrapper.emitted('update:filter')).toEqual([['due-soon']]);
  });

  it('toggles a selected filter back to all orders', async () => {
    const wrapper = mount(SummaryStrip, {
      props: { ...BASE_PROPS, activeFilter: 'overdue', overdue: 2 },
    });
    const overdueCard = wrapper.findAll('.summary__card')[0];

    expect(overdueCard?.attributes('aria-pressed')).toBe('true');
    expect(overdueCard?.classes()).toContain('summary__card--active');

    await overdueCard?.trigger('click');
    expect(wrapper.emitted('update:filter')).toEqual([['all']]);
  });
});
