import { mount, type VueWrapper } from '@vue/test-utils';
import { afterEach, describe, expect, it } from 'vitest';
import { createEmptyAdvancedFilters, type AdvancedOrderFilters } from '../../utils/filters';
import { DEFAULT_SORT, SORT_FIELDS } from '../../utils/sorting';
import OrderFilterPanel from '../OrderFilterPanel.vue';

let wrapper: VueWrapper | null = null;

function mountPanel(
  overrides: Partial<{
    filters: AdvancedOrderFilters;
    sort: typeof DEFAULT_SORT;
    resultCount: number;
    totalCount: number;
    canReset: boolean;
  }> = {},
) {
  wrapper = mount(OrderFilterPanel, {
    props: {
      filters: createEmptyAdvancedFilters(),
      sort: DEFAULT_SORT,
      resultCount: 5,
      totalCount: 5,
      canReset: false,
      ...overrides,
    },
  });
  return wrapper;
}

afterEach(() => {
  wrapper?.unmount();
  wrapper = null;
});

describe('OrderFilterPanel', () => {
  it('renders sort controls, filter fields, and every unit chip', () => {
    const panel = mountPanel();
    const sortOptions = panel
      .findAll('#order-panel-sort-field option')
      .map((option) => option.text());

    expect(sortOptions).toEqual([
      'Order ID',
      'Product',
      'Quantity',
      'Status',
      'Activity',
      'Due date',
      'Priority',
    ]);
    expect(panel.findAll('#order-panel-sort-field option')).toHaveLength(SORT_FIELDS.length);
    expect(panel.findAll('.direction-toggle__button').map((button) => button.text())).toEqual([
      'Ascending',
      'Descending',
    ]);
    expect(panel.findAll('.direction-toggle__button')[0]?.attributes('aria-pressed')).toBe('true');
    expect(panel.findAll('#order-panel-status option').map((option) => option.text())).toEqual([
      'Any status',
      'Pending',
      'In Progress',
      'Completed',
    ]);
    expect(panel.findAll('.unit-chip').map((chip) => chip.text())).toEqual([
      'Any',
      'pcs',
      'boxes',
      'packs',
      'pallets',
      'sets',
      'pairs',
      'kg',
      'g',
      'L',
      'mL',
      'm',
      'cm',
      'rolls',
      'sheets',
      'bags',
      'drums',
    ]);
    expect(panel.find<HTMLInputElement>('[aria-label="Quantity value"]').element.disabled).toBe(
      true,
    );
    expect(panel.find('.order-panel__result').text()).toBe('Showing 5 of 5 orders');
    expect(panel.find('.order-panel__reset').exists()).toBe(false);
  });

  it('emits filter updates for product, status, priority, quantity, and unit chips', async () => {
    const panel = mountPanel();
    const base = createEmptyAdvancedFilters();

    await panel.find('#order-panel-product').setValue('Replacement');
    expect(panel.emitted('update:filters')?.at(-1)).toEqual([{ ...base, product: 'Replacement' }]);

    await panel.find('#order-panel-status').setValue('Completed');
    expect(panel.emitted('update:filters')?.at(-1)).toEqual([{ ...base, status: 'Completed' }]);

    await panel.find('#order-panel-priority').setValue('150');
    expect(panel.emitted('update:filters')?.at(-1)).toEqual([{ ...base, minPriority: '100' }]);

    await panel.find('#order-panel-quantity-op').setValue('lte');
    expect(panel.emitted('update:filters')?.at(-1)).toEqual([{ ...base, quantityOperator: 'lte' }]);

    await panel.setProps({ filters: { ...base, quantityOperator: 'lte' } });
    const quantityInput = panel.find('[aria-label="Quantity value"]');
    expect(quantityInput.attributes('disabled')).toBeUndefined();
    await quantityInput.setValue('100');
    expect(panel.emitted('update:filters')?.at(-1)).toEqual([
      { ...base, quantityOperator: 'lte', quantityValue: '100' },
    ]);

    const setsChip = panel.findAll('.unit-chip').find((chip) => chip.text() === 'sets');
    await setsChip?.trigger('click');
    expect(panel.emitted('update:filters')?.at(-1)).toEqual([
      { ...base, quantityOperator: 'lte', units: ['sets'] },
    ]);

    await panel.setProps({ filters: { ...base, units: ['sets'] } });
    const pcsChip = panel.findAll('.unit-chip').find((chip) => chip.text() === 'pcs');
    await pcsChip?.trigger('click');
    expect(panel.emitted('update:filters')?.at(-1)).toEqual([{ ...base, units: ['pcs', 'sets'] }]);

    const anyChip = panel.findAll('.unit-chip').find((chip) => chip.text() === 'Any');
    await anyChip?.trigger('click');
    expect(panel.emitted('update:filters')?.at(-1)).toEqual([{ ...base, units: [] }]);
  });

  it('warns when a quantity condition has no number yet', async () => {
    const panel = mountPanel({
      filters: { ...createEmptyAdvancedFilters(), quantityOperator: 'lte' },
    });

    expect(panel.find('.order-panel__hint--warning').text()).toBe(
      'Enter a whole number to apply the limit.',
    );
    expect(panel.find<HTMLInputElement>('[aria-label="Quantity value"]').element.disabled).toBe(
      false,
    );
  });

  it('emits sort changes from the field select and direction buttons', async () => {
    const panel = mountPanel({ sort: { field: 'dueDate', direction: 'asc' } });

    await panel.find('#order-panel-sort-field').setValue('priority');
    expect(panel.emitted('update:sort')?.at(-1)).toEqual([{ field: 'priority', direction: 'asc' }]);

    const descending = panel
      .findAll('.direction-toggle__button')
      .find((button) => button.text() === 'Descending');
    await descending?.trigger('click');
    expect(panel.emitted('update:sort')?.at(-1)).toEqual([{ field: 'dueDate', direction: 'desc' }]);
  });

  it('emits reset, close, and Escape events', async () => {
    const panel = mountPanel({ canReset: true });

    await panel.find('.order-panel__reset').trigger('click');
    expect(panel.emitted('reset')).toHaveLength(1);

    await panel.find('.order-panel__close').trigger('click');
    expect(panel.emitted('close')).toHaveLength(1);

    await panel.find('.order-panel').trigger('keydown', { key: 'Escape' });
    expect(panel.emitted('close')).toHaveLength(2);
  });
});
