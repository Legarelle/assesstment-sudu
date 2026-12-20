<script setup lang="ts">
import { computed } from 'vue';
import type { OrderStatus } from '../types/order';

const props = defineProps<{ status: OrderStatus }>();

const modifier = computed(() =>
  props.status === 'In Progress' ? 'in-progress' : props.status.toLowerCase(),
);
</script>

<template>
  <span class="status-pill" :class="`status-pill--${modifier}`">
    <span class="status-pill__led" aria-hidden="true"></span>
    <span class="status-pill__label">{{ status }}</span>
  </span>
</template>

<style scoped>
.status-pill {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  padding: 0.3rem 0.65rem;
  border: var(--border-width) solid transparent;
  border-radius: var(--radius-pill);
  font-size: var(--text-sm);
  font-weight: 600;
  line-height: 1.2;
  white-space: nowrap;
}

.status-pill__led {
  flex: none;
  width: 0.5rem;
  height: 0.5rem;
  border-radius: 50%;
}

.status-pill--pending {
  border-color: var(--color-pending-border);
  background: var(--color-pending-bg);
  color: var(--color-pending-text);
}

.status-pill--pending .status-pill__led {
  border: 2px solid var(--color-pending-text);
  background: transparent;
}

.status-pill--in-progress {
  border-color: var(--color-accent);
  background: var(--color-accent);
  color: var(--color-accent-ink);
}

.status-pill--in-progress .status-pill__led {
  background: var(--color-accent-ink);
  animation: led-pulse 2.6s ease-out infinite;
}

.status-pill--completed {
  border-color: var(--color-success-border);
  background: var(--color-success-soft);
  color: var(--color-success-text);
}

.status-pill--completed .status-pill__led {
  background: var(--color-success);
}

@keyframes led-pulse {
  0% {
    box-shadow: 0 0 0 0 color-mix(in srgb, var(--color-accent-ink) 45%, transparent);
  }
  70%,
  100% {
    box-shadow: 0 0 0 5px color-mix(in srgb, var(--color-accent-ink) 0%, transparent);
  }
}
</style>
