<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue';
import { useOrdersStore } from '../stores/orders';
import type { Order } from '../types/order';

const props = defineProps<{ order: Order | null }>();

const emit = defineEmits<{
  'update:open': [value: boolean];
  completed: [orderId: string];
}>();

const store = useOrdersStore();
const dialogRef = ref<HTMLDialogElement | null>(null);
const cancelButton = ref<HTMLButtonElement | null>(null);
const isCompleting = ref(false);
const formError = ref('');

const isOpen = computed(() => props.order !== null);

function requestClose(): void {
  if (isCompleting.value) return;
  emit('update:open', false);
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

async function handleConfirm(): Promise<void> {
  const order = props.order;
  if (!order || isCompleting.value) return;
  isCompleting.value = true;
  formError.value = '';
  const completed = await store.advanceStatus(order.id, 'Completed');
  isCompleting.value = false;

  if (completed) {
    emit('completed', order.id);
    emit('update:open', false);
    return;
  }
  if (!store.actionError) {
    emit('update:open', false);
    return;
  }
  formError.value = store.actionError;
  await nextTick();
  cancelButton.value?.focus();
}

watch(
  () => props.order,
  async (order) => {
    await nextTick();
    const dialog = dialogRef.value;
    if (!dialog) return;
    if (order) {
      formError.value = '';
      isCompleting.value = false;
      if (typeof dialog.showModal === 'function') {
        if (!dialog.open) dialog.showModal();
      } else {
        dialog.setAttribute('open', '');
      }
      await nextTick();
      cancelButton.value?.focus();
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
    class="complete-dialog"
    aria-labelledby="complete-order-title"
    aria-describedby="complete-order-description"
    aria-modal="true"
    @cancel.prevent="requestClose"
    @close="handleNativeClose"
    @click="handleBackdropClick"
    @keydown="handleDialogKeydown"
  >
    <div v-if="isOpen && order" class="complete-panel">
      <header class="complete-panel__header">
        <span class="complete-panel__badge" aria-hidden="true">
          <svg viewBox="0 0 20 20" fill="none">
            <circle cx="10" cy="10" r="7.2" stroke="currentColor" stroke-width="1.7" />
            <path
              d="m6.6 10.2 2.2 2.2 4.6-4.8"
              stroke="currentColor"
              stroke-width="1.8"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
          </svg>
        </span>
        <div>
          <h2 id="complete-order-title" class="complete-panel__title">
            Mark {{ order.id }} completed?
          </h2>
          <p id="complete-order-description" class="complete-panel__description">
            <strong>{{ order.productName }}</strong> will move from In Progress to Completed and be
            recorded with who completed it. Completed orders cannot move back to another status.
          </p>
        </div>
      </header>

      <p v-if="formError" class="complete-panel__error" role="alert">{{ formError }}</p>

      <footer class="complete-panel__footer">
        <button
          ref="cancelButton"
          type="button"
          class="btn btn--ghost"
          :disabled="isCompleting"
          @click="requestClose"
        >
          Keep in progress
        </button>
        <button
          type="button"
          class="btn btn--success"
          :disabled="isCompleting"
          :aria-busy="isCompleting ? 'true' : undefined"
          @click="handleConfirm"
        >
          <span v-if="isCompleting" class="spinner" aria-hidden="true"></span>
          {{ isCompleting ? 'Completing…' : 'Mark completed' }}
        </button>
      </footer>
    </div>
  </dialog>
</template>

<style scoped>
.complete-dialog {
  width: min(520px, calc(100vw - 2rem));
  max-height: min(90vh, 620px);
  padding: 0;
  overflow-y: auto;
  border: var(--border-width) solid var(--color-border-strong);
  border-radius: var(--radius-lg);
  background: var(--color-surface-raised);
  color: var(--color-text);
  box-shadow: var(--shadow-dialog);
}

.complete-dialog::backdrop {
  background: var(--color-backdrop);
  backdrop-filter: blur(3px);
}

.complete-dialog[open] {
  animation: complete-dialog-in var(--duration-base) var(--ease-out);
}

@keyframes complete-dialog-in {
  from {
    opacity: 0;
    transform: translateY(8px) scale(0.985);
  }
  to {
    opacity: 1;
    transform: translateY(0) scale(1);
  }
}

.complete-panel {
  display: flex;
  flex-direction: column;
  gap: var(--space-5);
  padding: var(--space-6);
  background: var(--color-surface-raised);
}

.complete-panel__header {
  display: flex;
  align-items: flex-start;
  gap: var(--space-4);
}

.complete-panel__badge {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  border: var(--border-width) solid var(--color-success-border);
  border-radius: var(--radius-sm);
  background: var(--color-success-soft);
  color: var(--color-success-text);
}

.complete-panel__badge svg {
  width: 1.35rem;
  height: 1.35rem;
}

.complete-panel__title {
  font-size: var(--text-2xl);
}

.complete-panel__description {
  margin-top: var(--space-2);
  color: var(--color-text-muted);
  font-size: var(--text-base);
}

.complete-panel__description strong {
  color: var(--color-text);
  font-weight: 600;
  overflow-wrap: anywhere;
}

.complete-panel__error {
  padding: 0.7rem 0.85rem;
  border: var(--border-width) solid var(--color-danger-border);
  border-radius: var(--radius-sm);
  background: var(--color-danger-soft);
  color: var(--color-danger-text);
  font-size: var(--text-base);
  font-weight: 500;
}

.complete-panel__footer {
  display: flex;
  justify-content: flex-end;
  gap: var(--space-3);
  padding-top: var(--space-4);
  border-top: var(--border-width) solid var(--color-border);
}

.complete-panel__footer .btn {
  min-height: 44px;
}

@media (max-width: 480px) {
  .complete-panel {
    padding: var(--space-5);
  }

  .complete-panel__header {
    flex-direction: column;
  }

  .complete-panel__footer {
    flex-direction: column-reverse;
  }

  .complete-panel__footer .btn {
    width: 100%;
  }
}
</style>
