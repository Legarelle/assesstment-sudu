import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as ordersApi from '../../api/orders';
import { useOrdersStore } from '../../stores/orders';
import type { Order, OrderAttachment } from '../../types/order';
import OrderDocumentDialog from '../OrderDocumentDialog.vue';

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

let wrapper: VueWrapper | null = null;
let originalCreateObjectURL: PropertyDescriptor | undefined;
let originalRevokeObjectURL: PropertyDescriptor | undefined;

function makeOrder(overrides: Partial<Order> = {}): Order {
  return {
    id: 'PO-0001',
    productName: 'Hydraulic Valve Assembly',
    quantity: 40,
    completedQuantity: 0,
    remainingQuantity: 40,
    progressUpdates: [],
    unit: 'boxes',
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
    ...overrides,
  };
}

function pdfAttachment(overrides: Partial<OrderAttachment> = {}): OrderAttachment {
  return {
    fileName: 'Factory Production Order.pdf',
    mimeType: 'application/pdf',
    sizeBytes: 129615,
    updatedAt: '2026-05-01T09:30:00.000Z',
    ...overrides,
  };
}

function stubObjectUrls(): void {
  originalCreateObjectURL = Object.getOwnPropertyDescriptor(URL, 'createObjectURL');
  originalRevokeObjectURL = Object.getOwnPropertyDescriptor(URL, 'revokeObjectURL');
  Object.defineProperty(URL, 'createObjectURL', {
    value: vi.fn(() => 'blob:document-preview'),
    configurable: true,
  });
  Object.defineProperty(URL, 'revokeObjectURL', {
    value: vi.fn(),
    configurable: true,
  });
}

function restoreObjectUrls(): void {
  if (originalCreateObjectURL) {
    Object.defineProperty(URL, 'createObjectURL', originalCreateObjectURL);
  } else {
    Reflect.deleteProperty(URL, 'createObjectURL');
  }
  if (originalRevokeObjectURL) {
    Object.defineProperty(URL, 'revokeObjectURL', originalRevokeObjectURL);
  } else {
    Reflect.deleteProperty(URL, 'revokeObjectURL');
  }
  originalCreateObjectURL = undefined;
  originalRevokeObjectURL = undefined;
}

async function mountDialog(order: Order | null) {
  const pinia = createPinia();
  setActivePinia(pinia);
  const store = useOrdersStore();
  if (order) store.$patch({ orders: [order], loadStatus: 'ready' });
  wrapper = mount(OrderDocumentDialog, {
    props: { order },
    global: { plugins: [pinia] },
    attachTo: document.body,
  });
  await flushPromises();
  return { wrapper, store };
}

async function chooseFile(target: VueWrapper, file: File): Promise<void> {
  const input = target.find<HTMLInputElement>('.document-panel input[type="file"]');
  Object.defineProperty(input.element, 'files', { value: [file], configurable: true });
  await input.trigger('change');
  await flushPromises();
}

beforeEach(() => {
  vi.mocked(ordersApi.fetchOrderDocument).mockReset();
  vi.mocked(ordersApi.attachOrderDocument).mockReset();
  vi.mocked(ordersApi.removeOrderDocument).mockReset();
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
  restoreObjectUrls();
});

describe('OrderDocumentDialog', () => {
  it('previews an attached PDF in a popup iframe', async () => {
    stubObjectUrls();
    const order = makeOrder({ attachment: pdfAttachment() });
    vi.mocked(ordersApi.fetchOrderDocument).mockResolvedValueOnce(
      new Blob(['%PDF-1.4'], { type: 'application/pdf' }),
    );

    const { wrapper } = await mountDialog(order);

    expect(ordersApi.fetchOrderDocument).toHaveBeenCalledWith('PO-0001', expect.any(AbortSignal));
    expect(wrapper.find('.document-panel__eyebrow').text()).toContain('Order PO-0001');
    expect(wrapper.find('.document-panel__title').text()).toBe('Reference document');
    expect(wrapper.find('.document-panel__file-name').text()).toBe('Factory Production Order.pdf');
    expect(wrapper.find('.document-panel__file-details').text()).toContain('PDF');
    expect(wrapper.find('.document-panel__frame').exists()).toBe(true);
    expect(wrapper.find('.document-panel__frame').attributes('src')).toBe('blob:document-preview');
    expect(wrapper.find('.document-panel__frame').attributes('title')).toBe(
      'PDF preview of Factory Production Order.pdf',
    );
    expect(wrapper.find('.document-panel__image').exists()).toBe(false);
  });

  it('previews an attached image in the popup', async () => {
    stubObjectUrls();
    const order = makeOrder({
      attachment: pdfAttachment({
        fileName: 'bracket-photo.png',
        mimeType: 'image/png',
        sizeBytes: 2048,
      }),
    });
    vi.mocked(ordersApi.fetchOrderDocument).mockResolvedValueOnce(
      new Blob(['png'], { type: 'image/png' }),
    );

    const { wrapper } = await mountDialog(order);

    expect(wrapper.find('.document-panel__image').exists()).toBe(true);
    expect(wrapper.find('.document-panel__image').attributes('src')).toBe('blob:document-preview');
    expect(wrapper.find('.document-panel__image').attributes('alt')).toBe(
      'Preview of bracket-photo.png',
    );
    expect(wrapper.find('.document-panel__frame').exists()).toBe(false);
  });

  it('shows an upload prompt and attaches a document to an order without one', async () => {
    stubObjectUrls();
    const order = makeOrder();
    const attached = makeOrder({
      attachment: pdfAttachment({ fileName: 'scan.png', mimeType: 'image/png', sizeBytes: 6 }),
    });
    vi.mocked(ordersApi.attachOrderDocument).mockResolvedValueOnce(attached);

    const { wrapper } = await mountDialog(order);

    expect(ordersApi.fetchOrderDocument).not.toHaveBeenCalled();
    expect(wrapper.find('.document-panel__title').text()).toBe('Attach a document');
    expect(wrapper.find('.document-panel__empty-title').text()).toBe(
      'No document attached to PO-0001',
    );

    const file = new File([new Uint8Array([1, 2, 3, 4, 5, 6])], 'scan.png', { type: 'image/png' });
    await chooseFile(wrapper, file);

    expect(ordersApi.attachOrderDocument).toHaveBeenCalledWith('PO-0001', file);
    expect(wrapper.emitted('updated')).toEqual([[attached]]);
  });

  it('replaces an attached document and removes it after confirmation', async () => {
    stubObjectUrls();
    const order = makeOrder({ attachment: pdfAttachment() });
    const replaced = makeOrder({
      attachment: pdfAttachment({
        fileName: 'updated.png',
        mimeType: 'image/png',
        sizeBytes: 3,
      }),
    });
    const removed = makeOrder({ attachment: null });
    vi.mocked(ordersApi.fetchOrderDocument).mockResolvedValue(
      new Blob(['%PDF-1.4'], { type: 'application/pdf' }),
    );
    vi.mocked(ordersApi.attachOrderDocument).mockResolvedValueOnce(replaced);
    vi.mocked(ordersApi.removeOrderDocument).mockResolvedValueOnce(removed);

    const { wrapper } = await mountDialog(order);

    const file = new File(['png'], 'updated.png', { type: 'image/png' });
    await chooseFile(wrapper, file);

    expect(ordersApi.attachOrderDocument).toHaveBeenCalledWith('PO-0001', file);
    expect(wrapper.emitted('updated')).toEqual([[replaced]]);

    const removeButton = wrapper
      .findAll('.document-panel__footer button')
      .find((button) => button.text() === 'Remove');
    await removeButton?.trigger('click');
    await flushPromises();

    expect(wrapper.find('.document-panel__confirm').exists()).toBe(true);
    expect(ordersApi.removeOrderDocument).not.toHaveBeenCalled();

    const confirmButton = wrapper
      .findAll('.document-panel__confirm button')
      .find((button) => button.text() === 'Remove document');
    await confirmButton?.trigger('click');
    await flushPromises();

    expect(ordersApi.removeOrderDocument).toHaveBeenCalledWith('PO-0001');
    expect(wrapper.emitted('updated')).toEqual([[replaced], [removed]]);
  });

  it('closes when Escape is pressed', async () => {
    stubObjectUrls();
    const order = makeOrder({ attachment: pdfAttachment() });
    vi.mocked(ordersApi.fetchOrderDocument).mockResolvedValueOnce(
      new Blob(['%PDF-1.4'], { type: 'application/pdf' }),
    );

    const { wrapper } = await mountDialog(order);
    await wrapper.find('dialog').trigger('keydown', { key: 'Escape' });

    expect(wrapper.emitted('update:open')).toEqual([[false]]);
  });

  it('rejects unsupported replacement files without calling the API', async () => {
    stubObjectUrls();
    const order = makeOrder({ attachment: pdfAttachment() });
    vi.mocked(ordersApi.fetchOrderDocument).mockResolvedValue(
      new Blob(['%PDF-1.4'], { type: 'application/pdf' }),
    );

    const { wrapper } = await mountDialog(order);
    await chooseFile(wrapper, new File(['hello'], 'notes.txt', { type: 'text/plain' }));

    expect(ordersApi.attachOrderDocument).not.toHaveBeenCalled();
    expect(wrapper.find('.document-panel__error').text()).toBe(
      'Upload a PDF, PNG, JPG, or WebP file.',
    );
  });

  it('keeps dropped orders read-only while still previewing their document', async () => {
    stubObjectUrls();
    const order = makeOrder({
      attachment: pdfAttachment(),
      droppedBy: 'manager',
      droppedAt: '2026-05-02T08:00:00.000Z',
    });
    vi.mocked(ordersApi.fetchOrderDocument).mockResolvedValueOnce(
      new Blob(['%PDF-1.4'], { type: 'application/pdf' }),
    );

    const { wrapper } = await mountDialog(order);

    expect(wrapper.find('.document-panel__frame').exists()).toBe(true);
    expect(wrapper.find('.document-panel__file-details').text()).toContain('read-only');
    const footerButtons = wrapper.findAll('.document-panel__footer button').map((b) => b.text());
    expect(footerButtons).toContain('Close');
    expect(footerButtons).not.toContain('Remove');
    expect(footerButtons).not.toContain('Replace file');
  });
});
