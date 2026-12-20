<script setup lang="ts">
import type { OrderFilter } from '../utils/filters';

const props = withDefaults(
  defineProps<{
    total: number;
    pending: number;
    inProgress: number;
    completed: number;
    overdue: number;
    dueSoon: number;
    loading?: boolean;
    activeFilter?: OrderFilter;
  }>(),
  { loading: false, activeFilter: 'all' },
);

const emit = defineEmits<{ 'update:filter': [filter: OrderFilter] }>();

function selectFilter(filter: OrderFilter): void {
  emit('update:filter', props.activeFilter === filter && filter !== 'all' ? 'all' : filter);
}
</script>

<template>
  <section class="summary" aria-labelledby="summary-heading">
    <h2 id="summary-heading" class="sr-only">Order summary</h2>
    <p v-if="loading" class="sr-only" role="status">Loading order summary…</p>

    <div v-if="loading" class="summary__grid" aria-hidden="true">
      <div v-for="n in 6" :key="n" class="summary__card summary__card--loading">
        <span class="skeleton summary__skeleton-label"></span>
        <span class="skeleton summary__skeleton-value"></span>
      </div>
    </div>

    <div v-else class="summary__grid" role="group" aria-label="Filter orders by summary">
      <button
        type="button"
        class="summary__card summary__card--overdue"
        :class="{ 'summary__card--active': overdue > 0 }"
        :aria-pressed="activeFilter === 'overdue' ? 'true' : 'false'"
        @click="selectFilter('overdue')"
      >
        <span class="summary__label">
          <svg class="summary__icon" viewBox="0 0 16 16" aria-hidden="true">
            <path
              d="M8 1.9 14.4 12.9H1.6L8 1.9Z"
              fill="none"
              stroke="currentColor"
              stroke-width="1.4"
              stroke-linejoin="round"
            />
            <path d="M8 6v3.4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" />
            <circle cx="8" cy="11.2" r="0.85" fill="currentColor" />
          </svg>
          Overdue
        </span>
        <span class="summary__value" :class="{ 'summary__value--zero': overdue === 0 }">
          {{ overdue }}
        </span>
      </button>

      <button
        type="button"
        class="summary__card summary__card--due-soon"
        :class="{ 'summary__card--active': dueSoon > 0 }"
        :aria-pressed="activeFilter === 'due-soon' ? 'true' : 'false'"
        @click="selectFilter('due-soon')"
      >
        <span class="summary__label">
          <svg class="summary__icon" viewBox="0 0 16 16" aria-hidden="true">
            <circle cx="8" cy="8" r="6.2" fill="none" stroke="currentColor" stroke-width="1.4" />
            <path
              d="M8 4.7V8l2.2 1.4"
              fill="none"
              stroke="currentColor"
              stroke-width="1.4"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
          </svg>
          Due within 7 days
        </span>
        <span class="summary__value" :class="{ 'summary__value--zero': dueSoon === 0 }">
          {{ dueSoon }}
        </span>
      </button>

      <button
        type="button"
        class="summary__card summary__card--pending"
        :aria-pressed="activeFilter === 'pending' ? 'true' : 'false'"
        @click="selectFilter('pending')"
      >
        <span class="summary__label">
          <span class="summary__led summary__led--pending" aria-hidden="true"></span>
          Pending
        </span>
        <span class="summary__value">{{ pending }}</span>
      </button>

      <button
        type="button"
        class="summary__card summary__card--in-progress"
        :aria-pressed="activeFilter === 'in-progress' ? 'true' : 'false'"
        @click="selectFilter('in-progress')"
      >
        <span class="summary__label">
          <span class="summary__led summary__led--in-progress" aria-hidden="true"></span>
          In Progress
        </span>
        <span class="summary__value">{{ inProgress }}</span>
      </button>

      <button
        type="button"
        class="summary__card summary__card--completed"
        :aria-pressed="activeFilter === 'completed' ? 'true' : 'false'"
        @click="selectFilter('completed')"
      >
        <span class="summary__label">
          <span class="summary__led summary__led--completed" aria-hidden="true"></span>
          Completed
        </span>
        <span class="summary__value">{{ completed }}</span>
      </button>

      <button
        type="button"
        class="summary__card summary__card--total"
        :aria-pressed="activeFilter === 'all' ? 'true' : 'false'"
        @click="selectFilter('all')"
      >
        <span class="summary__label">Total orders</span>
        <span class="summary__value">{{ total }}</span>
      </button>
    </div>
  </section>
</template>

<style scoped>
.summary {
  margin-bottom: var(--space-8);
}

.summary__grid {
  display: grid;
  grid-template-columns: 1.15fr 1.15fr repeat(4, minmax(0, 1fr));
  gap: var(--space-3);
}

.summary__card {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  min-width: 0;
  padding: 0.9rem 1rem;
  border: var(--border-width) solid var(--color-border);
  border-top-width: 2px;
  border-radius: var(--radius-md);
  background-color: var(--color-surface);
  background-image: var(--surface-sheen);
  box-shadow: var(--shadow-card);
  color: var(--color-text);
  text-align: left;
  transition:
    background-color var(--duration-fast) ease,
    box-shadow var(--duration-fast) ease,
    transform var(--duration-fast) ease;
}

button.summary__card {
  cursor: pointer;
}

button.summary__card:hover {
  background-color: var(--color-surface-hover);
}

button.summary__card:active {
  box-shadow: 2px 2px 0 var(--color-border);
  transform: translate(1px, 1px);
}

button.summary__card[aria-pressed='true'] {
  background-color: var(--color-bg-elevated);
  box-shadow:
    inset 0 0 0 2px var(--color-text),
    2px 2px 0 var(--color-border);
  transform: translate(1px, 1px);
}

.summary__card--pending {
  border-top-color: var(--color-pending-border);
}

.summary__card--in-progress {
  border-top-color: var(--color-accent);
}

.summary__card--completed {
  border-top-color: var(--color-success);
}

.summary__card--overdue.summary__card--active {
  border-top-color: var(--color-danger);
}

.summary__card--due-soon.summary__card--active {
  border-top-color: var(--color-warning-border);
}

.summary__label {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  min-height: 2.1em;
  color: var(--color-text-muted);
  font-size: var(--text-sm);
  font-weight: 500;
  line-height: 1.3;
}

.summary__led {
  flex: none;
  width: 0.5rem;
  height: 0.5rem;
  border-radius: 50%;
}

.summary__led--pending {
  border: 2px solid var(--color-pending-text);
  background: transparent;
}

.summary__led--in-progress {
  background: var(--color-accent);
}

.summary__led--completed {
  background: var(--color-success);
}

.summary__icon {
  flex: none;
  width: 0.95rem;
  height: 0.95rem;
  color: var(--color-text-muted);
}

.summary__card--overdue.summary__card--active .summary__icon,
.summary__card--overdue.summary__card--active .summary__value {
  color: var(--color-danger-text);
}

.summary__card--due-soon.summary__card--active .summary__icon,
.summary__card--due-soon.summary__card--active .summary__value {
  color: var(--color-warning-text);
}

.summary__value {
  font-family: var(--font-display);
  font-size: 1.65rem;
  font-weight: 600;
  line-height: 1.05;
  font-variant-numeric: tabular-nums;
  color: var(--color-text);
}

.summary__value--zero {
  color: var(--color-text-muted);
}

.summary__skeleton-label {
  width: 70%;
  height: 0.85rem;
  margin-top: 0.3rem;
}

.summary__skeleton-value {
  width: 2.5rem;
  height: 1.5rem;
}

@media (max-width: 1080px) {
  .summary__grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}

@media (max-width: 720px) {
  .summary {
    margin-bottom: var(--space-4);
  }

  .summary__grid {
    display: flex;
    gap: var(--space-2);
    padding: 0 5px 6px 0;
    overflow-x: auto;
    scroll-snap-type: x proximity;
    scrollbar-color: var(--color-border) transparent;
    scrollbar-width: thin;
    -webkit-overflow-scrolling: touch;
  }

  .summary__grid::-webkit-scrollbar {
    height: 6px;
  }

  .summary__grid::-webkit-scrollbar-thumb {
    background: var(--color-border);
  }

  .summary__grid::-webkit-scrollbar-track {
    background: var(--color-surface);
  }

  .summary__card {
    flex: 0 0 9.5rem;
    padding: 0.65rem 0.75rem;
    box-shadow: 3px 3px 0 var(--color-border);
    scroll-snap-align: start;
  }

  .summary__label {
    min-height: 1.7em;
    font-size: var(--text-xs);
  }

  .summary__value {
    font-size: 1.45rem;
  }
}
</style>
