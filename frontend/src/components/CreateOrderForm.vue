<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, reactive, ref, watch } from 'vue';
import { storeToRefs } from 'pinia';
import { ApiError } from '../api/client';
import { extractOrderDocument } from '../api/orders';
import { useOrdersStore } from '../stores/orders';
import { ORDER_UNITS, type ExtractedOrderFields, type OrderUnit } from '../types/order';
import { isValidCalendarDate, toCalendarDate } from '../utils/calendarDate';
import {
  DOCUMENT_ACCEPT,
  formatFileSize,
  normalizeDocumentFile,
  validateDocumentFile,
} from '../utils/documents';
import { ORDER_UNIT_OPTIONS } from '../utils/orderUnits';

const props = defineProps<{ open: boolean }>();

const emit = defineEmits<{
  'update:open': [value: boolean];
  created: [orderId: string];
}>();

const store = useOrdersStore();
const { isCreating } = storeToRefs(store);

const dialogRef = ref<HTMLDialogElement | null>(null);
const productInput = ref<HTMLInputElement | null>(null);
const quantityInput = ref<HTMLInputElement | null>(null);
const unitInput = ref<HTMLSelectElement | null>(null);
const dueDateInput = ref<HTMLInputElement | null>(null);
const keepEditingButton = ref<HTMLButtonElement | null>(null);

type FieldName = 'productName' | 'quantity' | 'unit' | 'dueDate';
const fieldOrder: FieldName[] = ['productName', 'quantity', 'unit', 'dueDate'];

const form = reactive<{
  productName: string;
  quantity: string;
  unit: OrderUnit;
  dueDate: string;
}>({
  productName: '',
  quantity: '',
  unit: 'pcs',
  dueDate: '',
});

const errors = reactive<Record<FieldName, string>>({
  productName: '',
  quantity: '',
  unit: '',
  dueDate: '',
});

const formError = ref('');
const fileInput = ref<HTMLInputElement | null>(null);
const attachmentInput = ref<HTMLInputElement | null>(null);
const attachmentFile = ref<File | null>(null);
const attachmentError = ref('');
const extractionSourceFile = ref<File | null>(null);
const isExtracting = ref(false);
const extractionError = ref('');
const extractionNotice = ref('');
const extractionFileName = ref('');
const extractedOrders = ref<ExtractedOrderFields[]>([]);
const activeOrderIndex = ref(-1);
const confirmDiscard = ref(false);
const importOpen = ref(false);
let extractionAbort: AbortController | null = null;

const minDueDate = computed(() => store.today || toCalendarDate(new Date()));
const isDirty = computed(
  () =>
    form.productName.trim() !== '' ||
    String(form.quantity).trim() !== '' ||
    form.unit !== 'pcs' ||
    form.dueDate.trim() !== '' ||
    attachmentFile.value !== null ||
    extractedOrders.value.length > 0,
);

function cancelExtraction(): void {
  extractionAbort?.abort();
  extractionAbort = null;
  isExtracting.value = false;
}

function clearOrderFields(): void {
  form.productName = '';
  form.quantity = '';
  form.unit = 'pcs';
  form.dueDate = '';
  errors.productName = '';
  errors.quantity = '';
  errors.unit = '';
  errors.dueDate = '';
  formError.value = '';
}

function resetForm(): void {
  cancelExtraction();
  clearOrderFields();
  attachmentFile.value = null;
  attachmentError.value = '';
  extractionSourceFile.value = null;
  extractionError.value = '';
  extractionNotice.value = '';
  extractionFileName.value = '';
  extractedOrders.value = [];
  activeOrderIndex.value = -1;
  confirmDiscard.value = false;
  importOpen.value = false;
}

function focusField(field: FieldName): void {
  if (field === 'productName') productInput.value?.focus();
  else if (field === 'quantity') quantityInput.value?.focus();
  else if (field === 'unit') unitInput.value?.focus();
  else dueDateInput.value?.focus();
}

async function focusFirstInvalid(): Promise<void> {
  await nextTick();
  const first = fieldOrder.find((field) => errors[field] !== '');
  if (first) focusField(first);
}

function validateClient(): boolean {
  errors.productName = '';
  errors.quantity = '';
  errors.unit = '';
  errors.dueDate = '';

  const name = form.productName.trim();
  if (!name) errors.productName = 'Product name is required.';
  else if (name.length > 120) errors.productName = 'Product name must be 120 characters or fewer.';

  const rawQuantity = String(form.quantity).trim();
  if (!rawQuantity) {
    errors.quantity = 'Quantity is required.';
  } else if (!/^\d+$/.test(rawQuantity)) {
    errors.quantity = 'Quantity must be a positive whole number.';
  } else {
    const quantity = Number(rawQuantity);
    if (quantity < 1) errors.quantity = 'Quantity must be at least 1.';
    else if (quantity > 1_000_000) errors.quantity = 'Quantity must be 1,000,000 or less.';
  }

  if (!ORDER_UNITS.includes(form.unit)) errors.unit = 'Select a supported unit.';

  if (!form.dueDate) errors.dueDate = 'Due date is required.';
  else if (!isValidCalendarDate(form.dueDate)) errors.dueDate = 'Enter a valid calendar date.';
  else if (form.dueDate < minDueDate.value) errors.dueDate = 'Due date cannot be in the past.';

  return (
    errors.productName === '' &&
    errors.quantity === '' &&
    errors.unit === '' &&
    errors.dueDate === ''
  );
}

function openDatePicker(): void {
  const input = dueDateInput.value;
  if (!input) return;
  if (typeof input.showPicker === 'function') {
    try {
      input.showPicker();
      return;
    } catch {
      // Some browsers reject showPicker outside a user gesture; fall back to focus.
    }
  }
  input.focus();
}

function openDocumentPicker(): void {
  if (isExtracting.value || isCreating.value) return;
  fileInput.value?.click();
}

function openAttachmentPicker(): void {
  if (isExtracting.value || isCreating.value) return;
  attachmentInput.value?.click();
}

function handleAttachmentChange(event: Event): void {
  const input = event.target as HTMLInputElement;
  const rawFile = input.files?.[0];
  input.value = '';
  if (!rawFile) return;
  const file = normalizeDocumentFile(rawFile);
  const validationError = validateDocumentFile(file);
  if (validationError) {
    attachmentError.value = validationError;
    return;
  }
  attachmentFile.value = file;
  attachmentError.value = '';
}

function removeAttachment(): void {
  if (isExtracting.value || isCreating.value) return;
  attachmentFile.value = null;
  attachmentError.value = '';
}

function clearExtractionSource(): void {
  if (extractionSourceFile.value && attachmentFile.value === extractionSourceFile.value) {
    attachmentFile.value = null;
    attachmentError.value = '';
  }
  extractionSourceFile.value = null;
}

function applyExtractedFields(fields: ExtractedOrderFields): number {
  let filled = 0;
  if (fields.productName !== null) {
    form.productName = fields.productName;
    errors.productName = '';
    filled += 1;
  }
  if (fields.quantity !== null) {
    form.quantity = String(fields.quantity);
    errors.quantity = '';
    filled += 1;
  }
  if (fields.unit !== null) {
    form.unit = fields.unit;
    errors.unit = '';
    filled += 1;
  }
  if (fields.dueDate !== null) {
    form.dueDate = fields.dueDate;
    errors.dueDate = '';
    filled += 1;
  }
  return filled;
}

function loadedOrderNotice(index: number, filled: number): string {
  const total = extractedOrders.value.length;
  const fileName = extractionFileName.value;
  if (total <= 1) {
    if (filled === 0) {
      return `No fields could be read from ${fileName}. Try a clearer PDF or image.`;
    }
    if (filled < 4) {
      return `Filled ${filled} of 4 fields from ${fileName}. Review and complete the rest before creating the order.`;
    }
    return `Filled the form from ${fileName}. Review the values before creating the order.`;
  }
  const label = `Order ${index + 1} of ${total}`;
  if (filled < 4) {
    return `${label} loaded from ${fileName} with ${filled} of 4 fields. Complete the missing fields before creating it.`;
  }
  return `${label} loaded from ${fileName}. Review the values and click Create order; the remaining orders will follow.`;
}

function loadExtractedOrder(index: number): void {
  const fields = extractedOrders.value[index];
  if (!fields) return;
  activeOrderIndex.value = index;
  clearOrderFields();
  if (extractionSourceFile.value) {
    attachmentFile.value = extractionSourceFile.value;
    attachmentError.value = '';
  }
  const filled = applyExtractedFields(fields);
  extractionNotice.value = loadedOrderNotice(index, filled);
}

function syncActiveOrderFromForm(): void {
  const index = activeOrderIndex.value;
  if (!extractedOrders.value[index]) return;
  const productName = form.productName.trim();
  const rawQuantity = String(form.quantity).trim();
  const parsedQuantity = /^\d+$/.test(rawQuantity) ? Number(rawQuantity) : null;
  const dueDate = form.dueDate.trim();
  const updated: ExtractedOrderFields = {
    productName: productName.length > 0 ? productName : null,
    quantity:
      parsedQuantity !== null && parsedQuantity >= 1 && parsedQuantity <= 1_000_000
        ? parsedQuantity
        : null,
    unit: ORDER_UNITS.includes(form.unit) ? form.unit : null,
    dueDate: isValidCalendarDate(dueDate) ? dueDate : null,
  };
  extractedOrders.value = extractedOrders.value.map((order, orderIndex) =>
    orderIndex === index ? updated : order,
  );
}

function selectExtractedOrder(index: number): void {
  if (isExtracting.value || isCreating.value) return;
  if (index === activeOrderIndex.value || !extractedOrders.value[index]) return;
  syncActiveOrderFromForm();
  loadExtractedOrder(index);
}

function remainingOrdersNotice(remaining: number, loadedIndex?: number): string {
  if (remaining === 0) return 'Extracted order skipped. No extracted orders remain.';
  const base = `Extracted order skipped. ${remaining} ${remaining === 1 ? 'order remains' : 'orders remain'}.`;
  if (loadedIndex === undefined || remaining === 1) return base;
  return `${base} Order ${loadedIndex + 1} of ${remaining} is loaded for review.`;
}

function removeExtractedOrder(index: number): void {
  if (isExtracting.value || isCreating.value) return;
  if (!extractedOrders.value[index]) return;

  const currentIndex = activeOrderIndex.value;
  const wasActive = index === currentIndex;
  if (!wasActive) syncActiveOrderFromForm();

  const remaining = extractedOrders.value.filter((_, orderIndex) => orderIndex !== index);
  extractedOrders.value = remaining;

  if (remaining.length === 0) {
    activeOrderIndex.value = -1;
    clearOrderFields();
    clearExtractionSource();
    extractionNotice.value = remainingOrdersNotice(0);
    return;
  }

  if (wasActive) {
    const nextIndex = Math.min(index, remaining.length - 1);
    loadExtractedOrder(nextIndex);
    extractionNotice.value = remainingOrdersNotice(remaining.length, nextIndex);
    return;
  }

  if (index < currentIndex) activeOrderIndex.value = currentIndex - 1;
  extractionNotice.value = remainingOrdersNotice(remaining.length);
}

function discardExtractedList(): void {
  if (isExtracting.value || isCreating.value) return;
  extractedOrders.value = [];
  activeOrderIndex.value = -1;
  clearExtractionSource();
  extractionError.value = '';
  extractionNotice.value =
    'Extracted order list removed. Current form values were kept for manual editing.';
}

function extractedOrderMeta(order: ExtractedOrderFields): string {
  const quantity =
    order.quantity === null
      ? 'Quantity missing'
      : `${order.quantity.toLocaleString()} ${order.unit ?? '(unit missing)'}`;
  return `${quantity} · ${order.dueDate ?? 'No due date'}`;
}

async function extractFile(rawFile: File): Promise<void> {
  if (isExtracting.value || isCreating.value) return;
  extractionError.value = '';
  extractionNotice.value = '';
  extractionFileName.value = rawFile.name;

  const file = normalizeDocumentFile(rawFile);
  const validationError = validateDocumentFile(file);
  if (validationError) {
    extractionError.value = validationError;
    return;
  }

  extractionAbort?.abort();
  const controller = new AbortController();
  extractionAbort = controller;
  isExtracting.value = true;
  try {
    const orders = await extractOrderDocument(file, controller.signal);
    if (controller.signal.aborted) return;
    if (orders.length === 0) {
      extractedOrders.value = [];
      activeOrderIndex.value = -1;
      clearOrderFields();
      clearExtractionSource();
      extractionError.value = `No order fields could be read from ${file.name}. Try a clearer PDF or image.`;
      return;
    }
    extractionSourceFile.value = file;
    extractedOrders.value = orders;
    loadExtractedOrder(0);
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') return;
    extractionError.value =
      error instanceof ApiError ? error.message : 'Unable to read the document. Please try again.';
  } finally {
    if (extractionAbort === controller) {
      extractionAbort = null;
      isExtracting.value = false;
    }
  }
}

function handleDocumentChange(event: Event): void {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (file) void extractFile(file);
}

function cancelDiscard(): void {
  confirmDiscard.value = false;
  void nextTick(() => productInput.value?.focus());
}

function discardAndClose(): void {
  if (isCreating.value) return;
  confirmDiscard.value = false;
  cancelExtraction();
  emit('update:open', false);
}

function requestClose(): void {
  if (isCreating.value) return;
  if (confirmDiscard.value) {
    cancelDiscard();
    return;
  }
  if (isDirty.value) {
    confirmDiscard.value = true;
    void nextTick(() => keepEditingButton.value?.focus());
    return;
  }
  cancelExtraction();
  emit('update:open', false);
}

function handleBackdropClick(event: MouseEvent): void {
  if (event.target === dialogRef.value) requestClose();
}

function handleNativeClose(): void {
  if (props.open) emit('update:open', false);
}

function getFocusableElements(): HTMLElement[] {
  const dialog = dialogRef.value;
  if (!dialog) return [];
  if (confirmDiscard.value) {
    return Array.from(
      dialog.querySelectorAll<HTMLElement>('.discard-confirm button:not([disabled])'),
    );
  }
  return Array.from(
    dialog.querySelectorAll<HTMLElement>(
      'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])',
    ),
  );
}

function handleDialogKeydown(event: KeyboardEvent): void {
  if (event.key !== 'Tab') return;
  const focusable = getFocusableElements();
  if (focusable.length === 0) return;
  const first = focusable[0];
  const last = focusable[focusable.length - 1];
  if (!first || !last) return;
  const active = document.activeElement;
  const insideDialog = dialogRef.value ? dialogRef.value.contains(active) : false;

  if (event.shiftKey) {
    if (!insideDialog || active === first) {
      event.preventDefault();
      last.focus();
    }
  } else if (!insideDialog || active === last) {
    event.preventDefault();
    first.focus();
  }
}

async function handleSubmit(): Promise<void> {
  if (isCreating.value || isExtracting.value) return;
  formError.value = '';
  extractionError.value = '';

  if (!validateClient()) {
    await focusFirstInvalid();
    return;
  }

  const result = await store.createOrder(
    {
      productName: form.productName.trim(),
      quantity: Number(String(form.quantity).trim()),
      unit: form.unit,
      dueDate: form.dueDate,
    },
    attachmentFile.value,
  );

  if (result.ok) {
    emit('created', result.order.id);
    if (result.attachmentError) {
      extractionError.value = `Order ${result.order.id} was created, but the document could not be attached: ${result.attachmentError} You can attach it from the order list.`;
    }
    if (extractedOrders.value.length > 1) {
      const removedIndex = Math.max(activeOrderIndex.value, 0);
      const remaining = extractedOrders.value.filter((_, index) => index !== removedIndex);
      extractedOrders.value = remaining;
      const nextIndex = Math.min(removedIndex, remaining.length - 1);
      loadExtractedOrder(nextIndex);
      extractionNotice.value = `Order ${result.order.id} created. ${remaining.length} ${remaining.length === 1 ? 'order remains' : 'orders remain'} — order ${nextIndex + 1} of ${remaining.length} is loaded for review.`;
      return;
    }
    extractedOrders.value = [];
    activeOrderIndex.value = -1;
    emit('update:open', false);
    return;
  }

  if (result.unauthorized) {
    emit('update:open', false);
    return;
  }

  let mappedFields = 0;
  for (const detail of result.fieldErrors) {
    if (
      detail.field === 'productName' ||
      detail.field === 'quantity' ||
      detail.field === 'unit' ||
      detail.field === 'dueDate'
    ) {
      errors[detail.field] = detail.message;
      mappedFields += 1;
    }
  }

  if (mappedFields > 0) {
    if (result.fieldErrors.length > mappedFields) formError.value = result.message;
    await focusFirstInvalid();
  } else {
    formError.value = result.message;
  }
}

watch(
  () => props.open,
  async (isOpen) => {
    await nextTick();
    const dialog = dialogRef.value;
    if (!dialog) return;
    if (isOpen) {
      resetForm();
      store.refreshToday();
      if (typeof dialog.showModal === 'function') {
        if (!dialog.open) dialog.showModal();
      } else {
        dialog.setAttribute('open', '');
      }
      await nextTick();
      productInput.value?.focus();
    } else {
      confirmDiscard.value = false;
      cancelExtraction();
      if (dialog.open) dialog.close();
    }
  },
  { immediate: true },
);

onBeforeUnmount(() => cancelExtraction());
</script>

<template>
  <dialog
    ref="dialogRef"
    class="create-dialog"
    aria-labelledby="create-order-title"
    aria-describedby="create-order-description"
    aria-modal="true"
    @cancel.prevent="requestClose"
    @close="handleNativeClose"
    @click="handleBackdropClick"
    @keydown="handleDialogKeydown"
  >
    <form class="create-form" novalidate @submit.prevent="handleSubmit">
      <header class="create-form__header">
        <div>
          <p class="create-form__eyebrow">New production order</p>
          <h2 id="create-order-title" class="create-form__title">Create order</h2>
          <p id="create-order-description" class="create-form__description">
            New orders start as <strong>Pending</strong>. You can advance them from the dashboard as
            work progresses.
          </p>
        </div>
        <button
          type="button"
          class="btn btn--ghost btn--icon create-form__close"
          aria-label="Close dialog"
          :disabled="isCreating"
          @click="requestClose"
        >
          <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
            <path
              d="m3.5 3.5 9 9m0-9-9 9"
              stroke="currentColor"
              stroke-width="1.7"
              stroke-linecap="round"
            />
          </svg>
        </button>
      </header>

      <p v-if="formError" class="create-form__error" role="alert">{{ formError }}</p>

      <div class="create-form__fields">
        <div class="field">
          <div class="field__label-row">
            <label class="field__label" for="order-product-name">Product name</label>
            <span class="field__required">Required</span>
          </div>
          <input
            id="order-product-name"
            ref="productInput"
            v-model="form.productName"
            class="field__input"
            name="productName"
            type="text"
            maxlength="120"
            autocomplete="off"
            placeholder="e.g. Hydraulic Valve Assembly"
            required
            :aria-invalid="errors.productName ? 'true' : undefined"
            :aria-describedby="
              errors.productName
                ? 'order-product-name-hint order-product-name-error'
                : 'order-product-name-hint'
            "
            @input="errors.productName = ''"
          />
          <p id="order-product-name-hint" class="field__hint">
            1–120 characters. Leading and trailing spaces are removed.
          </p>
          <p v-if="errors.productName" id="order-product-name-error" class="field__error">
            <svg class="field__error-icon" viewBox="0 0 16 16" aria-hidden="true">
              <circle cx="8" cy="8" r="6.2" fill="none" stroke="currentColor" stroke-width="1.4" />
              <path
                d="M8 4.8v3.8"
                stroke="currentColor"
                stroke-width="1.5"
                stroke-linecap="round"
              />
              <circle cx="8" cy="11" r="0.85" fill="currentColor" />
            </svg>
            <span>{{ errors.productName }}</span>
          </p>
        </div>

        <div class="create-form__row">
          <div class="field">
            <div class="field__label-row">
              <label class="field__label" for="order-quantity">Quantity</label>
              <span class="field__required">Required</span>
            </div>
            <input
              id="order-quantity"
              ref="quantityInput"
              v-model="form.quantity"
              class="field__input"
              name="quantity"
              type="text"
              inputmode="numeric"
              pattern="[0-9]*"
              autocomplete="off"
              placeholder="e.g. 120"
              required
              :aria-invalid="errors.quantity ? 'true' : undefined"
              :aria-describedby="
                errors.quantity ? 'order-quantity-hint order-quantity-error' : 'order-quantity-hint'
              "
              @input="errors.quantity = ''"
            />
            <p id="order-quantity-hint" class="field__hint">Whole number, 1 to 1,000,000.</p>
            <p v-if="errors.quantity" id="order-quantity-error" class="field__error">
              <svg class="field__error-icon" viewBox="0 0 16 16" aria-hidden="true">
                <circle
                  cx="8"
                  cy="8"
                  r="6.2"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="1.4"
                />
                <path
                  d="M8 4.8v3.8"
                  stroke="currentColor"
                  stroke-width="1.5"
                  stroke-linecap="round"
                />
                <circle cx="8" cy="11" r="0.85" fill="currentColor" />
              </svg>
              <span>{{ errors.quantity }}</span>
            </p>
          </div>

          <div class="field">
            <div class="field__label-row">
              <label class="field__label" for="order-unit">Unit</label>
              <span class="field__required">Required</span>
            </div>
            <div class="select-field">
              <select
                id="order-unit"
                ref="unitInput"
                v-model="form.unit"
                class="field__input select-field__select"
                name="unit"
                required
                :aria-invalid="errors.unit ? 'true' : undefined"
                :aria-describedby="
                  errors.unit ? 'order-unit-hint order-unit-error' : 'order-unit-hint'
                "
                @change="errors.unit = ''"
              >
                <option
                  v-for="option in ORDER_UNIT_OPTIONS"
                  :key="option.value"
                  :value="option.value"
                >
                  {{ option.label }}
                </option>
              </select>
              <svg class="select-field__chevron" viewBox="0 0 16 16" aria-hidden="true">
                <path
                  d="m3.5 6 4.5 4.5L12.5 6"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="1.9"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                />
              </svg>
            </div>
            <p id="order-unit-hint" class="field__hint">Measurement used for this order.</p>
            <p v-if="errors.unit" id="order-unit-error" class="field__error">
              <svg class="field__error-icon" viewBox="0 0 16 16" aria-hidden="true">
                <circle
                  cx="8"
                  cy="8"
                  r="6.2"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="1.4"
                />
                <path
                  d="M8 4.8v3.8"
                  stroke="currentColor"
                  stroke-width="1.5"
                  stroke-linecap="round"
                />
                <circle cx="8" cy="11" r="0.85" fill="currentColor" />
              </svg>
              <span>{{ errors.unit }}</span>
            </p>
          </div>
        </div>

        <div class="field">
          <div class="field__label-row">
            <label class="field__label" for="order-due-date">Due date</label>
            <span class="field__required">Required</span>
          </div>
          <div class="date-field" :class="{ 'date-field--invalid': errors.dueDate }">
            <input
              id="order-due-date"
              ref="dueDateInput"
              v-model="form.dueDate"
              class="date-field__input"
              name="dueDate"
              type="date"
              :min="minDueDate"
              required
              :aria-invalid="errors.dueDate ? 'true' : undefined"
              :aria-describedby="
                errors.dueDate ? 'order-due-date-hint order-due-date-error' : 'order-due-date-hint'
              "
              @input="errors.dueDate = ''"
            />
            <button
              type="button"
              class="date-field__button"
              aria-label="Open calendar for due date"
              aria-controls="order-due-date"
              @click="openDatePicker"
            >
              <svg viewBox="0 0 20 20" aria-hidden="true">
                <rect
                  x="3"
                  y="4.5"
                  width="14"
                  height="12"
                  rx="1"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="1.7"
                />
                <path
                  d="M3 8h14M7 2.8v3M13 2.8v3"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="1.7"
                  stroke-linecap="round"
                />
                <rect x="6.2" y="10.4" width="2" height="2" fill="currentColor" />
                <rect x="9" y="10.4" width="2" height="2" fill="currentColor" />
                <rect x="11.8" y="10.4" width="2" height="2" fill="currentColor" />
                <rect x="6.2" y="13.1" width="2" height="2" fill="currentColor" />
                <rect x="9" y="13.1" width="2" height="2" fill="currentColor" />
              </svg>
            </button>
          </div>
          <p id="order-due-date-hint" class="field__hint">
            Calendar date (no time zone). Past dates are not allowed.
          </p>
          <p v-if="errors.dueDate" id="order-due-date-error" class="field__error">
            <svg class="field__error-icon" viewBox="0 0 16 16" aria-hidden="true">
              <circle cx="8" cy="8" r="6.2" fill="none" stroke="currentColor" stroke-width="1.4" />
              <path
                d="M8 4.8v3.8"
                stroke="currentColor"
                stroke-width="1.5"
                stroke-linecap="round"
              />
              <circle cx="8" cy="11" r="0.85" fill="currentColor" />
            </svg>
            <span>{{ errors.dueDate }}</span>
          </p>
        </div>
      </div>

      <section class="reference-doc" aria-labelledby="reference-document-title">
        <div class="field__label-row">
          <h3 id="reference-document-title" class="reference-doc__title">Reference document</h3>
          <span class="field__required">Optional</span>
        </div>
        <p class="reference-doc__hint">
          Attach a PDF or image up to 10 MB. Orders with a document show an icon beside them that
          opens it in a popup.
        </p>
        <input
          id="order-attachment"
          ref="attachmentInput"
          type="file"
          :accept="DOCUMENT_ACCEPT"
          :disabled="isCreating || isExtracting"
          hidden
          @change="handleAttachmentChange"
        />
        <div v-if="attachmentFile" class="reference-doc__file">
          <span class="reference-doc__file-icon" aria-hidden="true">
            <svg viewBox="0 0 20 20">
              <path
                d="M6 2.5h5.1L15 6.4v11.1H6z"
                fill="none"
                stroke="currentColor"
                stroke-width="1.5"
                stroke-linejoin="round"
              />
              <path
                d="M11 2.5v4h4"
                fill="none"
                stroke="currentColor"
                stroke-width="1.5"
                stroke-linejoin="round"
              />
            </svg>
          </span>
          <div class="reference-doc__file-info">
            <p class="reference-doc__file-name" :title="attachmentFile.name">
              {{ attachmentFile.name }}
            </p>
            <p class="reference-doc__file-meta">
              {{ formatFileSize(attachmentFile.size) }} ·
              {{ attachmentFile.type === 'application/pdf' ? 'PDF' : 'Image' }}
              <span v-if="attachmentFile === extractionSourceFile"> · Linked from AI import</span>
            </p>
          </div>
          <div class="reference-doc__file-actions">
            <button
              type="button"
              class="btn btn--ghost btn--sm"
              :disabled="isCreating || isExtracting"
              @click="openAttachmentPicker"
            >
              Replace
            </button>
            <button
              type="button"
              class="btn btn--ghost btn--sm"
              :disabled="isCreating || isExtracting"
              @click="removeAttachment"
            >
              Remove
            </button>
          </div>
        </div>
        <button
          v-else
          type="button"
          class="reference-doc__choose"
          :disabled="isCreating || isExtracting"
          @click="openAttachmentPicker"
        >
          <svg class="reference-doc__choose-icon" viewBox="0 0 20 20" aria-hidden="true">
            <path
              d="M6 2.5h5.1L15 6.4v11.1H6z"
              fill="none"
              stroke="currentColor"
              stroke-width="1.5"
              stroke-linejoin="round"
            />
            <path
              d="M11 2.5v4h4"
              fill="none"
              stroke="currentColor"
              stroke-width="1.5"
              stroke-linejoin="round"
            />
            <path
              d="M8.2 11.4h4.2M10.3 9.3v4.2"
              fill="none"
              stroke="currentColor"
              stroke-width="1.5"
              stroke-linecap="round"
            />
          </svg>
          <span>Choose a PDF or image</span>
        </button>
        <p v-if="attachmentError" class="field__error" role="alert">
          <svg class="field__error-icon" viewBox="0 0 16 16" aria-hidden="true">
            <circle cx="8" cy="8" r="6.2" fill="none" stroke="currentColor" stroke-width="1.4" />
            <path d="M8 4.8v3.8" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" />
            <circle cx="8" cy="11" r="0.85" fill="currentColor" />
          </svg>
          <span>{{ attachmentError }}</span>
        </p>
      </section>

      <section class="document-import" aria-labelledby="document-import-title">
        <button
          type="button"
          class="document-import__toggle"
          :aria-expanded="importOpen ? 'true' : 'false'"
          aria-controls="document-import-panel"
          :disabled="isExtracting || isCreating"
          @click="importOpen = !importOpen"
        >
          <span class="document-import__icon" aria-hidden="true">
            <svg viewBox="0 0 24 24">
              <path
                d="M7 3.5h6.8L18 7.7v12.8H7z"
                fill="none"
                stroke="currentColor"
                stroke-width="1.7"
                stroke-linejoin="round"
              />
              <path
                d="M13.8 3.5v4.2H18"
                fill="none"
                stroke="currentColor"
                stroke-width="1.7"
                stroke-linejoin="round"
              />
              <path
                d="M9.6 12h4.8M9.6 15h3.2"
                fill="none"
                stroke="currentColor"
                stroke-width="1.7"
                stroke-linecap="round"
              />
            </svg>
          </span>
          <span class="document-import__copy">
            <span id="document-import-title" class="document-import__title">
              Import from a document
            </span>
            <span class="document-import__hint">
              Optional — AI reads a PDF or image and fills the form for review.
            </span>
          </span>
          <svg class="document-import__chevron" viewBox="0 0 16 16" aria-hidden="true">
            <path
              d="m3.5 6 4.5 4.5L12.5 6"
              fill="none"
              stroke="currentColor"
              stroke-width="1.9"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
          </svg>
        </button>

        <div
          v-show="importOpen"
          id="document-import-panel"
          class="document-import__panel"
          :aria-busy="isExtracting ? 'true' : undefined"
        >
          <p class="document-import__details">
            Upload a PDF or image up to 10 MB. Fields are filled for review and the order is never
            created automatically. The file is attached to every order you create from it. Processed
            by Google Gemini.
          </p>
          <input
            id="order-document"
            ref="fileInput"
            type="file"
            accept=".pdf,.png,.jpg,.jpeg,.webp,application/pdf,image/png,image/jpeg,image/webp"
            :disabled="isExtracting || isCreating"
            hidden
            @change="handleDocumentChange"
          />
          <button
            type="button"
            class="btn btn--secondary document-import__button"
            :disabled="isExtracting || isCreating"
            :aria-busy="isExtracting ? 'true' : undefined"
            aria-controls="order-document"
            @click="openDocumentPicker"
          >
            <span v-if="isExtracting" class="spinner" aria-hidden="true"></span>
            {{ isExtracting ? 'Reading…' : 'Choose file' }}
          </button>
          <p v-if="isExtracting" class="document-import__status" role="status">
            Reading {{ extractionFileName }}…
          </p>
          <p
            v-else-if="extractionError"
            class="document-import__status document-import__status--error"
            role="alert"
          >
            {{ extractionError }}
          </p>
          <p
            v-else-if="extractionNotice"
            class="document-import__status document-import__status--success"
            role="status"
          >
            {{ extractionNotice }}
          </p>
        </div>
      </section>

      <section
        v-if="extractedOrders.length > 1"
        class="extracted-orders"
        aria-labelledby="extracted-orders-title"
      >
        <div class="extracted-orders__header">
          <p id="extracted-orders-title" class="extracted-orders__title">
            {{ extractedOrders.length }} orders found in this document
          </p>
          <button
            type="button"
            class="btn btn--ghost btn--sm extracted-orders__clear"
            :disabled="isExtracting || isCreating"
            @click="discardExtractedList"
          >
            Remove list
          </button>
        </div>
        <ol class="extracted-orders__list">
          <li
            v-for="(order, index) in extractedOrders"
            :key="`${index}-${order.productName ?? ''}`"
            class="extracted-orders__row"
          >
            <button
              type="button"
              class="extracted-orders__item"
              :class="{ 'extracted-orders__item--active': index === activeOrderIndex }"
              :aria-pressed="index === activeOrderIndex ? 'true' : 'false'"
              :disabled="isExtracting || isCreating"
              @click="selectExtractedOrder(index)"
            >
              <span class="extracted-orders__number" aria-hidden="true">{{ index + 1 }}</span>
              <span class="extracted-orders__name">
                {{ order.productName ?? 'Product name missing' }}
              </span>
              <span class="extracted-orders__meta">{{ extractedOrderMeta(order) }}</span>
            </button>
            <button
              type="button"
              class="extracted-orders__skip"
              :disabled="isExtracting || isCreating"
              :aria-label="`Skip extracted order ${index + 1}: ${order.productName ?? 'Product name missing'}`"
              @click="removeExtractedOrder(index)"
            >
              Skip
            </button>
          </li>
        </ol>
        <p class="extracted-orders__hint">
          Select an order to review it. Skip an entry to remove it from the list. Click Create order
          to save the loaded order; the next one will load automatically.
        </p>
      </section>

      <footer
        v-if="confirmDiscard"
        class="discard-confirm"
        role="alertdialog"
        aria-labelledby="discard-draft-title"
        aria-describedby="discard-draft-description"
      >
        <div class="discard-confirm__copy">
          <h3 id="discard-draft-title" class="discard-confirm__title">Discard this order draft?</h3>
          <p id="discard-draft-description" class="discard-confirm__description">
            Your entered fields{{ extractedOrders.length > 1 ? ' and extracted order list' : '' }}
            will be cleared when you close.
          </p>
        </div>
        <div class="discard-confirm__actions">
          <button
            ref="keepEditingButton"
            type="button"
            class="btn btn--ghost discard-confirm__keep"
            @click="cancelDiscard"
          >
            Keep editing
          </button>
          <button
            type="button"
            class="btn btn--danger-solid discard-confirm__discard"
            @click="discardAndClose"
          >
            Discard draft
          </button>
        </div>
      </footer>
      <footer v-else class="create-form__footer">
        <button type="button" class="btn btn--ghost" :disabled="isCreating" @click="requestClose">
          Cancel
        </button>
        <button
          type="submit"
          class="btn btn--primary"
          :disabled="isCreating || isExtracting"
          :aria-busy="isCreating ? 'true' : undefined"
        >
          <span v-if="isCreating" class="spinner" aria-hidden="true"></span>
          {{ isCreating ? 'Creating…' : 'Create order' }}
        </button>
      </footer>
    </form>
  </dialog>
</template>

<style scoped>
.create-dialog {
  width: min(600px, calc(100vw - 2rem));
  max-height: min(96vh, 860px);
  padding: 0;
  overflow-y: auto;
  border: var(--border-width) solid var(--color-border-strong);
  border-radius: var(--radius-lg);
  background: var(--color-surface-raised);
  color: var(--color-text);
  box-shadow: var(--shadow-dialog);
}

.create-dialog::backdrop {
  background: var(--color-backdrop);
  backdrop-filter: blur(3px);
}

.create-dialog[open] {
  animation: dialog-in var(--duration-base) var(--ease-out);
}

@keyframes dialog-in {
  from {
    opacity: 0;
    transform: translateY(8px) scale(0.985);
  }
  to {
    opacity: 1;
    transform: translateY(0) scale(1);
  }
}

.create-form {
  display: flex;
  flex-direction: column;
  gap: var(--space-5);
  padding: var(--space-6);
  border-top: 3px solid var(--color-accent);
}

.create-form__header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-4);
}

.create-form__eyebrow {
  margin-bottom: var(--space-1);
  color: var(--color-amber-text);
  font-size: var(--text-xs);
  font-weight: 600;
  letter-spacing: var(--tracking-wider);
  text-transform: uppercase;
}

.create-form__title {
  font-size: var(--text-2xl);
}

.create-form__description {
  margin-top: var(--space-2);
  color: var(--color-text-muted);
  font-size: var(--text-base);
}

.create-form__description strong {
  color: var(--color-text);
  font-weight: 600;
}

.create-form__close {
  flex: none;
  margin-top: -0.25rem;
  margin-right: -0.5rem;
}

.create-form__error {
  padding: 0.7rem 0.85rem;
  border: var(--border-width) solid var(--color-danger-border);
  border-radius: var(--radius-sm);
  background: var(--color-danger-soft);
  color: var(--color-danger-text);
  font-size: var(--text-base);
  font-weight: 500;
}

.reference-doc {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  padding: var(--space-3) var(--space-4) var(--space-4);
  border: var(--border-width) solid var(--color-border-strong);
  background: var(--color-surface);
}

.reference-doc__title {
  color: var(--color-text);
  font-family: var(--font-body);
  font-size: var(--text-sm);
  font-weight: 700;
  letter-spacing: 0;
  text-transform: none;
}

.reference-doc__hint {
  color: var(--color-text-muted);
  font-size: var(--text-sm);
  line-height: 1.4;
}

.reference-doc__choose {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-2);
  min-height: 48px;
  padding: var(--space-2) var(--space-4);
  border: 1px dashed var(--color-border-strong);
  background: var(--color-bg-elevated);
  color: var(--color-text);
  font-size: var(--text-base);
  font-weight: 600;
  transition:
    background-color var(--duration-fast) ease,
    border-color var(--duration-fast) ease;
}

.reference-doc__choose:hover:not(:disabled) {
  background: var(--color-surface-hover);
}

.reference-doc__choose:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

.reference-doc__choose-icon {
  flex: none;
  width: 1.25rem;
  height: 1.25rem;
}

.reference-doc__file {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  padding: var(--space-2) var(--space-3);
  border: var(--border-width) solid var(--color-border-strong);
  background: var(--color-bg-elevated);
}

.reference-doc__file-icon {
  display: grid;
  flex: none;
  place-items: center;
  width: 2rem;
  height: 2rem;
  border: 1px solid var(--color-border);
  background: var(--color-surface);
  color: var(--color-text);
}

.reference-doc__file-icon svg {
  width: 1.15rem;
  height: 1.15rem;
}

.reference-doc__file-info {
  flex: 1;
  min-width: 0;
}

.reference-doc__file-name {
  overflow: hidden;
  color: var(--color-text);
  font-size: var(--text-sm);
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.reference-doc__file-meta {
  color: var(--color-text-muted);
  font-size: var(--text-xs);
  font-variant-numeric: tabular-nums;
}

.reference-doc__file-actions {
  display: flex;
  flex: none;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: var(--space-1);
}

.reference-doc__file-actions .btn {
  min-height: 32px;
  padding: 0.25rem 0.5rem;
  font-size: var(--text-xs);
}

.document-import {
  border: var(--border-width) solid var(--color-border-strong);
  background: var(--color-surface);
}

.document-import__toggle {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  width: 100%;
  min-height: 56px;
  padding: var(--space-3) var(--space-4);
  border: 0;
  background: transparent;
  color: var(--color-text);
  text-align: left;
}

.document-import__toggle:hover:not(:disabled) {
  background: var(--color-surface-hover);
}

.document-import__toggle:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

.document-import__icon {
  display: grid;
  flex: none;
  place-items: center;
  width: 2.25rem;
  height: 2.25rem;
  border: var(--border-width) solid var(--color-border-strong);
  background: var(--color-bg-elevated);
  color: var(--color-text);
}

.document-import__icon svg {
  width: 1.25rem;
  height: 1.25rem;
}

.document-import__copy {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 0.15rem;
  min-width: 0;
}

.document-import__title {
  color: var(--color-text);
  font-family: var(--font-body);
  font-size: var(--text-base);
  font-weight: 700;
  letter-spacing: 0;
  line-height: 1.25;
  text-transform: none;
}

.document-import__hint {
  color: var(--color-text-muted);
  font-size: var(--text-sm);
  line-height: 1.4;
}

.document-import__chevron {
  flex: none;
  width: 1rem;
  height: 1rem;
  color: var(--color-text-muted);
  transition: transform var(--duration-fast) ease;
}

.document-import__toggle[aria-expanded='true'] .document-import__chevron {
  transform: rotate(180deg);
}

.document-import__panel {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  padding: var(--space-3) var(--space-4) var(--space-4);
  border-top: var(--border-width) solid var(--color-border);
}

.document-import__details {
  color: var(--color-text-muted);
  font-size: var(--text-sm);
  line-height: 1.45;
}

.document-import__button {
  align-self: flex-start;
}

.document-import__status {
  padding-top: var(--space-3);
  border-top: var(--border-width) solid var(--color-border);
  color: var(--color-text-muted);
  font-size: var(--text-sm);
  font-weight: 500;
  line-height: 1.4;
}

.document-import__status--error {
  color: var(--color-danger-text);
}

.document-import__status--success {
  color: var(--color-success-text);
}

.extracted-orders {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.extracted-orders__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
}

.extracted-orders__title {
  color: var(--color-text);
  font-size: var(--text-sm);
  font-weight: 700;
}

.extracted-orders__clear {
  flex: none;
  min-height: 32px;
  padding: 0.2rem 0.55rem;
  font-size: var(--text-xs);
}

.extracted-orders__list {
  border: var(--border-width) solid var(--color-border-strong);
  background: var(--color-surface);
}

.extracted-orders__row {
  display: flex;
  align-items: stretch;
  border-bottom: var(--border-width) solid var(--color-border);
}

.extracted-orders__row:last-child {
  border-bottom: 0;
}

.extracted-orders__item {
  display: grid;
  flex: 1;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: var(--space-3);
  min-width: 0;
  width: 100%;
  padding: var(--space-2) var(--space-3);
  border: 0;
  background: transparent;
  color: var(--color-text);
  text-align: left;
  transition: background-color var(--duration-fast) ease;
}

.extracted-orders__skip {
  flex: none;
  min-width: 44px;
  min-height: 44px;
  padding: 0 var(--space-3);
  border: 0;
  border-left: var(--border-width) solid var(--color-border);
  background: transparent;
  color: var(--color-text-muted);
  font-size: var(--text-xs);
  font-weight: 600;
  transition:
    background-color var(--duration-fast) ease,
    color var(--duration-fast) ease;
}

.extracted-orders__skip:hover:not(:disabled) {
  background: var(--color-surface-hover);
  color: var(--color-text);
}

.extracted-orders__skip:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

.extracted-orders__item:hover:not(:disabled) {
  background: var(--color-surface-hover);
}

.extracted-orders__item--active {
  background: var(--color-bg-elevated);
}

.extracted-orders__item:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

.extracted-orders__number {
  display: grid;
  place-items: center;
  width: 1.5rem;
  height: 1.5rem;
  border: 1px solid var(--color-border);
  background: var(--color-surface);
  color: var(--color-text);
  font-family: var(--font-mono);
  font-size: var(--text-xs);
  font-weight: 600;
}

.extracted-orders__item--active .extracted-orders__number {
  background: var(--color-text);
  color: var(--color-bg-elevated);
}

.extracted-orders__name {
  font-size: var(--text-sm);
  font-weight: 600;
  overflow-wrap: anywhere;
}

.extracted-orders__meta {
  color: var(--color-text-muted);
  font-size: var(--text-xs);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.extracted-orders__hint {
  color: var(--color-text-muted);
  font-size: var(--text-xs);
  line-height: 1.45;
}

.create-form__fields {
  display: flex;
  flex-direction: column;
  gap: var(--space-5);
}

.create-form__row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  align-items: start;
  gap: var(--space-5);
}

.select-field {
  position: relative;
}

.select-field__select {
  appearance: none;
  -webkit-appearance: none;
  padding-right: 2.4rem;
  cursor: pointer;
}

.select-field__chevron {
  position: absolute;
  top: 50%;
  right: 0.85rem;
  width: 1rem;
  height: 1rem;
  color: var(--color-text-muted);
  pointer-events: none;
  transform: translateY(-50%);
}

.date-field {
  display: flex;
  align-items: stretch;
  width: 100%;
  border: var(--border-width) solid var(--color-border-strong);
  border-radius: var(--radius-sm);
  background: var(--color-bg-elevated);
  transition:
    border-color var(--duration-fast) ease,
    box-shadow var(--duration-fast) ease;
}

.date-field:hover {
  border-color: var(--color-text-muted);
}

.date-field--invalid {
  border-color: var(--color-danger);
}

.date-field__input {
  flex: 1;
  min-width: 0;
  min-height: 44px;
  padding: 0.625rem 0.75rem;
  border: 0;
  border-radius: var(--radius-sm) 0 0 var(--radius-sm);
  background: transparent;
  color: var(--color-text);
  font-family: var(--font-mono);
  font-size: 0.95rem;
  line-height: 1.4;
}

.date-field__input:focus {
  outline: 2px solid var(--color-focus);
  outline-offset: 2px;
}

.date-field__input::-webkit-calendar-picker-indicator {
  display: none;
}

.date-field__input::-webkit-inner-spin-button,
.date-field__input::-webkit-clear-button {
  display: none;
}

.date-field__button {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 46px;
  border: 0;
  border-left: var(--border-width) solid var(--color-border-strong);
  border-radius: 0 var(--radius-sm) var(--radius-sm) 0;
  background: var(--color-surface);
  color: var(--color-text);
  transition:
    background-color var(--duration-fast) ease,
    color var(--duration-fast) ease;
}

.date-field__button:hover {
  background: var(--color-accent);
  color: var(--color-accent-ink);
}

.date-field__button:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: 2px;
}

.date-field__button svg {
  width: 1.15rem;
  height: 1.15rem;
}

.create-form__footer {
  display: flex;
  justify-content: flex-end;
  gap: var(--space-3);
  padding-top: var(--space-4);
  border-top: var(--border-width) solid var(--color-border);
}

.create-form__footer .btn {
  min-height: 44px;
}

.discard-confirm {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  padding-top: var(--space-4);
  border-top: var(--border-width) solid var(--color-danger-border);
}

.discard-confirm__title {
  font-size: var(--text-lg);
}

.discard-confirm__description {
  margin-top: var(--space-1);
  color: var(--color-text-muted);
  font-size: var(--text-sm);
  line-height: 1.45;
}

.discard-confirm__actions {
  display: flex;
  justify-content: flex-end;
  gap: var(--space-3);
}

.discard-confirm__actions .btn {
  min-height: 44px;
}

@media (max-width: 540px) {
  .reference-doc__file {
    flex-wrap: wrap;
  }

  .reference-doc__file-actions {
    width: 100%;
    justify-content: flex-start;
    padding-top: var(--space-1);
    border-top: 1px solid var(--color-border);
  }

  .reference-doc__file-actions .btn {
    min-height: 44px;
  }

  .document-import__toggle {
    padding: var(--space-3);
  }

  .document-import__panel {
    padding: var(--space-3);
  }

  .document-import__button {
    align-self: stretch;
    width: 100%;
  }

  .extracted-orders__clear {
    min-height: 44px;
  }

  .extracted-orders__item {
    grid-template-columns: auto minmax(0, 1fr);
  }

  .extracted-orders__meta {
    grid-column: 2;
    white-space: normal;
  }
}

@media (max-width: 480px) {
  .create-form {
    padding: var(--space-5);
  }

  .create-form__row {
    grid-template-columns: 1fr;
  }

  .create-form__footer {
    flex-direction: column-reverse;
  }

  .create-form__footer .btn {
    width: 100%;
  }

  .discard-confirm__actions {
    flex-direction: column-reverse;
  }

  .discard-confirm__actions .btn {
    width: 100%;
  }
}
</style>
