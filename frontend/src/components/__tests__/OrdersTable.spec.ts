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
    completedQuantity: 0,
    remainingQuantity: 120,
    progressUpdates: [],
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
    attachment: null,
  },
  {
    id: 'PO-0002',
    productName: 'Widget B',
    quantity: 40,
    completedQuantity: 8,
    remainingQuantity: 32,
    progressUpdates: [],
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
    attachment: null,
  },
  {
    id: 'PO-0003',
    productName: 'Widget C',
    quantity: 15,
    completedQuantity: 15,
    remainingQuantity: 0,
    progressUpdates: [],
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
    attachment: null,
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

  it('makes every data header sortable, reflects the active sort, and emits sort clicks', async () => {
    const pinia = createPinia();
    setActivePinia(pinia);
    const wrapper = mount(OrdersTable, {
      props: {
        orders: MOCK_ORDERS,
        pendingIds: [],
        today: TODAY,
        sortField: 'dueDate',
        sortDirection: 'asc',
      },
      global: { plugins: [pinia] },
    });
    const headers = wrapper.findAll('thead th');
    const sortButtons = wrapper.findAll('thead .sort-button');

    expect(headers.map((th) => th.text())).toEqual([
      'Order ID',
      'Product',
      'Quantity',
      'Status',
      'Activity',
      'Due date',
      'Priority',
      'Action',
    ]);
    expect(headers.map((th) => th.attributes('aria-sort'))).toEqual([
      'none',
      'none',
      'none',
      'none',
      'none',
      'ascending',
      'none',
      undefined,
    ]);
    expect(sortButtons.map((button) => button.text())).toEqual([
      'Order ID',
      'Product',
      'Quantity',
      'Status',
      'Activity',
      'Due date',
      'Priority',
    ]);
    expect(sortButtons[5]?.attributes('aria-label')).toBe(
      'Sort by Due date: currently ascending. Activate to sort descending.',
    );
    expect(sortButtons[5]?.find('.sort-icon').classes()).toContain('sort-icon--asc');
    expect(wrapper.find('.cell-priority-head .priority-info-trigger').exists()).toBe(true);

    await sortButtons[2]?.trigger('click');
    await sortButtons[5]?.trigger('click');
    expect(wrapper.emitted('sort')).toEqual([['quantity'], ['dueDate']]);
  });

  it('reflects a descending priority sort on the Priority header', () => {
    const pinia = createPinia();
    setActivePinia(pinia);
    const wrapper = mount(OrdersTable, {
      props: {
        orders: MOCK_ORDERS,
        pendingIds: [],
        today: TODAY,
        sortField: 'priority',
        sortDirection: 'desc',
      },
      global: { plugins: [pinia] },
    });
    const headers = wrapper.findAll('thead th');
    const priorityHeader = headers[6];

    expect(priorityHeader?.attributes('aria-sort')).toBe('descending');
    expect(priorityHeader?.find('.sort-button').attributes('aria-label')).toBe(
      'Sort by Priority: currently descending. Activate to sort ascending.',
    );
    expect(priorityHeader?.find('.sort-icon').classes()).toContain('sort-icon--desc');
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
    expect(inProgressRow?.find('.cell-qty').text()).toContain('40 boxes');
    expect(inProgressRow?.find('.cell-qty__progress').text()).toBe('8 done · 32 left');
    expect(completedRow?.find('.cell-qty').text()).toBe('15 kg');
  });

  it('offers progress logging while work remains and start only for pending orders', () => {
    const { wrapper } = mountTable();
    const rows = wrapper.findAll('tbody tr.order-row');
    const pendingRow = rows.find((row) => row.text().includes('PO-0001'));
    const inProgressRow = rows.find((row) => row.text().includes('PO-0002'));
    const completedRow = rows.find((row) => row.text().includes('PO-0003'));

    const startButton = pendingRow?.find('.row-actions button');
    expect(startButton?.exists()).toBe(true);
    expect(startButton?.text()).toContain('Start');
    expect(startButton?.attributes('aria-label')).toBe('Start order PO-0001 (move to In Progress)');

    const progressButton = inProgressRow?.find('.row-actions__primary');
    expect(progressButton?.exists()).toBe(true);
    expect(progressButton?.text()).toContain('Log progress');
    expect(progressButton?.attributes('aria-label')).toBe(
      'Log progress for order PO-0002; 32 boxes left',
    );
    expect(inProgressRow?.text()).not.toContain('Complete');

    expect(completedRow?.findAll('.row-actions button')).toHaveLength(1);
    expect(completedRow?.find('.row-actions button').text()).toContain('Drop to history');
    expect(completedRow?.find('.row-actions button').attributes('aria-label')).toBe(
      'Drop order PO-0003 to history',
    );
  });

  it('emits the requested transition when the action button is clicked', async () => {
    const { wrapper } = mountTable();
    const rows = wrapper.findAll('tbody tr.order-row');
    const pendingRow = rows.find((row) => row.text().includes('PO-0001'));
    const inProgressRow = rows.find((row) => row.text().includes('PO-0002'));

    await pendingRow?.find('.row-actions button').trigger('click');
    await inProgressRow?.find('.row-actions button').trigger('click');

    expect(wrapper.emitted('advance')).toEqual([[{ id: 'PO-0001', nextStatus: 'In Progress' }]]);
    expect(wrapper.emitted('progress')).toEqual([[MOCK_ORDERS[1]]]);
  });

  it('offers completion only after all quantity is recorded', async () => {
    const order = { ...MOCK_ORDERS[1]!, completedQuantity: 40, remainingQuantity: 0 };
    const pinia = createPinia();
    setActivePinia(pinia);
    const wrapper = mount(OrdersTable, {
      props: { orders: [order], pendingIds: [], today: TODAY },
      global: { plugins: [pinia] },
    });
    const buttons = wrapper.findAll('.row-actions button');
    const completeButton = buttons.find((button) => button.text().includes('Complete'));

    expect(completeButton?.attributes('aria-label')).toBe(
      'Complete order PO-0002 (move to Completed)',
    );
    await completeButton?.trigger('click');
    expect(wrapper.emitted('advance')).toEqual([[{ id: 'PO-0002', nextStatus: 'Completed' }]]);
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
    const button = pendingRow?.find('.row-actions button');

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

  it('shows a document icon beside each order and opens the attached document', async () => {
    const pinia = createPinia();
    setActivePinia(pinia);
    const attachedOrder: Order = {
      ...MOCK_ORDERS[0]!,
      attachment: {
        fileName: 'bracket-drawing.pdf',
        mimeType: 'application/pdf',
        sizeBytes: 2048,
        updatedAt: '2026-05-01T08:00:00.000Z',
      },
    };
    const plainOrder = MOCK_ORDERS[1]!;
    const wrapper = mount(OrdersTable, {
      props: { orders: [attachedOrder, plainOrder], pendingIds: [], today: TODAY },
      global: { plugins: [pinia] },
    });
    const attachedRow = wrapper
      .findAll('tbody tr.order-row')
      .find((row) => row.text().includes('PO-0001'));
    const plainRow = wrapper
      .findAll('tbody tr.order-row')
      .find((row) => row.text().includes('PO-0002'));

    const attachedButton = attachedRow?.find('.doc-button');
    expect(attachedButton?.classes()).toContain('doc-button--attached');
    expect(attachedButton?.attributes('aria-label')).toBe(
      'View document for order PO-0001: bracket-drawing.pdf',
    );
    expect(attachedButton?.attributes('title')).toBe('View bracket-drawing.pdf');

    const plainButton = plainRow?.find('.doc-button');
    expect(plainButton?.classes()).not.toContain('doc-button--attached');
    expect(plainButton?.attributes('aria-label')).toBe('Add document to order PO-0002');
    expect(plainButton?.attributes('title')).toBe('Add document');

    await attachedButton?.trigger('click');
    await plainButton?.trigger('click');
    expect(wrapper.emitted('openDocument')).toEqual([[attachedOrder], [plainOrder]]);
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
