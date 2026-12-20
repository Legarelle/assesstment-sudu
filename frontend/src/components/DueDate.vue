<script setup lang="ts">
import { computed } from 'vue';
import type { OrderStatus } from '../types/order';
import { formatDisplayDate, getDueInfo } from '../utils/calendarDate';

const props = defineProps<{
  dueDate: string;
  status: OrderStatus;
  today: string;
}>();

const info = computed(() => getDueInfo(props.dueDate, props.today, props.status));
const formatted = computed(() => formatDisplayDate(props.dueDate));

const showClockIcon = computed(
  () => info.value.bucket === 'due-today' || info.value.bucket === 'due-soon',
);
</script>

<template>
  <div class="due" :class="`due--${info.bucket}`">
    <time class="due__date" :datetime="dueDate">{{ formatted }}</time>
    <span class="due__hint">
      <svg
        v-if="info.bucket === 'overdue'"
        class="due__icon"
        viewBox="0 0 16 16"
        aria-hidden="true"
      >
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
      <svg v-else-if="showClockIcon" class="due__icon" viewBox="0 0 16 16" aria-hidden="true">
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
      <svg
        v-else-if="info.bucket === 'completed'"
        class="due__icon"
        viewBox="0 0 16 16"
        aria-hidden="true"
      >
        <circle cx="8" cy="8" r="6.2" fill="none" stroke="currentColor" stroke-width="1.4" />
        <path
          d="m5.1 8.2 2 2 3.9-4.2"
          fill="none"
          stroke="currentColor"
          stroke-width="1.5"
          stroke-linecap="round"
          stroke-linejoin="round"
        />
      </svg>
      <span>{{ info.label }}</span>
    </span>
  </div>
</template>

<style scoped>
.due {
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
  min-width: 0;
}

.due__date {
  font-family: var(--font-display);
  font-size: var(--text-md);
  font-weight: 600;
  letter-spacing: 0.01em;
  font-variant-numeric: tabular-nums;
  color: var(--color-text);
  white-space: nowrap;
}

.due__hint {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  font-size: var(--text-sm);
  font-weight: 500;
  color: var(--color-text-muted);
  white-space: nowrap;
}

.due__icon {
  flex: none;
  width: 0.9rem;
  height: 0.9rem;
}

.due--overdue .due__hint {
  color: var(--color-danger-text);
}

.due--due-today .due__hint,
.due--due-soon .due__hint {
  color: var(--color-warning-text);
}

.due--completed .due__hint {
  color: var(--color-success-text);
}
</style>
