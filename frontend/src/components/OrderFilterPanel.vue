<script setup lang="ts">
import { computed } from 'vue';
import type { OrderStatus, OrderUnit } from '../types/order';
import {
  parseFilterNumber,
  QUANTITY_OPERATOR_LABELS,
  type AdvancedOrderFilters,
  type QuantityOperator,
} from '../utils/filters';
import { ORDER_UNIT_OPTIONS } from '../utils/orderUnits';
import {
  SORT_FIELD_LABELS,
  SORT_FIELDS,
  type SortDirection,
  type SortField,
  type SortState,
} from '../utils/sorting';

const props = defineProps<{
  filters: AdvancedOrderFilters;
  sort: SortState;
  resultCount: number;
  totalCount: number;
  canReset: boolean;
}>();

const emit = defineEmits<{
  'update:filters': [filters: AdvancedOrderFilters];
  'update:sort': [sort: SortState];
  reset: [];
  close: [];
}>();

function updateFilters(patch: Partial<AdvancedOrderFilters>): void {
  emit('update:filters', { ...props.filters, ...patch });
}

function digitsOnly(value: string, maxLength: number): string {
  return value.replace(/\D/g, '').slice(0, maxLength);
}

const product = computed<string>({
  get: () => props.filters.product,
  set: (value) => updateFilters({ product: value }),
});

const status = computed<string>({
  get: () => props.filters.status,
  set: (value) => updateFilters({ status: value as OrderStatus | 'all' }),
});

const quantityOperator = computed<string>({
  get: () => props.filters.quantityOperator,
  set: (value) => updateFilters({ quantityOperator: value as QuantityOperator }),
});

const quantityValue = computed<string>({
  get: () => props.filters.quantityValue,
  set: (value) => updateFilters({ quantityValue: digitsOnly(String(value), 7) }),
});

const minPriority = computed<string>({
  get: () => props.filters.minPriority,
  set: (value) => {
    const digits = digitsOnly(String(value), 3);
    updateFilters({
      minPriority: digits === '' ? '' : String(Math.min(100, Number(digits))),
    });
  },
});

const sortField = computed<string>({
  get: () => props.sort.field,
  set: (value) =>
    emit('update:sort', { field: value as SortField, direction: props.sort.direction }),
});

const quantityNeedsValue = computed(
  () =>
    props.filters.quantityOperator !== 'any' &&
    parseFilterNumber(props.filters.quantityValue) === null,
);

function isUnitSelected(unit: OrderUnit): boolean {
  return props.filters.units.includes(unit);
}

function toggleUnit(unit: OrderUnit): void {
  const units = props.filters.units.includes(unit)
    ? props.filters.units.filter((item) => item !== unit)
    : ORDER_UNIT_OPTIONS.map((option) => option.value).filter(
        (value) => value === unit || props.filters.units.includes(value),
      );
  updateFilters({ units });
}

function clearUnits(): void {
  if (props.filters.units.length > 0) updateFilters({ units: [] });
}

function setSortDirection(direction: SortDirection): void {
  if (props.sort.direction === direction) return;
  emit('update:sort', { field: props.sort.field, direction });
}

function handleKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape') {
    event.preventDefault();
    event.stopPropagation();
    emit('close');
  }
}
</script>

<template>
  <section
    id="order-tools-panel"
    class="order-panel"
    aria-labelledby="order-tools-panel-title"
    @keydown="handleKeydown"
  >
    <header class="order-panel__header">
      <div class="order-panel__heading">
        <span class="order-panel__badge" aria-hidden="true">
          <svg viewBox="0 0 20 20">
            <path
              d="M3 6h8M14.5 6H17M3 10h3M8.5 10H17M3 14h9M15.5 14H17"
              fill="none"
              stroke="currentColor"
              stroke-width="1.7"
              stroke-linecap="round"
            />
            <circle cx="12.5" cy="6" r="1.7" fill="none" stroke="currentColor" stroke-width="1.6" />
            <circle cx="6.8" cy="10" r="1.7" fill="none" stroke="currentColor" stroke-width="1.6" />
            <circle
              cx="13.5"
              cy="14"
              r="1.7"
              fill="none"
              stroke="currentColor"
              stroke-width="1.6"
            />
          </svg>
        </span>
        <h3 id="order-tools-panel-title" class="order-panel__title">Sort &amp; filter orders</h3>
      </div>
      <div class="order-panel__header-actions">
        <button v-if="canReset" type="button" class="order-panel__reset" @click="emit('reset')">
          Reset all
        </button>
        <button
          type="button"
          class="order-panel__close"
          aria-label="Close sort and filter panel"
          @click="emit('close')"
        >
          <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
            <path
              d="m3.5 3.5 9 9m0-9-9 9"
              stroke="currentColor"
              stroke-width="1.7"
              stroke-linecap="round"
            />
          </svg>
        </button>
      </div>
    </header>

    <div class="order-panel__sort-row">
      <div class="order-panel__field order-panel__field--sort">
        <label class="order-panel__label" for="order-panel-sort-field">Sort by</label>
        <div class="order-panel__select-wrap">
          <select
            id="order-panel-sort-field"
            v-model="sortField"
            class="order-panel__control order-panel__select"
          >
            <option v-for="field in SORT_FIELDS" :key="field" :value="field">
              {{ SORT_FIELD_LABELS[field] }}
            </option>
          </select>
          <svg class="order-panel__chevron" viewBox="0 0 16 16" aria-hidden="true">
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
      </div>

      <div class="order-panel__field">
        <span id="order-panel-direction-label" class="order-panel__label">Direction</span>
        <div class="direction-toggle" role="group" aria-labelledby="order-panel-direction-label">
          <button
            type="button"
            class="direction-toggle__button"
            :class="{ 'is-active': sort.direction === 'asc' }"
            :aria-pressed="sort.direction === 'asc' ? 'true' : 'false'"
            @click="setSortDirection('asc')"
          >
            <svg viewBox="0 0 12 12" aria-hidden="true">
              <path d="M6 2.2 10.2 8H1.8L6 2.2Z" fill="currentColor" />
            </svg>
            Ascending
          </button>
          <button
            type="button"
            class="direction-toggle__button"
            :class="{ 'is-active': sort.direction === 'desc' }"
            :aria-pressed="sort.direction === 'desc' ? 'true' : 'false'"
            @click="setSortDirection('desc')"
          >
            <svg viewBox="0 0 12 12" aria-hidden="true">
              <path d="M6 9.8 1.8 4h8.4L6 9.8Z" fill="currentColor" />
            </svg>
            Descending
          </button>
        </div>
      </div>
    </div>

    <div class="order-panel__grid">
      <div class="order-panel__field">
        <label class="order-panel__label" for="order-panel-product">Product contains</label>
        <input
          id="order-panel-product"
          v-model="product"
          class="order-panel__control"
          type="text"
          autocomplete="off"
          placeholder="e.g. Replacement Parts"
        />
      </div>

      <div class="order-panel__field">
        <label class="order-panel__label" for="order-panel-status">Status</label>
        <div class="order-panel__select-wrap">
          <select
            id="order-panel-status"
            v-model="status"
            class="order-panel__control order-panel__select"
          >
            <option value="all">Any status</option>
            <option value="Pending">Pending</option>
            <option value="In Progress">In Progress</option>
            <option value="Completed">Completed</option>
          </select>
          <svg class="order-panel__chevron" viewBox="0 0 16 16" aria-hidden="true">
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
      </div>

      <div class="order-panel__field">
        <label class="order-panel__label" for="order-panel-priority">Minimum priority</label>
        <div class="order-panel__affix">
          <span class="order-panel__affix-symbol" aria-hidden="true">≥</span>
          <input
            id="order-panel-priority"
            v-model="minPriority"
            class="order-panel__affix-input"
            type="text"
            inputmode="numeric"
            pattern="[0-9]*"
            autocomplete="off"
            placeholder="Any"
            aria-describedby="order-panel-priority-hint"
          />
          <span class="order-panel__affix-suffix" aria-hidden="true">/100</span>
        </div>
        <p id="order-panel-priority-hint" class="order-panel__hint">
          0–100. Completed orders are excluded when set.
        </p>
      </div>

      <div class="order-panel__field">
        <label class="order-panel__label" for="order-panel-quantity-op">Quantity limit</label>
        <div class="order-panel__quantity-row">
          <div class="order-panel__select-wrap order-panel__select-wrap--qty">
            <select
              id="order-panel-quantity-op"
              v-model="quantityOperator"
              class="order-panel__control order-panel__select"
            >
              <option
                v-for="(label, operator) in QUANTITY_OPERATOR_LABELS"
                :key="operator"
                :value="operator"
              >
                {{ label }}
              </option>
            </select>
            <svg class="order-panel__chevron" viewBox="0 0 16 16" aria-hidden="true">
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
          <input
            v-model="quantityValue"
            class="order-panel__control order-panel__control--qty"
            type="text"
            inputmode="numeric"
            pattern="[0-9]*"
            autocomplete="off"
            placeholder="e.g. 100"
            aria-label="Quantity value"
            aria-describedby="order-panel-quantity-hint"
            :disabled="quantityOperator === 'any'"
          />
        </div>
        <p
          v-if="quantityNeedsValue"
          id="order-panel-quantity-hint"
          class="order-panel__hint order-panel__hint--warning"
        >
          Enter a whole number to apply the limit.
        </p>
        <p v-else id="order-panel-quantity-hint" class="order-panel__hint">
          Combine with units below if needed.
        </p>
      </div>
    </div>

    <div class="order-panel__units">
      <div class="order-panel__units-head">
        <span id="order-panel-units-label" class="order-panel__label">Units</span>
        <span class="order-panel__units-note">
          {{ filters.units.length === 0 ? 'Any unit' : `${filters.units.length} selected` }}
        </span>
      </div>
      <div class="unit-chips" role="group" aria-labelledby="order-panel-units-label">
        <button
          type="button"
          class="unit-chip"
          :class="{ 'is-active': filters.units.length === 0 }"
          :aria-pressed="filters.units.length === 0 ? 'true' : 'false'"
          @click="clearUnits"
        >
          Any
        </button>
        <button
          v-for="option in ORDER_UNIT_OPTIONS"
          :key="option.value"
          type="button"
          class="unit-chip"
          :class="{ 'is-active': isUnitSelected(option.value) }"
          :aria-pressed="isUnitSelected(option.value) ? 'true' : 'false'"
          :title="option.label"
          @click="toggleUnit(option.value)"
        >
          {{ option.value }}
        </button>
      </div>
    </div>

    <footer class="order-panel__footer">
      <p class="order-panel__result" aria-live="polite">
        Showing <strong>{{ resultCount }}</strong> of <strong>{{ totalCount }}</strong>
        {{ totalCount === 1 ? 'order' : 'orders' }}
      </p>
    </footer>
  </section>
</template>

<style scoped>
.order-panel {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
  padding: var(--space-4);
  border: var(--border-width) solid var(--color-border-strong);
  background: var(--color-surface);
  box-shadow: 4px 4px 0 var(--color-border);
}

.order-panel__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
}

.order-panel__heading {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  min-width: 0;
}

.order-panel__badge {
  display: grid;
  flex: none;
  place-items: center;
  width: 30px;
  height: 30px;
  border: var(--border-width) solid var(--color-border-strong);
  background: var(--color-bg-elevated);
  color: var(--color-text);
}

.order-panel__badge svg {
  width: 1.1rem;
  height: 1.1rem;
}

.order-panel__title {
  font-family: var(--font-body);
  font-size: var(--text-sm);
  font-weight: 700;
  letter-spacing: var(--tracking-wide);
  text-transform: uppercase;
}

.order-panel__header-actions {
  display: flex;
  flex: none;
  align-items: center;
  gap: var(--space-1);
}

.order-panel__reset {
  min-height: 32px;
  padding: 0.25rem 0.5rem;
  border: var(--border-width) solid transparent;
  background: transparent;
  color: var(--color-text-muted);
  font-family: var(--font-body);
  font-size: var(--text-xs);
  font-weight: 600;
  text-decoration: underline;
  text-underline-offset: 0.16em;
  cursor: pointer;
}

.order-panel__reset:hover {
  border-color: var(--color-border);
  background: var(--color-surface-hover);
  color: var(--color-text);
}

.order-panel__close {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  padding: 0;
  border: var(--border-width) solid transparent;
  background: transparent;
  color: var(--color-text-muted);
  cursor: pointer;
}

.order-panel__close:hover {
  border-color: var(--color-border);
  background: var(--color-surface-hover);
  color: var(--color-text);
}

.order-panel__sort-row {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  gap: var(--space-3) var(--space-4);
  padding-bottom: var(--space-4);
  border-bottom: var(--border-width) solid var(--color-border);
}

.order-panel__field {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  min-width: 0;
}

.order-panel__field--sort {
  flex: 0 1 15rem;
}

.order-panel__label {
  color: var(--color-text-muted);
  font-size: var(--text-xs);
  font-weight: 700;
  letter-spacing: var(--tracking-wide);
  text-transform: uppercase;
}

.order-panel__control {
  width: 100%;
  min-height: 40px;
  padding: 0.45rem 0.65rem;
  border: var(--border-width) solid var(--color-border-strong);
  background: var(--color-bg-elevated);
  color: var(--color-text);
  font-family: var(--font-body);
  font-size: var(--text-sm);
  line-height: 1.3;
  transition:
    border-color var(--duration-fast) ease,
    background-color var(--duration-fast) ease;
}

.order-panel__control::placeholder {
  color: var(--color-text-faint);
}

.order-panel__control:hover:not(:disabled) {
  border-color: var(--color-text-muted);
}

.order-panel__control:focus {
  outline: 2px solid var(--color-focus);
  outline-offset: 2px;
}

.order-panel__control:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.order-panel__select-wrap {
  position: relative;
  display: flex;
  align-items: center;
  min-width: 0;
}

.order-panel__select {
  appearance: none;
  -webkit-appearance: none;
  padding-right: 2rem;
  cursor: pointer;
}

.order-panel__select:disabled {
  cursor: not-allowed;
}

.order-panel__chevron {
  position: absolute;
  top: 50%;
  right: 0.65rem;
  width: 0.85rem;
  height: 0.85rem;
  color: var(--color-text);
  pointer-events: none;
  transform: translateY(-50%);
}

.direction-toggle {
  display: inline-flex;
  border: var(--border-width) solid var(--color-border-strong);
  background: var(--color-bg-elevated);
}

.direction-toggle__button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.35rem;
  min-height: 40px;
  padding: 0 0.7rem;
  border: 0;
  background: transparent;
  color: var(--color-text-muted);
  font-family: var(--font-body);
  font-size: var(--text-xs);
  font-weight: 600;
  letter-spacing: var(--tracking-wide);
  text-transform: uppercase;
  cursor: pointer;
  transition:
    background-color var(--duration-fast) ease,
    color var(--duration-fast) ease;
}

.direction-toggle__button + .direction-toggle__button {
  border-left: var(--border-width) solid var(--color-border-strong);
}

.direction-toggle__button svg {
  width: 0.6rem;
  height: 0.6rem;
}

.direction-toggle__button:hover {
  background: var(--color-surface-hover);
  color: var(--color-text);
}

.direction-toggle__button.is-active,
.direction-toggle__button.is-active:hover {
  background: var(--color-text);
  color: var(--color-bg-elevated);
}

.order-panel__grid {
  display: grid;
  grid-template-columns:
    minmax(0, 1.5fr) minmax(0, 1fr) minmax(0, 1fr)
    minmax(0, 1.7fr);
  align-items: start;
  gap: var(--space-3) var(--space-4);
}

.order-panel__affix {
  display: flex;
  align-items: stretch;
  min-height: 40px;
  border: var(--border-width) solid var(--color-border-strong);
  background: var(--color-bg-elevated);
  transition: border-color var(--duration-fast) ease;
}

.order-panel__affix:hover {
  border-color: var(--color-text-muted);
}

.order-panel__affix:focus-within {
  outline: 2px solid var(--color-focus);
  outline-offset: 2px;
}

.order-panel__affix-symbol,
.order-panel__affix-suffix {
  display: grid;
  flex: none;
  place-items: center;
  padding: 0 0.5rem;
  background: var(--color-surface);
  color: var(--color-text-muted);
  font-family: var(--font-mono);
  font-size: var(--text-xs);
  font-weight: 600;
}

.order-panel__affix-symbol {
  border-right: 1px solid var(--color-border);
}

.order-panel__affix-suffix {
  border-left: 1px solid var(--color-border);
}

.order-panel__affix-input {
  flex: 1;
  min-width: 0;
  min-height: 36px;
  padding: 0 0.55rem;
  border: 0;
  background: transparent;
  color: var(--color-text);
  font-family: var(--font-mono);
  font-size: var(--text-sm);
  font-variant-numeric: tabular-nums;
}

.order-panel__affix-input:focus {
  outline: none;
}

.order-panel__affix-input::placeholder {
  color: var(--color-text-faint);
}

.order-panel__quantity-row {
  display: flex;
  gap: var(--space-2);
  min-width: 0;
}

.order-panel__select-wrap--qty {
  flex: 1 1 9rem;
}

.order-panel__control--qty {
  flex: 0 1 6.5rem;
  min-width: 5rem;
  font-family: var(--font-mono);
  font-variant-numeric: tabular-nums;
}

.order-panel__hint {
  color: var(--color-text-muted);
  font-size: var(--text-xs);
  line-height: 1.35;
}

.order-panel__hint--warning {
  color: var(--color-danger-text);
  font-weight: 600;
}

.order-panel__units {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  padding-top: var(--space-3);
  border-top: var(--border-width) solid var(--color-border);
}

.order-panel__units-head {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: var(--space-2);
}

.order-panel__units-note {
  color: var(--color-text-muted);
  font-size: var(--text-xs);
  font-variant-numeric: tabular-nums;
}

.unit-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
}

.unit-chip {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 2.5rem;
  min-height: 32px;
  padding: 0.15rem 0.5rem;
  border: 1px solid var(--color-border);
  background: var(--color-surface);
  color: var(--color-text);
  font-family: var(--font-mono);
  font-size: var(--text-xs);
  font-weight: 600;
  line-height: 1.2;
  cursor: pointer;
  transition:
    background-color var(--duration-fast) ease,
    border-color var(--duration-fast) ease,
    color var(--duration-fast) ease;
}

.unit-chip:hover {
  border-color: var(--color-border-strong);
  background: var(--color-surface-hover);
}

.unit-chip.is-active,
.unit-chip.is-active:hover {
  border-color: var(--color-border-strong);
  background: var(--color-text);
  color: var(--color-bg-elevated);
}

.order-panel__footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  padding-top: var(--space-3);
  border-top: var(--border-width) solid var(--color-border);
}

.order-panel__result {
  color: var(--color-text-muted);
  font-size: var(--text-xs);
  font-variant-numeric: tabular-nums;
}

.order-panel__result strong {
  color: var(--color-text);
  font-weight: 700;
}

@media (max-width: 1024px) {
  .order-panel__grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 680px) {
  .order-panel {
    gap: var(--space-3);
    padding: var(--space-3);
  }

  .order-panel__sort-row {
    flex-direction: column;
    align-items: stretch;
  }

  .order-panel__field--sort {
    flex: none;
  }

  .direction-toggle {
    width: 100%;
  }

  .direction-toggle__button {
    flex: 1;
    min-height: 44px;
  }

  .order-panel__grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .order-panel__control {
    min-height: 44px;
  }

  .order-panel__affix {
    min-height: 44px;
  }

  .order-panel__affix-input {
    min-height: 40px;
  }

  .order-panel__reset,
  .order-panel__close {
    min-height: 44px;
  }

  .order-panel__close {
    width: 44px;
  }

  .unit-chip {
    min-height: 38px;
  }
}
</style>
