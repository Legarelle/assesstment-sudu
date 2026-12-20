<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue';
import { useOrdersStore } from '../stores/orders';
import type { Order } from '../types/order';

const props = defineProps<{ order: Order | null }>();

const emit = defineEmits<{
  'update:open': [value: boolean];
  dropped: [orderId: string];
}>();

const store = useOrdersStore();
const dialogRef = ref<HTMLDialogElement | null>(null);
const cancelButton = ref<HTMLButtonElement | null>(null);
const isDropping = ref(false);
const formError = ref('');

const isOpen = computed(() => props.order !== null);

function requestClose(): void {
  if (isDropping.value) return;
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
  if (!order || isDropping.value) return;
  isDropping.value = true;
  formError.value = '';
  const outcome = await store.dropOrder(order.id);
  isDropping.value = false;

  if (outcome.ok) {
    emit('dropped', order.id);
    emit('update:open', false);
    return;
  }
  if (outcome.unauthorized) {
    emit('update:open', false);
    return;
  }
  formError.value = outcome.message;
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
      isDropping.value = false;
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
    class="drop-dialog"
    aria-labelledby="drop-order-title"
    aria-describedby="drop-order-description"
    aria-modal="true"
    @cancel.prevent="requestClose"
    @close="handleNativeClose"
    @click="handleBackdropClick"
    @keydown="handleDialogKeydown"
  >
    <div v-if="isOpen && order" class="drop-panel">
      <header class="drop-panel__header">
        <span class="drop-panel__badge" aria-hidden="true">
          <svg viewBox="0 0 20 20" fill="none">
            <path
              d="M10 2.6 18.2 16.4H1.8L10 2.6Z"
              stroke="currentColor"
              stroke-width="1.7"
              stroke-linejoin="round"
            />
            <path d="M10 7.4v4.2" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" />
            <circle cx="10" cy="14" r="1" fill="currentColor" />
          </svg>
        </span>
        <div>
          <h2 id="drop-order-title" class="drop-panel__title">Drop {{ order.id }} to history?</h2>
          <p id="drop-order-description" class="drop-panel__description">
            <strong>{{ order.productName }}</strong> leaves the order queue immediately and moves
            to Order history. It stays recorded there with who dropped it, but it can no longer be
            started, completed, or restored.
          </p>
        </div>
      </header>

      <p v-if="formError" class="drop-panel__error" role="alert">{{ formError }}</p>

      <footer class="drop-panel__footer">
        <button
          ref="cancelButton"
          type="button"
          class="btn btn--ghost"
          :disabled="isDropping"
          @click="requestClose"
        >
          Keep in queue
        </button>
        <button
          type="button"
          class="btn btn--danger-solid"
          :disabled="isDropping"
          :aria-busy="isDropping ? 'true' : undefined"
          @click="handleConfirm"
        >
          <span v-if="isDropping" class="spinner" aria-hidden="true"></span>
          {{ isDropping ? 'Dropping…' : 'Drop to history' }}
        </button>
      </footer>
    </div>
  </dialog>
</template>

<style scoped>
.drop-dialog {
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

.drop-dialog::backdrop {
  background: var(--color-backdrop);
  backdrop-filter: blur(3px);
}

.drop-dialog[open] {
  animation: drop-dialog-in var(--duration-base) var(--ease-out);
}

@keyframes drop-dialog-in {
  from {
    opacity: 0;
    transform: translateY(8px) scale(0.985);
  }
  to {
    opacity: 1;
    transform: translateY(0) scale(1);
  }
}

.drop-panel {
  display: flex;
  flex-direction: column;
  gap: var(--space-5);
  padding: var(--space-6);
  background: var(--color-surface-raised);
}

.drop-panel__header {
  display: flex;
  align-items: flex-start;
  gap: var(--space-4);
}

.drop-panel__badge {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  border: var(--border-width) solid var(--color-danger-border);
  border-radius: var(--radius-sm);
  background: var(--color-danger-soft);
  color: var(--color-danger-text);
}

.drop-panel__badge svg {
  width: 1.35rem;
  height: 1.35rem;
}

.drop-panel__title {
  font-size: var(--text-2xl);
}

.drop-panel__description {
  margin-top: var(--space-2);
  color: var(--color-text-muted);
  font-size: var(--text-base);
}

.drop-panel__description strong {
  color: var(--color-text);
  font-weight: 600;
  overflow-wrap: anywhere;
}

.drop-panel__error {
  padding: 0.7rem 0.85rem;
  border: var(--border-width) solid var(--color-danger-border);
  border-radius: var(--radius-sm);
  background: var(--color-danger-soft);
  color: var(--color-danger-text);
  font-size: var(--text-base);
  font-weight: 500;
}

.drop-panel__footer {
  display: flex;
  justify-content: flex-end;
  gap: var(--space-3);
  padding-top: var(--space-4);
  border-top: var(--border-width) solid var(--color-border);
}

.drop-panel__footer .btn {
  min-height: 44px;
}

@media (max-width: 480px) {
  .drop-panel {
    padding: var(--space-5);
  }

  .drop-panel__header {
    flex-direction: column;
  }

  .drop-panel__footer {
    flex-direction: column-reverse;
  }

  .drop-panel__footer .btn {
    width: 100%;
  }
}
</style>
