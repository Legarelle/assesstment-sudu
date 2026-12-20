import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../api/client';
import * as ordersApi from '../../api/orders';
import { useOrdersStore } from '../../stores/orders';
import type { Order, OrderUnit } from '../../types/order';
import CreateOrderForm from '../CreateOrderForm.vue';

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

async function mountForm() {
  const pinia = createPinia();
  setActivePinia(pinia);
  const store = useOrdersStore();
  store.$patch({ today: '2026-05-01' });
  wrapper = mount(CreateOrderForm, {
    props: { open: true },
    global: { plugins: [pinia] },
    attachTo: document.body,
  });
  await flushPromises();
  return { wrapper, store };
}

async function openDocumentImport(target: VueWrapper): Promise<void> {
  const toggle = target.find('.document-import__toggle');
  if (toggle.attributes('aria-expanded') === 'false') {
    await toggle.trigger('click');
    await flushPromises();
  }
}

async function selectFile(target: VueWrapper, file: File): Promise<void> {
  await openDocumentImport(target);
  const input = target.find<HTMLInputElement>('#order-document');
  Object.defineProperty(input.element, 'files', { value: [file], configurable: true });
  await input.trigger('change');
  await flushPromises();
}

function serverOrder(
  id: string,
  productName: string,
  quantity: number,
  unit: OrderUnit,
  dueDate: string,
): Order {
  return {
    id,
    productName,
    quantity,
    completedQuantity: 0,
    remainingQuantity: quantity,
    progressUpdates: [],
    unit,
    status: 'Pending',
    dueDate,
    createdAt: '2026-05-01T09:30:00.000Z',
    updatedAt: '2026-05-01T09:30:00.000Z',
    createdBy: 'manager',
    startedBy: null,
    completedBy: null,
    droppedBy: null,
    droppedAt: null,
    attachment: null,
  };
}

beforeEach(() => {
  vi.mocked(ordersApi.extractOrderDocument).mockReset();
  if (typeof HTMLDialogElement !== 'undefined' && !HTMLDialogElement.prototype.showModal) {
    HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
      this.setAttribute('open', '');
    };
  }
});

afterEach(() => {
  wrapper?.unmount();
  wrapper = null;
  document.body.innerHTML = '';
});

describe('CreateOrderForm document import', () => {
  it('keeps document import collapsed behind a secondary disclosure by default', async () => {
    const { wrapper } = await mountForm();
    const toggle = wrapper.find('.document-import__toggle');

    expect(toggle.attributes('aria-expanded')).toBe('false');
    expect(wrapper.find('#document-import-panel').isVisible()).toBe(false);

    await toggle.trigger('click');
    await flushPromises();

    expect(toggle.attributes('aria-expanded')).toBe('true');
    expect(wrapper.find('#document-import-panel').isVisible()).toBe(true);
    expect(wrapper.find('.document-import__button').text()).toContain('Choose file');
  });

  it('fills the form from an extracted PDF without creating the order', async () => {
    const file = new File(['%PDF-1.4'], 'production-order.pdf', { type: 'application/pdf' });
    vi.mocked(ordersApi.extractOrderDocument).mockResolvedValueOnce([
      {
        productName: 'Hydraulic Valve Assembly',
        quantity: 120,
        unit: 'boxes',
        dueDate: '2026-05-20',
      },
    ]);
    const { wrapper, store } = await mountForm();
    const createSpy = vi.spyOn(store, 'createOrder');

    await selectFile(wrapper, file);

    expect(ordersApi.extractOrderDocument).toHaveBeenCalledWith(file, expect.any(AbortSignal));
    expect(wrapper.find<HTMLInputElement>('#order-product-name').element.value).toBe(
      'Hydraulic Valve Assembly',
    );
    expect(wrapper.find<HTMLInputElement>('#order-quantity').element.value).toBe('120');
    expect(wrapper.find<HTMLSelectElement>('#order-unit').element.value).toBe('boxes');
    expect(wrapper.find<HTMLInputElement>('#order-due-date').element.value).toBe('2026-05-20');
    expect(wrapper.find('.document-import__status--success').text()).toContain(
      'Filled the form from production-order.pdf',
    );
    expect(createSpy).not.toHaveBeenCalled();
  });

  it('fills only the fields that were found and tells the user what remains', async () => {
    vi.mocked(ordersApi.extractOrderDocument).mockResolvedValueOnce([
      {
        productName: 'Safety Guard Panel',
        quantity: null,
        unit: null,
        dueDate: null,
      },
    ]);
    const { wrapper, store } = await mountForm();
    const createSpy = vi.spyOn(store, 'createOrder');

    await selectFile(
      wrapper,
      new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], 'scan.png', { type: 'image/png' }),
    );

    expect(wrapper.find<HTMLInputElement>('#order-product-name').element.value).toBe(
      'Safety Guard Panel',
    );
    expect(wrapper.find<HTMLInputElement>('#order-quantity').element.value).toBe('');
    expect(wrapper.find<HTMLSelectElement>('#order-unit').element.value).toBe('pcs');
    expect(wrapper.find<HTMLInputElement>('#order-due-date').element.value).toBe('');
    expect(wrapper.find('.document-import__status--success').text()).toContain(
      'Filled 1 of 4 fields from scan.png',
    );
    expect(createSpy).not.toHaveBeenCalled();
  });

  it('lists multiple extracted orders and lets the manager switch between them without losing edits', async () => {
    vi.mocked(ordersApi.extractOrderDocument).mockResolvedValueOnce([
      {
        productName: 'Mounting Bracket Assembly',
        quantity: 500,
        unit: 'pcs',
        dueDate: '2026-12-24',
      },
      {
        productName: 'Hydraulic Valve Assembly',
        quantity: 80,
        unit: 'boxes',
        dueDate: '2026-12-28',
      },
    ]);
    const { wrapper } = await mountForm();

    await selectFile(
      wrapper,
      new File(['%PDF-1.4'], 'multi-order.pdf', { type: 'application/pdf' }),
    );

    expect(wrapper.find('.extracted-orders__title').text()).toBe('2 orders found in this document');
    const items = wrapper.findAll('.extracted-orders__item');
    expect(items).toHaveLength(2);
    expect(items[0]?.attributes('aria-pressed')).toBe('true');
    expect(items[1]?.text()).toContain('Hydraulic Valve Assembly');
    expect(items[1]?.text()).toContain('80 boxes');
    expect(items[1]?.text()).toContain('2026-12-28');
    expect(wrapper.find('.document-import__status--success').text()).toContain(
      'Order 1 of 2 loaded from multi-order.pdf',
    );

    await wrapper.find('#order-product-name').setValue('Mounting Bracket Assembly (edited)');
    await items[1]?.trigger('click');
    await flushPromises();

    expect(wrapper.find<HTMLInputElement>('#order-product-name').element.value).toBe(
      'Hydraulic Valve Assembly',
    );
    expect(wrapper.find<HTMLInputElement>('#order-quantity').element.value).toBe('80');
    expect(wrapper.find<HTMLSelectElement>('#order-unit').element.value).toBe('boxes');
    expect(wrapper.find<HTMLInputElement>('#order-due-date').element.value).toBe('2026-12-28');
    expect(wrapper.findAll('.extracted-orders__item')[1]?.attributes('aria-pressed')).toBe('true');
    expect(wrapper.find('.document-import__status--success').text()).toContain(
      'Order 2 of 2 loaded from multi-order.pdf',
    );

    await wrapper.findAll('.extracted-orders__item')[0]?.trigger('click');
    await flushPromises();
    expect(wrapper.find<HTMLInputElement>('#order-product-name').element.value).toBe(
      'Mounting Bracket Assembly (edited)',
    );
  });

  it('loads the next extracted order after each create and closes after the last one', async () => {
    vi.mocked(ordersApi.extractOrderDocument).mockResolvedValueOnce([
      {
        productName: 'Mounting Bracket Assembly',
        quantity: 500,
        unit: 'pcs',
        dueDate: '2026-12-24',
      },
      {
        productName: 'Hydraulic Valve Assembly',
        quantity: 80,
        unit: 'boxes',
        dueDate: '2026-12-28',
      },
    ]);
    const { wrapper, store } = await mountForm();
    const createSpy = vi
      .spyOn(store, 'createOrder')
      .mockResolvedValueOnce({
        ok: true,
        order: serverOrder('PO-0001', 'Mounting Bracket Assembly', 500, 'pcs', '2026-12-24'),
      })
      .mockResolvedValueOnce({
        ok: true,
        order: serverOrder('PO-0002', 'Hydraulic Valve Assembly', 80, 'boxes', '2026-12-28'),
      });

    const sourceFile = new File(['%PDF-1.4'], 'multi-order.pdf', { type: 'application/pdf' });
    await selectFile(wrapper, sourceFile);

    expect(wrapper.find('.reference-doc__file-name').text()).toBe('multi-order.pdf');
    expect(wrapper.find('.reference-doc__file-meta').text()).toContain('Linked from AI import');

    await wrapper.find('.create-form').trigger('submit');
    await flushPromises();

    expect(createSpy).toHaveBeenCalledTimes(1);
    expect(createSpy).toHaveBeenNthCalledWith(
      1,
      {
        productName: 'Mounting Bracket Assembly',
        quantity: 500,
        unit: 'pcs',
        dueDate: '2026-12-24',
      },
      sourceFile,
    );
    expect(wrapper.emitted('created')).toEqual([['PO-0001']]);
    expect(wrapper.emitted('update:open')).toBeUndefined();
    expect(wrapper.find<HTMLInputElement>('#order-product-name').element.value).toBe(
      'Hydraulic Valve Assembly',
    );
    expect(wrapper.find<HTMLInputElement>('#order-quantity').element.value).toBe('80');
    expect(wrapper.find<HTMLSelectElement>('#order-unit').element.value).toBe('boxes');
    expect(wrapper.find('.document-import__status--success').text()).toContain(
      'Order PO-0001 created. 1 order remains',
    );
    expect(wrapper.find('.extracted-orders').exists()).toBe(false);
    expect(wrapper.find('.reference-doc__file-name').text()).toBe('multi-order.pdf');
    expect(wrapper.find('.reference-doc__file-meta').text()).toContain('Linked from AI import');

    await wrapper.find('.create-form').trigger('submit');
    await flushPromises();

    expect(createSpy).toHaveBeenCalledTimes(2);
    expect(createSpy).toHaveBeenNthCalledWith(
      2,
      {
        productName: 'Hydraulic Valve Assembly',
        quantity: 80,
        unit: 'boxes',
        dueDate: '2026-12-28',
      },
      sourceFile,
    );
    expect(wrapper.emitted('created')).toEqual([['PO-0001'], ['PO-0002']]);
    expect(wrapper.emitted('update:open')).toEqual([[false]]);
  });

  it('skips the active extracted order and loads the next remaining order', async () => {
    vi.mocked(ordersApi.extractOrderDocument).mockResolvedValueOnce([
      {
        productName: 'Mounting Bracket Assembly',
        quantity: 500,
        unit: 'pcs',
        dueDate: '2026-12-24',
      },
      {
        productName: 'Hydraulic Valve Assembly',
        quantity: 80,
        unit: 'boxes',
        dueDate: '2026-12-28',
      },
    ]);
    const { wrapper } = await mountForm();

    await selectFile(
      wrapper,
      new File(['%PDF-1.4'], 'multi-order.pdf', { type: 'application/pdf' }),
    );
    await wrapper.findAll('.extracted-orders__skip')[0]?.trigger('click');
    await flushPromises();

    expect(wrapper.find<HTMLInputElement>('#order-product-name').element.value).toBe(
      'Hydraulic Valve Assembly',
    );
    expect(wrapper.find<HTMLInputElement>('#order-quantity').element.value).toBe('80');
    expect(wrapper.find('.extracted-orders').exists()).toBe(false);
    expect(wrapper.find('.document-import__status--success').text()).toContain(
      'Extracted order skipped. 1 order remains.',
    );
  });

  it('removes a non-active order without losing edits and can clear the extracted list', async () => {
    vi.mocked(ordersApi.extractOrderDocument).mockResolvedValueOnce([
      {
        productName: 'Mounting Bracket Assembly',
        quantity: 500,
        unit: 'pcs',
        dueDate: '2026-12-24',
      },
      {
        productName: 'Hydraulic Valve Assembly',
        quantity: 80,
        unit: 'boxes',
        dueDate: '2026-12-28',
      },
      {
        productName: 'Safety Guard Panel',
        quantity: 12,
        unit: 'sets',
        dueDate: '2026-12-30',
      },
    ]);
    const { wrapper } = await mountForm();

    await selectFile(
      wrapper,
      new File(['%PDF-1.4'], 'three-orders.pdf', { type: 'application/pdf' }),
    );
    await wrapper.find('#order-product-name').setValue('Mounting Bracket Assembly (edited)');
    await wrapper.findAll('.extracted-orders__skip')[1]?.trigger('click');
    await flushPromises();

    expect(wrapper.find<HTMLInputElement>('#order-product-name').element.value).toBe(
      'Mounting Bracket Assembly (edited)',
    );
    expect(wrapper.findAll('.extracted-orders__skip')).toHaveLength(2);

    await wrapper.find('.extracted-orders__clear').trigger('click');
    await flushPromises();

    expect(wrapper.find('.extracted-orders').exists()).toBe(false);
    expect(wrapper.find<HTMLInputElement>('#order-product-name').element.value).toBe(
      'Mounting Bracket Assembly (edited)',
    );
    expect(wrapper.find('.document-import__status--success').text()).toContain(
      'Extracted order list removed',
    );
  });

  it('asks before discarding a dirty draft and keeps editing when cancelled', async () => {
    const { wrapper } = await mountForm();
    await wrapper.find('#order-product-name').setValue('Hydraulic Valve Assembly');

    const cancelButton = wrapper
      .findAll('.create-form__footer button')
      .find((button) => button.text() === 'Cancel');
    await cancelButton?.trigger('click');
    await flushPromises();

    expect(wrapper.emitted('update:open')).toBeUndefined();
    expect(wrapper.find('.discard-confirm').exists()).toBe(true);

    await wrapper.find('.discard-confirm__keep').trigger('click');
    await flushPromises();
    expect(wrapper.find('.discard-confirm').exists()).toBe(false);
    expect(wrapper.find<HTMLInputElement>('#order-product-name').element.value).toBe(
      'Hydraulic Valve Assembly',
    );

    await cancelButton?.trigger('click');
    await flushPromises();
    await wrapper.find('.discard-confirm__discard').trigger('click');
    await flushPromises();
    expect(wrapper.emitted('update:open')).toEqual([[false]]);
  });

  it('closes an empty draft immediately without a discard prompt', async () => {
    const { wrapper } = await mountForm();

    const cancelButton = wrapper
      .findAll('.create-form__footer button')
      .find((button) => button.text() === 'Cancel');
    await cancelButton?.trigger('click');
    await flushPromises();

    expect(wrapper.find('.discard-confirm').exists()).toBe(false);
    expect(wrapper.emitted('update:open')).toEqual([[false]]);
  });

  it('shows the backend error when AI document extraction is not configured', async () => {
    vi.mocked(ordersApi.extractOrderDocument).mockRejectedValueOnce(
      new ApiError(
        503,
        'EXTRACTION_UNAVAILABLE',
        'AI document extraction is not configured. Add GEMINI_API_KEY to the API environment and restart the server.',
      ),
    );
    const { wrapper } = await mountForm();

    await selectFile(wrapper, new File(['%PDF-1.4'], 'invoice.pdf', { type: 'application/pdf' }));

    expect(wrapper.find('.document-import__status--error').text()).toContain('GEMINI_API_KEY');
    expect(wrapper.find<HTMLInputElement>('#order-product-name').element.value).toBe('');
  });

  it('rejects unsupported file types without calling the API', async () => {
    const { wrapper } = await mountForm();

    await selectFile(wrapper, new File(['hello'], 'notes.txt', { type: 'text/plain' }));

    expect(ordersApi.extractOrderDocument).not.toHaveBeenCalled();
    expect(wrapper.find('.document-import__status--error').text()).toBe(
      'Upload a PDF, PNG, JPG, or WebP file.',
    );
  });

  it('attaches a manually selected reference document when creating an order', async () => {
    const { wrapper, store } = await mountForm();
    const createSpy = vi.spyOn(store, 'createOrder').mockResolvedValueOnce({
      ok: true,
      order: serverOrder('PO-0001', 'Hydraulic Valve Assembly', 12, 'pcs', '2030-01-15'),
    });
    const file = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], 'reference.png', {
      type: 'image/png',
    });

    const attachmentInput = wrapper.find<HTMLInputElement>('#order-attachment');
    Object.defineProperty(attachmentInput.element, 'files', {
      value: [file],
      configurable: true,
    });
    await attachmentInput.trigger('change');
    await flushPromises();

    expect(wrapper.find('.reference-doc__file-name').text()).toBe('reference.png');
    expect(wrapper.find('.reference-doc__file-meta').text()).toContain('Image');

    await wrapper.find('#order-product-name').setValue('Hydraulic Valve Assembly');
    await wrapper.find('#order-quantity').setValue('12');
    await wrapper.find('#order-due-date').setValue('2030-01-15');
    await wrapper.find('.create-form').trigger('submit');
    await flushPromises();

    expect(createSpy).toHaveBeenCalledWith(
      {
        productName: 'Hydraulic Valve Assembly',
        quantity: 12,
        unit: 'pcs',
        dueDate: '2030-01-15',
      },
      file,
    );
  });

  it('rejects unsupported reference documents without attaching them', async () => {
    const { wrapper } = await mountForm();
    const attachmentInput = wrapper.find<HTMLInputElement>('#order-attachment');
    Object.defineProperty(attachmentInput.element, 'files', {
      value: [new File(['hello'], 'notes.txt', { type: 'text/plain' })],
      configurable: true,
    });

    await attachmentInput.trigger('change');
    await flushPromises();

    expect(wrapper.find('.reference-doc .field__error').text()).toBe(
      'Upload a PDF, PNG, JPG, or WebP file.',
    );
    expect(wrapper.find('.reference-doc__file').exists()).toBe(false);
  });
});
