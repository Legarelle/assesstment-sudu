import { mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { describe, expect, it } from 'vitest';
import type { Order } from '../../types/order';
import { useOrdersStore } from '../../stores/orders';
import OrdersTable from '../OrdersTable.vue';

const TODAY = '2026-05-01';

const MOCK_ORDERS: Order[] = [
  {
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
  },
  {
    id: 'PO-0002',
    productName: 'Widget B',
    quantity: 40,
    unit: 'boxes',
    status: 'In Progress',
    dueDate: '2026-05-03',
    createdAt: '2026-05-01T08:00:00.000Z',
    updatedAt: '2026-05-01T08:00:00.000Z',
    createdBy: 'manager',
    startedBy: 'manager',
    completedBy: null,
    droppedBy: null,
    droppedAt: null,
  },
  {
    id: 'PO-0003',
    productName: 'Widget C',
    quantity: 15,
    unit: 'kg',
    status: 'Completed',
    dueDate: '2026-04-29',
    createdAt: '2026-05-01T08:00:00.000Z',
    updatedAt: '2026-05-01T08:00:00.000Z',
    createdBy: 'manager',
    startedBy: 'manager',
    completedBy: 'manager',
    droppedBy: null,
    droppedAt: null,
  },
];

function mountTable(overrides: { pendingIds?: string[] } = {}) {
  const pinia = createPinia();
  setActivePinia(pinia);
  const store = useOrdersStore();
  store.$patch({
    orders: MOCK_ORDERS,
    today: TODAY,
    loadStatus: 'ready',
    pendingIds: overrides.pendingIds ?? [],
  });
  const wrapper = mount(OrdersTable, {
    props: {
      orders: store.sortedOrders,
      pendingIds: store.pendingIds,
      today: store.today,
    },
    global: { plugins: [pinia] },
  });
  return { wrapper, store };
}

describe('OrdersTable', () => {
  it('renders the documented columns', () => {
    const { wrapper } = mountTable();
    const headers = wrapper.findAll('thead th').map((th) => th.text());

    expect(headers).toEqual([
      'Order ID',
      'Product',
      'Quantity',
      'Status',
      'Activity',
      'Due date',
      'Priority',
      'Action',
    ]);
    expect(wrapper.find('caption').text()).toBe('Production orders');
  });

  it('shows the heuristic priority score and omits it for completed orders', () => {
    const { wrapper } = mountTable();
    const rows = wrapper.findAll('tbody tr.order-row');

    // Sorted by due date: PO-0003 (completed), PO-0002 (in 2 days), PO-0001 (in 19 days).
    expect(rows.map((row) => row.find('.priority-value').text().trim())).toEqual(['—', '67', '29']);
    expect(rows[0]?.find('.cell-priority').text()).toContain('No score for completed orders');
    expect(rows[1]?.find('.priority-max').text()).toBe('/100');
  });

  it('renders one row per order with ID, product, quantity and unit, and status pill', () => {
    const { wrapper } = mountTable();
    const rows = wrapper.findAll('tbody tr.order-row');

    expect(rows).toHaveLength(3);
    // Sorted by due date: PO-0003 (2026-04-29), PO-0002 (2026-05-03), PO-0001 (2026-05-20).
    expect(rows.map((row) => row.find('.id-chip').text())).toEqual([
      'PO-0003',
      'PO-0002',
      'PO-0001',
    ]);
    expect(wrapper.findAll('.status-pill__label').map((pill) => pill.text())).toEqual([
      'Completed',
      'In Progress',
      'Pending',
    ]);
    expect(wrapper.findAll('.status-pill--pending')).toHaveLength(1);
    expect(wrapper.findAll('.status-pill--in-progress')).toHaveLength(1);
    expect(wrapper.findAll('.status-pill--completed')).toHaveLength(1);
    const pendingRow = rows.find((row) => row.text().includes('PO-0001'));
    const inProgressRow = rows.find((row) => row.text().includes('PO-0002'));
    const completedRow = rows.find((row) => row.text().includes('PO-0003'));
    expect(pendingRow?.find('.cell-product').text()).toBe('Widget A');
    expect(pendingRow?.find('.cell-qty').text()).toBe('120 pcs');
    expect(inProgressRow?.find('.cell-qty').text()).toBe('40 boxes');
    expect(completedRow?.find('.cell-qty').text()).toBe('15 kg');
  });

  it('offers the status action only for Pending and In Progress orders', () => {
    const { wrapper } = mountTable();
    const rows = wrapper.findAll('tbody tr.order-row');
    const pendingRow = rows.find((row) => row.text().includes('PO-0001'));
    const inProgressRow = rows.find((row) => row.text().includes('PO-0002'));
    const completedRow = rows.find((row) => row.text().includes('PO-0003'));

    const startButton = pendingRow?.find('button');
    expect(startButton?.exists()).toBe(true);
    expect(startButton?.text()).toContain('Start');
    expect(startButton?.attributes('aria-label')).toBe('Start order PO-0001 (move to In Progress)');

    const completeButton = inProgressRow?.find('button');
    expect(completeButton?.exists()).toBe(true);
    expect(completeButton?.text()).toContain('Complete');
    expect(completeButton?.attributes('aria-label')).toBe(
      'Complete order PO-0002 (move to Completed)',
    );

    expect(completedRow?.findAll('button')).toHaveLength(1);
    expect(completedRow?.find('button').text()).toContain('Drop to history');
    expect(completedRow?.find('button').attributes('aria-label')).toBe(
      'Drop order PO-0003 to history',
    );
  });

  it('emits the requested transition when the action button is clicked', async () => {
    const { wrapper } = mountTable();
    const rows = wrapper.findAll('tbody tr.order-row');
    const pendingRow = rows.find((row) => row.text().includes('PO-0001'));
    const inProgressRow = rows.find((row) => row.text().includes('PO-0002'));

    await pendingRow?.find('button').trigger('click');
    await inProgressRow?.find('button').trigger('click');

    expect(wrapper.emitted('advance')).toEqual([
      [{ id: 'PO-0001', nextStatus: 'In Progress' }],
      [{ id: 'PO-0002', nextStatus: 'Completed' }],
    ]);
  });

  it('shows only the latest activity in each compact table row', () => {
    const { wrapper } = mountTable();
    const inProgressRow = wrapper
      .findAll('tbody tr.order-row')
      .find((row) => row.text().includes('PO-0002'));
    const activities = inProgressRow?.findAll('.activity-list__item') ?? [];

    expect(activities).toHaveLength(1);
    expect(activities[0]?.text()).toContain('Started');
    expect(activities[0]?.text()).toContain('manager');
    expect(activities[0]?.attributes('title')).toBe('Created: manager · Started: manager');
  });

  it('marks an in-flight order button as disabled and busy', () => {
    const { wrapper } = mountTable({ pendingIds: ['PO-0001'] });
    const pendingRow = wrapper
      .findAll('tbody tr.order-row')
      .find((row) => row.text().includes('PO-0001'));
    const button = pendingRow?.find('button');

    expect(button?.attributes('disabled')).toBeDefined();
    expect(button?.attributes('aria-busy')).toBe('true');
    expect(button?.text()).toContain('Starting…');
    expect(button?.find('.spinner').exists()).toBe(true);
  });

  it('shows relative due-date hints and flags overdue orders with text, not only color', () => {
    const pinia = createPinia();
    setActivePinia(pinia);
    const store = useOrdersStore();
    store.$patch({
      orders: [
        {
          ...MOCK_ORDERS[0]!,
          dueDate: '2026-04-29',
        },
        ...MOCK_ORDERS.slice(1),
      ],
      today: TODAY,
      loadStatus: 'ready',
    });
    const wrapper = mount(OrdersTable, {
      props: { orders: store.sortedOrders, pendingIds: [], today: TODAY },
      global: { plugins: [pinia] },
    });

    const rows = wrapper.findAll('tbody tr.order-row');
    // PO-0001 (overdue) sorts first because 2026-04-29 is earliest.
    expect(rows[0]?.classes()).toContain('order-row--overdue');
    expect(rows[0]?.find('.due__hint').text()).toBe('2 days overdue');
    expect(rows[0]?.find('.due__icon').exists()).toBe(true);

    // Completed PO-0003 is not flagged overdue even though its due date has passed.
    const completedRow = wrapper
      .findAll('tbody tr.order-row')
      .find((row) => row.text().includes('PO-0003'));
    expect(completedRow?.classes()).not.toContain('order-row--overdue');
    expect(completedRow?.find('.due__hint').text()).toBe('Completed');
  });

  it('renders skeleton rows while loading', () => {
    const { wrapper } = mountTable();
    const loadingWrapper = mount(OrdersTable, {
      props: { orders: [], pendingIds: [], today: TODAY, loading: true },
    });
    expect(loadingWrapper.findAll('tbody tr')).toHaveLength(4);
    expect(loadingWrapper.findAll('.skeleton').length).toBeGreaterThan(0);
    expect(loadingWrapper.text()).toContain('Loading production orders…');
    expect(wrapper.findAll('tbody tr.order-row')).toHaveLength(3);
  });
});
