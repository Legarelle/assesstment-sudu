<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue';
import { ApiError } from '../api/client';
import { fetchOrderDocument } from '../api/orders';
import { useOrdersStore } from '../stores/orders';
import type { Order } from '../types/order';
import {
  DOCUMENT_ACCEPT,
  formatFileSize,
  normalizeDocumentFile,
  validateDocumentFile,
} from '../utils/documents';

const props = defineProps<{ order: Order | null }>();

const emit = defineEmits<{
  'update:open': [value: boolean];
  updated: [order: Order];
}>();

const store = useOrdersStore();
const dialogRef = ref<HTMLDialogElement | null>(null);
const fileInput = ref<HTMLInputElement | null>(null);
const closeButton = ref<HTMLButtonElement | null>(null);
const blobUrl = ref('');
const loadError = ref('');
const actionError = ref('');
const isLoading = ref(false);
const isUploading = ref(false);
const isRemoving = ref(false);
const confirmRemove = ref(false);
let loadAbort: AbortController | null = null;
let loadSeq = 0;

const isOpen = computed(() => props.order !== null);
const attachment = computed(() => props.order?.attachment ?? null);
const isReadOnly = computed(() => props.order !== null && props.order.droppedAt !== null);
const isImage = computed(() => attachment.value?.mimeType.startsWith('image/') ?? false);
const isPdf = computed(() => attachment.value?.mimeType === 'application/pdf');
const isBusy = computed(() => isLoading.value || isUploading.value || isRemoving.value);

function revokeBlobUrl(): void {
  if (!blobUrl.value) return;
  URL.revokeObjectURL(blobUrl.value);
  blobUrl.value = '';
}

function cancelLoad(): void {
  loadAbort?.abort();
  loadAbort = null;
  loadSeq += 1;
}

async function loadDocument(order: Order): Promise<void> {
  revokeBlobUrl();
  cancelLoad();
  loadError.value = '';
  actionError.value = '';
  confirmRemove.value = false;

  if (!order.attachment) {
    isLoading.value = false;
    return;
  }

  const sequence = ++loadSeq;
  const controller = new AbortController();
  loadAbort = controller;
  isLoading.value = true;
  try {
    const blob = await fetchOrderDocument(order.id, controller.signal);
    if (sequence !== loadSeq) return;
    blobUrl.value = URL.createObjectURL(blob);
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') return;
    if (sequence !== loadSeq) return;
    loadError.value =
      error instanceof ApiError ? error.message : 'Unable to load the document. Please try again.';
  } finally {
    if (sequence === loadSeq) {
      isLoading.value = false;
      loadAbort = null;
    }
  }
}

function requestClose(): void {
  if (isUploading.value || isRemoving.value) return;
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
  if (event.key === 'Escape') {
    event.preventDefault();
    requestClose();
    return;
  }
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

function openFilePicker(): void {
  if (isBusy.value || isReadOnly.value) return;
  fileInput.value?.click();
}

async function handleFileChange(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement;
  const rawFile = input.files?.[0];
  input.value = '';
  const order = props.order;
  if (!rawFile || !order || isBusy.value || isReadOnly.value) return;

  actionError.value = '';
  const file = normalizeDocumentFile(rawFile);
  const validationError = validateDocumentFile(file);
  if (validationError) {
    actionError.value = validationError;
    return;
  }

  isUploading.value = true;
  try {
    const outcome = await store.attachDocument(order.id, file);
    if (outcome.ok) {
      confirmRemove.value = false;
      emit('updated', outcome.order);
      return;
    }
    if (outcome.unauthorized) {
      emit('update:open', false);
      return;
    }
    actionError.value = outcome.message;
  } finally {
    isUploading.value = false;
  }
}

function askRemove(): void {
  actionError.value = '';
  confirmRemove.value = true;
}

function cancelRemove(): void {
  confirmRemove.value = false;
}

async function handleRemove(): Promise<void> {
  const order = props.order;
  if (!order || isBusy.value || isReadOnly.value) return;
  isRemoving.value = true;
  actionError.value = '';
  try {
    const outcome = await store.removeDocument(order.id);
    if (outcome.ok) {
      confirmRemove.value = false;
      revokeBlobUrl();
      emit('updated', outcome.order);
      return;
    }
    if (outcome.unauthorized) {
      emit('update:open', false);
      return;
    }
    actionError.value = outcome.message;
  } finally {
    isRemoving.value = false;
  }
}

watch(
  () => props.order,
  async (order) => {
    await nextTick();
    const dialog = dialogRef.value;
    if (!dialog) return;
    if (order) {
      isUploading.value = false;
      isRemoving.value = false;
      confirmRemove.value = false;
      if (typeof dialog.showModal === 'function') {
        if (!dialog.open) dialog.showModal();
      } else {
        dialog.setAttribute('open', '');
      }
      void loadDocument(order);
      await nextTick();
      closeButton.value?.focus();
    } else if (dialog.open) {
      dialog.close();
      cancelLoad();
      revokeBlobUrl();
    }
  },
  { immediate: true },
);

onBeforeUnmount(() => {
  cancelLoad();
  revokeBlobUrl();
});
</script>

<template>
  <dialog
    ref="dialogRef"
    class="document-dialog"
    aria-labelledby="document-dialog-title"
    aria-modal="true"
    @cancel.prevent="requestClose"
    @close="handleNativeClose"
    @click="handleBackdropClick"
    @keydown="handleDialogKeydown"
  >
    <div v-if="isOpen && order" class="document-panel">
      <header class="document-panel__header">
        <div class="document-panel__heading">
          <p class="document-panel__eyebrow">Order {{ order.id }} · {{ order.productName }}</p>
          <h2 id="document-dialog-title" class="document-panel__title">
            {{ attachment ? 'Reference document' : 'Attach a document' }}
          </h2>
        </div>
        <button
          ref="closeButton"
          type="button"
          class="btn btn--ghost btn--icon document-panel__close"
          aria-label="Close document popup"
          :disabled="isUploading || isRemoving"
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

      <template v-if="attachment">
        <div class="document-panel__meta">
          <span class="document-panel__file-icon" aria-hidden="true">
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
          <div class="document-panel__file-info">
            <p class="document-panel__file-name" :title="attachment.fileName">
              {{ attachment.fileName }}
            </p>
            <p class="document-panel__file-details">
              {{ formatFileSize(attachment.sizeBytes) }} · {{ isPdf ? 'PDF' : 'Image' }}
              <span v-if="isReadOnly"> · Dropped order (read-only)</span>
            </p>
          </div>
        </div>

        <div class="document-panel__viewer" :aria-busy="isLoading ? 'true' : undefined">
          <p v-if="isLoading" class="document-panel__state" role="status">
            <span class="spinner" aria-hidden="true"></span>
            Loading document…
          </p>
          <div
            v-else-if="loadError"
            class="document-panel__state document-panel__state--error"
            role="alert"
          >
            <p>{{ loadError }}</p>
            <button type="button" class="btn btn--secondary btn--sm" @click="loadDocument(order)">
              Try again
            </button>
          </div>
          <img
            v-else-if="blobUrl && isImage"
            class="document-panel__image"
            :src="blobUrl"
            :alt="`Preview of ${attachment.fileName}`"
          />
          <iframe
            v-else-if="blobUrl && isPdf"
            class="document-panel__frame"
            :src="blobUrl"
            :title="`PDF preview of ${attachment.fileName}`"
          ></iframe>
        </div>

        <p v-if="actionError" class="document-panel__error" role="alert">{{ actionError }}</p>

        <div
          v-if="confirmRemove && !isReadOnly"
          class="document-panel__confirm"
          role="alertdialog"
          aria-labelledby="remove-document-title"
        >
          <p id="remove-document-title" class="document-panel__confirm-title">
            Remove this document from {{ order.id }}?
          </p>
          <div class="document-panel__confirm-actions">
            <button
              type="button"
              class="btn btn--ghost btn--sm"
              :disabled="isRemoving"
              @click="cancelRemove"
            >
              Keep document
            </button>
            <button
              type="button"
              class="btn btn--danger-solid btn--sm"
              :disabled="isRemoving"
              :aria-busy="isRemoving ? 'true' : undefined"
              @click="handleRemove"
            >
              <span v-if="isRemoving" class="spinner" aria-hidden="true"></span>
              {{ isRemoving ? 'Removing…' : 'Remove document' }}
            </button>
          </div>
        </div>

        <footer class="document-panel__footer">
          <div class="document-panel__footer-actions">
            <a
              v-if="blobUrl"
              class="btn btn--secondary btn--sm"
              :href="blobUrl"
              target="_blank"
              rel="noopener"
            >
              Open in new tab
            </a>
            <a
              v-if="blobUrl"
              class="btn btn--ghost btn--sm"
              :href="blobUrl"
              :download="attachment.fileName"
            >
              Download
            </a>
          </div>
          <div v-if="!isReadOnly && !confirmRemove" class="document-panel__footer-actions">
            <button
              type="button"
              class="btn btn--danger btn--sm"
              :disabled="isBusy"
              @click="askRemove"
            >
              Remove
            </button>
            <button
              type="button"
              class="btn btn--secondary btn--sm"
              :disabled="isBusy"
              @click="openFilePicker"
            >
              <span v-if="isUploading" class="spinner" aria-hidden="true"></span>
              {{ isUploading ? 'Replacing…' : 'Replace file' }}
            </button>
          </div>
          <button
            v-else-if="isReadOnly"
            type="button"
            class="btn btn--ghost btn--sm"
            :disabled="isUploading || isRemoving"
            @click="requestClose"
          >
            Close
          </button>
        </footer>
      </template>

      <template v-else>
        <div class="document-panel__empty">
          <span class="document-panel__empty-icon" aria-hidden="true">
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
                d="M10 13h4M12 11v4"
                fill="none"
                stroke="currentColor"
                stroke-width="1.7"
                stroke-linecap="round"
              />
            </svg>
          </span>
          <p class="document-panel__empty-title">No document attached to {{ order.id }}</p>
          <p class="document-panel__empty-text">
            Add a PDF or image up to 10 MB so the team can open it from the order queue.
          </p>
          <button
            v-if="!isReadOnly"
            type="button"
            class="btn btn--secondary"
            :disabled="isBusy"
            @click="openFilePicker"
          >
            <span v-if="isUploading" class="spinner" aria-hidden="true"></span>
            {{ isUploading ? 'Uploading…' : 'Choose file' }}
          </button>
        </div>

        <p v-if="actionError" class="document-panel__error" role="alert">{{ actionError }}</p>

        <footer class="document-panel__footer">
          <button
            type="button"
            class="btn btn--ghost btn--sm"
            :disabled="isUploading || isRemoving"
            @click="requestClose"
          >
            Close
          </button>
        </footer>
      </template>

      <input
        ref="fileInput"
        type="file"
        :accept="DOCUMENT_ACCEPT"
        :disabled="isBusy || isReadOnly"
        hidden
        @change="handleFileChange"
      />
    </div>
  </dialog>
</template>

<style scoped>
.document-dialog {
  width: min(920px, calc(100vw - 2rem));
  max-height: min(94vh, 920px);
  padding: 0;
  overflow-y: auto;
  border: var(--border-width) solid var(--color-border-strong);
  border-radius: var(--radius-lg);
  background: var(--color-surface-raised);
  color: var(--color-text);
  box-shadow: var(--shadow-dialog);
}

.document-dialog::backdrop {
  background: var(--color-backdrop);
  backdrop-filter: blur(3px);
}

.document-dialog[open] {
  animation: document-dialog-in var(--duration-base) var(--ease-out);
}

@keyframes document-dialog-in {
  from {
    opacity: 0;
    transform: translateY(8px) scale(0.985);
  }
  to {
    opacity: 1;
    transform: translateY(0) scale(1);
  }
}

.document-panel {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
  padding: var(--space-5);
  border-top: 3px solid var(--color-accent);
  background: var(--color-surface-raised);
}

.document-panel__header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-4);
}

.document-panel__heading {
  min-width: 0;
}

.document-panel__eyebrow {
  margin-bottom: var(--space-1);
  color: var(--color-amber-text);
  font-size: var(--text-xs);
  font-weight: 600;
  letter-spacing: var(--tracking-wider);
  text-transform: uppercase;
  overflow-wrap: anywhere;
}

.document-panel__title {
  font-size: var(--text-2xl);
}

.document-panel__close {
  flex: none;
  margin-top: -0.25rem;
  margin-right: -0.25rem;
}

.document-panel__meta {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  padding: var(--space-2) var(--space-3);
  border: var(--border-width) solid var(--color-border-strong);
  background: var(--color-surface);
}

.document-panel__file-icon {
  display: grid;
  flex: none;
  place-items: center;
  width: 2.25rem;
  height: 2.25rem;
  border: var(--border-width) solid var(--color-border-strong);
  background: var(--color-bg-elevated);
  color: var(--color-text);
}

.document-panel__file-icon svg {
  width: 1.25rem;
  height: 1.25rem;
}

.document-panel__file-info {
  min-width: 0;
}

.document-panel__file-name {
  overflow: hidden;
  font-size: var(--text-base);
  font-weight: 700;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.document-panel__file-details {
  color: var(--color-text-muted);
  font-size: var(--text-xs);
  font-variant-numeric: tabular-nums;
}

.document-panel__viewer {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 260px;
  padding: var(--space-2);
  border: var(--border-width) solid var(--color-border-strong);
  background: var(--color-surface);
}

.document-panel__state {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-3);
  color: var(--color-text-muted);
  font-size: var(--text-base);
}

.document-panel__state--error {
  color: var(--color-danger-text);
  font-weight: 500;
  text-align: center;
}

.document-panel__image {
  display: block;
  max-width: 100%;
  max-height: min(60vh, 560px);
  object-fit: contain;
}

.document-panel__frame {
  display: block;
  width: 100%;
  height: min(60vh, 560px);
  border: 0;
  background: var(--color-surface);
}

.document-panel__error {
  padding: 0.7rem 0.85rem;
  border: var(--border-width) solid var(--color-danger-border);
  border-radius: var(--radius-sm);
  background: var(--color-danger-soft);
  color: var(--color-danger-text);
  font-size: var(--text-sm);
  font-weight: 500;
}

.document-panel__confirm {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: var(--space-3);
  padding: var(--space-3);
  border: var(--border-width) solid var(--color-danger-border);
  background: var(--color-danger-soft);
}

.document-panel__confirm-title {
  color: var(--color-danger-text);
  font-size: var(--text-sm);
  font-weight: 700;
}

.document-panel__confirm-actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}

.document-panel__footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: var(--space-3);
  padding-top: var(--space-3);
  border-top: var(--border-width) solid var(--color-border);
}

.document-panel__footer-actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}

.document-panel__footer .btn {
  min-height: 40px;
}

.document-panel__empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-3);
  padding: var(--space-8) var(--space-5);
  border: var(--border-width) dashed var(--color-border-strong);
  background: var(--color-surface);
  text-align: center;
}

.document-panel__empty-icon {
  display: grid;
  place-items: center;
  width: 3rem;
  height: 3rem;
  border: var(--border-width) solid var(--color-border-strong);
  background: var(--color-bg-elevated);
}

.document-panel__empty-icon svg {
  width: 1.6rem;
  height: 1.6rem;
}

.document-panel__empty-title {
  font-size: var(--text-lg);
  font-weight: 700;
}

.document-panel__empty-text {
  max-width: 34ch;
  color: var(--color-text-muted);
  font-size: var(--text-sm);
  line-height: 1.45;
}

@media (max-width: 560px) {
  .document-panel {
    padding: var(--space-4);
  }

  .document-panel__footer {
    align-items: stretch;
    flex-direction: column;
  }

  .document-panel__footer-actions {
    width: 100%;
  }

  .document-panel__footer-actions .btn,
  .document-panel__footer > .btn {
    flex: 1;
    min-height: 44px;
  }

  .document-panel__frame {
    height: min(52vh, 420px);
  }
}
</style>
