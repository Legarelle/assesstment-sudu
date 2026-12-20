<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue';
import { useOrdersStore } from '../stores/orders';
import type { Order } from '../types/order';
import { formatQuantity } from '../utils/orderUnits';

const props = defineProps<{ order: Order | null }>();

const emit = defineEmits<{
  'update:open': [value: boolean];
  updated: [order: Order];
}>();

const store = useOrdersStore();
const dialogRef = ref<HTMLDialogElement | null>(null);
const quantityInput = ref('1');
const quantityField = ref<HTMLInputElement | null>(null);
const isSaving = ref(false);
const formError = ref('');
const isOpen = computed(() => props.order !== null);
const canSubmit = computed(() => {
  const order = props.order;
  const quantity = Number(quantityInput.value);
  return (
    !!order &&
    Number.isSafeInteger(quantity) &&
    quantity > 0 &&
    quantity <= order.remainingQuantity &&
    !isSaving.value
  );
});

function requestClose(): void {
  if (!isSaving.value) emit('update:open', false);
}

function handleBackdropClick(event: MouseEvent): void {
  if (event.target === dialogRef.value) requestClose();
}

function handleNativeClose(): void {
  if (props.order) emit('update:open', false);
}

function getFocusableElements(): HTMLElement[] {
  const dialog = dialogRef.value;
  if (!dialog) return [];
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

function formatTimestamp(value: string): string {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(value));
}

async function recordProgress(): Promise<void> {
  const order = props.order;
  if (!order || !canSubmit.value) return;
  const quantityCompleted = Number(quantityInput.value);
  isSaving.value = true;
  formError.value = '';
  const result = await store.addProgress(order.id, quantityCompleted);
  isSaving.value = false;

  if (!result.ok) {
    formError.value = result.message;
    if (result.unauthorized) emit('update:open', false);
    return;
  }

  emit('updated', result.order);
  quantityInput.value = result.order.remainingQuantity > 0 ? '1' : '';
  await nextTick();
  quantityField.value?.focus();
}

watch(
  () => props.order,
  async (order) => {
    await nextTick();
    const dialog = dialogRef.value;
    if (!dialog) return;
    if (order) {
      formError.value = '';
      quantityInput.value = order.remainingQuantity > 0 ? '1' : '';
      if (typeof dialog.showModal === 'function') {
        if (!dialog.open) dialog.showModal();
      } else {
        dialog.setAttribute('open', '');
      }
      await nextTick();
      if (order.remainingQuantity > 0) quantityField.value?.focus();
      else dialog.querySelector<HTMLButtonElement>('.progress-panel__close')?.focus();
    } else if (dialog.open) {
      dialog.close();
    }
  },
  { immediate: true },
);
</script>

<template>
  <dialog
    ref="dialogRef"
    class="progress-dialog"
    aria-labelledby="progress-title"
    aria-describedby="progress-description"
    aria-modal="true"
    @cancel.prevent="requestClose"
    @close="handleNativeClose"
    @click="handleBackdropClick"
    @keydown="handleDialogKeydown"
  >
    <div v-if="isOpen && order" class="progress-panel">
      <header class="progress-panel__header">
        <div>
          <h2 id="progress-title" class="progress-panel__title">Production progress</h2>
          <p id="progress-description" class="progress-panel__description">
            {{ order.id }} <span aria-hidden="true">/</span> {{ order.productName }}
          </p>
        </div>
        <button
          type="button"
          class="progress-panel__close"
          aria-label="Close progress"
          :disabled="isSaving"
          @click="requestClose"
        >
          <svg viewBox="0 0 20 20" aria-hidden="true">
            <path
              d="m5 5 10 10M15 5 5 15"
              fill="none"
              stroke="currentColor"
              stroke-width="1.8"
              stroke-linecap="round"
            />
          </svg>
        </button>
      </header>

      <div class="progress-overview">
        <div class="progress-overview__quantities">
          <p>
            <strong>{{ formatQuantity(order.completedQuantity, order.unit) }}</strong>
            <span>completed</span>
          </p>
          <p>
            <strong>{{ formatQuantity(order.remainingQuantity, order.unit) }}</strong>
            <span>left</span>
          </p>
        </div>
        <progress
          class="progress-overview__bar"
          :value="order.completedQuantity"
          :max="order.quantity"
          :aria-label="`${formatQuantity(order.completedQuantity, order.unit)} of ${formatQuantity(order.quantity, order.unit)} completed`"
        >
          {{ order.completedQuantity }} of {{ order.quantity }}
        </progress>
        <p class="progress-overview__total">
          Order total: {{ formatQuantity(order.quantity, order.unit) }}
        </p>
      </div>

      <form
        v-if="order.remainingQuantity > 0"
        class="progress-entry"
        @submit.prevent="recordProgress"
      >
        <label class="progress-entry__label" for="quantity-completed">
          Quantity completed this shift
        </label>
        <div class="progress-entry__controls">
          <div class="progress-entry__input-wrap">
            <input
              id="quantity-completed"
              ref="quantityField"
              v-model="quantityInput"
              type="number"
              min="1"
              step="1"
              :max="order.remainingQuantity"
              :aria-describedby="formError ? 'progress-error' : 'progress-hint'"
              :disabled="isSaving"
              required
            />
            <span>{{ order.unit }} to add</span>
          </div>
          <button
            type="submit"
            class="btn btn--success"
            :disabled="!canSubmit"
            :aria-busy="isSaving ? 'true' : undefined"
          >
            <span v-if="isSaving" class="spinner" aria-hidden="true"></span>
            {{ isSaving ? 'Saving…' : 'Record progress' }}
          </button>
        </div>
        <p id="progress-hint" class="progress-entry__hint">
          Up to {{ formatQuantity(order.remainingQuantity, order.unit) }} can be added.
        </p>
        <p v-if="formError" id="progress-error" class="progress-entry__error" role="alert">
          {{ formError }}
        </p>
      </form>

      <p v-else class="progress-complete" role="status">
        All {{ formatQuantity(order.quantity, order.unit) }} are accounted for. You can now mark
        this order completed.
      </p>

      <section class="progress-timeline" aria-labelledby="progress-timeline-title">
        <div class="progress-timeline__heading">
          <h3 id="progress-timeline-title">Shift log</h3>
          <span>{{ order.progressUpdates.length }} updates</span>
        </div>

        <p v-if="order.progressUpdates.length === 0" class="progress-timeline__empty">
          No production logged yet. Record a completed quantity to start this order’s timeline.
        </p>

        <ol v-else class="progress-timeline__list">
          <li
            v-for="update in order.progressUpdates"
            :key="update.id"
            class="progress-timeline__item"
          >
            <span class="progress-timeline__node" aria-hidden="true">
              <svg viewBox="0 0 16 16">
                <path
                  d="m4 8.3 2.4 2.4L12 5"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="1.7"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                />
              </svg>
            </span>
            <div class="progress-timeline__content">
              <div class="progress-timeline__topline">
                <strong>+{{ formatQuantity(update.quantityCompleted, order.unit) }}</strong>
                <time :datetime="update.createdAt">{{ formatTimestamp(update.createdAt) }}</time>
              </div>
              <p>
                {{ formatQuantity(update.completedQuantity, order.unit) }} completed
                <span aria-hidden="true">·</span>
                {{ formatQuantity(update.remainingQuantity, order.unit) }} left
              </p>
              <span class="progress-timeline__actor">Logged by {{ update.createdBy }}</span>
            </div>
          </li>
        </ol>
      </section>
    </div>
  </dialog>
</template>

<style scoped>
.progress-dialog {
  width: min(620px, calc(100vw - 2rem));
  max-height: min(90vh, 760px);
  padding: 0;
  overflow-y: auto;
  border: var(--border-width) solid var(--color-border-strong);
  border-radius: var(--radius-lg);
  background: var(--color-surface-raised);
  color: var(--color-text);
  box-shadow: var(--shadow-dialog);
}

.progress-dialog::backdrop {
  background: var(--color-backdrop);
  backdrop-filter: blur(3px);
}

.progress-dialog[open] {
  animation: progress-dialog-in var(--duration-base) var(--ease-out);
}

@keyframes progress-dialog-in {
  from {
    opacity: 0;
    transform: translateY(8px) scale(0.985);
  }
  to {
    opacity: 1;
    transform: translateY(0) scale(1);
  }
}

.progress-panel {
  display: flex;
  flex-direction: column;
  gap: var(--space-5);
  padding: var(--space-6);
  background: var(--color-surface-raised);
}

.progress-panel__header,
.progress-timeline__heading,
.progress-timeline__topline {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-3);
}

.progress-panel__title {
  font-size: var(--text-2xl);
}

.progress-panel__description {
  margin-top: var(--space-1);
  color: var(--color-text-muted);
  font-size: var(--text-sm);
  overflow-wrap: anywhere;
}

.progress-panel__close {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 40px;
  height: 40px;
  border: var(--border-width) solid var(--color-border);
  border-radius: var(--radius-sm);
  background: var(--color-surface);
  color: var(--color-text-muted);
}

.progress-panel__close svg {
  width: 1.1rem;
  height: 1.1rem;
}

.progress-overview {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  padding: var(--space-4);
  border: var(--border-width) solid var(--color-border);
  border-radius: var(--radius-md);
  background: var(--color-bg-elevated);
}

.progress-overview__quantities {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: var(--space-3);
}

.progress-overview__quantities p {
  display: flex;
  align-items: baseline;
  gap: var(--space-2);
}

.progress-overview__quantities strong {
  font-family: var(--font-mono);
  font-size: var(--text-lg);
  font-variant-numeric: tabular-nums;
}

.progress-overview__quantities span,
.progress-overview__total {
  color: var(--color-text-muted);
  font-size: var(--text-sm);
}

.progress-overview__bar {
  width: 100%;
  height: 0.55rem;
  overflow: hidden;
  border: 0;
  border-radius: var(--radius-pill);
  background: var(--color-border);
  color: var(--color-success);
  accent-color: var(--color-success);
}

.progress-overview__bar::-webkit-progress-bar {
  border-radius: inherit;
  background: var(--color-border);
}

.progress-overview__bar::-webkit-progress-value {
  border-radius: inherit;
  background: var(--color-success);
}

.progress-overview__bar::-moz-progress-bar {
  border-radius: inherit;
  background: var(--color-success);
}

.progress-overview__total {
  font-size: var(--text-xs);
}

.progress-entry {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  padding-bottom: var(--space-5);
  border-bottom: var(--border-width) solid var(--color-border);
}

.progress-entry__label {
  font-size: var(--text-sm);
  font-weight: 600;
}

.progress-entry__controls {
  display: flex;
  align-items: stretch;
  gap: var(--space-2);
}

.progress-entry__input-wrap {
  display: flex;
  flex: 1;
  align-items: center;
  min-width: 0;
  border: var(--border-width) solid var(--color-border-strong);
  border-radius: var(--radius-sm);
  background: var(--color-surface);
}

.progress-entry__input-wrap input {
  width: 100%;
  min-width: 0;
  min-height: 44px;
  padding: 0.5rem 0.65rem;
  border: 0;
  border-radius: inherit;
  background: transparent;
  color: var(--color-text);
  font-family: var(--font-mono);
  font-variant-numeric: tabular-nums;
}

.progress-entry__input-wrap span {
  flex: none;
  padding: 0 0.7rem;
  color: var(--color-text-muted);
  font-size: var(--text-sm);
}

.progress-entry__controls > .btn {
  min-height: 44px;
}

.progress-entry__hint,
.progress-timeline__empty {
  color: var(--color-text-muted);
  font-size: var(--text-sm);
}

.progress-entry__error {
  padding: 0.65rem 0.8rem;
  border: var(--border-width) solid var(--color-danger-border);
  border-radius: var(--radius-sm);
  background: var(--color-danger-soft);
  color: var(--color-danger-text);
  font-size: var(--text-sm);
  font-weight: 500;
}

.progress-complete {
  padding: var(--space-3) var(--space-4);
  border: var(--border-width) solid var(--color-success-border);
  border-radius: var(--radius-sm);
  background: var(--color-success-soft);
  color: var(--color-success-text);
  font-size: var(--text-sm);
  font-weight: 550;
}

.progress-timeline {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}

.progress-timeline__heading {
  align-items: baseline;
}

.progress-timeline__heading h3 {
  font-size: var(--text-lg);
}

.progress-timeline__heading > span {
  color: var(--color-text-muted);
  font-size: var(--text-xs);
  font-variant-numeric: tabular-nums;
}

.progress-timeline__empty {
  padding: var(--space-4);
  border: var(--border-width) dashed var(--color-border-strong);
  border-radius: var(--radius-sm);
}

.progress-timeline__list {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 0;
  padding: 0;
  list-style: none;
}

.progress-timeline__list::before {
  position: absolute;
  top: 0.85rem;
  bottom: 0.85rem;
  left: 0.8rem;
  width: 1px;
  background: var(--color-border-strong);
  content: '';
}

.progress-timeline__item {
  position: relative;
  display: flex;
  gap: var(--space-3);
  padding: var(--space-3) 0;
}

.progress-timeline__node {
  z-index: 1;
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 1.65rem;
  height: 1.65rem;
  border: var(--border-width) solid var(--color-success-border);
  border-radius: 50%;
  background: var(--color-success-soft);
  color: var(--color-success-text);
}

.progress-timeline__node svg {
  width: 1rem;
  height: 1rem;
}

.progress-timeline__content {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-width: 0;
  gap: 0.2rem;
  padding: 0.05rem 0 var(--space-2);
  border-bottom: var(--border-width) solid var(--color-border);
}

.progress-timeline__item:last-child .progress-timeline__content {
  border-bottom: 0;
}

.progress-timeline__topline {
  align-items: baseline;
}

.progress-timeline__topline strong {
  font-family: var(--font-mono);
  font-variant-numeric: tabular-nums;
}

.progress-timeline__topline time,
.progress-timeline__content p,
.progress-timeline__actor {
  color: var(--color-text-muted);
  font-size: var(--text-xs);
}

.progress-timeline__topline time {
  text-align: right;
}

.progress-timeline__actor {
  font-size: var(--text-sm);
}

@media (max-width: 480px) {
  .progress-panel {
    padding: var(--space-5);
  }

  .progress-entry__controls {
    flex-direction: column;
  }

  .progress-entry__controls > .btn {
    width: 100%;
  }

  .progress-timeline__topline {
    flex-direction: column;
    gap: 0.1rem;
  }

  .progress-timeline__topline time {
    text-align: left;
  }
}
</style>
