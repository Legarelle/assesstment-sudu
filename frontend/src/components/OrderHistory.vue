<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import type { LoadStatus } from '../stores/orders';
import type { Order } from '../types/order';
import { formatActivityTime, orderActivities } from '../utils/activity';
import { formatDisplayDate } from '../utils/calendarDate';
import { formatQuantity } from '../utils/orderUnits';
import ErrorBanner from './ErrorBanner.vue';
import StatusPill from './StatusPill.vue';

const PAGE_SIZE = 8;

const props = withDefaults(
  defineProps<{
    orders?: Order[];
    status?: LoadStatus;
    error?: string | null;
  }>(),
  { orders: () => [], status: 'idle', error: null },
);

const emit = defineEmits<{ retry: []; openDocument: [order: Order] }>();

const isExpanded = ref(false);
const visibleCount = ref(PAGE_SIZE);
const visibleOrders = computed(() => props.orders.slice(0, visibleCount.value));
const hasMore = computed(() => props.orders.length > visibleCount.value);

watch(
  () => props.status,
  (status) => {
    if (status === 'error') isExpanded.value = true;
  },
);

function toggleExpanded(): void {
  isExpanded.value = !isExpanded.value;
  if (!isExpanded.value) visibleCount.value = PAGE_SIZE;
}

function showMore(): void {
  visibleCount.value += PAGE_SIZE;
}

function historyActivities(order: Order) {
  return orderActivities(order).filter((activity) => activity.kind !== 'dropped');
}
</script>

<template>
  <section class="order-history" aria-labelledby="history-heading">
    <div class="order-history__toolbar">
      <div class="order-history__heading-group">
        <h2 id="history-heading" class="order-history__heading" tabindex="-1">Order history</h2>
        <p class="order-history__count">
          {{ orders.length }} {{ orders.length === 1 ? 'order' : 'orders' }} dropped
        </p>
      </div>
      <button
        type="button"
        class="btn btn--ghost btn--sm order-history__toggle"
        :aria-expanded="isExpanded ? 'true' : 'false'"
        aria-controls="history-panel"
        @click="toggleExpanded"
      >
        {{ isExpanded ? 'Hide history' : 'Show history' }}
      </button>
    </div>

    <div v-if="isExpanded" id="history-panel" class="order-history__panel">
      <ErrorBanner
        v-if="status === 'error'"
        title="Order history could not be loaded"
        :message="error ?? 'Unable to load order history. Please try again.'"
        action-label="Try again"
        @action="emit('retry')"
      />

      <div
        v-else-if="status === 'idle' || status === 'loading'"
        class="history-card history-card--loading"
        role="status"
      >
        <div v-for="n in 2" :key="n" class="history-skeleton-row" aria-hidden="true">
          <span class="skeleton skeleton-history skeleton-history--id"></span>
          <span class="skeleton skeleton-history skeleton-history--name"></span>
          <span class="skeleton skeleton-history skeleton-history--pill"></span>
          <span class="skeleton skeleton-history skeleton-history--meta"></span>
        </div>
        <span class="sr-only">Loading order history…</span>
      </div>

      <p v-else-if="orders.length === 0" class="history-empty">
        No orders in history yet. Dropping an order removes it from the queue and keeps its record
        here with who dropped it.
      </p>

      <template v-else>
        <div class="desktop-only">
          <div class="history-card">
            <div class="history-table-scroll">
              <table class="history-table">
                <caption class="sr-only">
                  Dropped production orders
                </caption>
                <thead>
                  <tr>
                    <th scope="col">Order ID</th>
                    <th scope="col">Product</th>
                    <th scope="col" class="cell-num">Quantity</th>
                    <th scope="col">Status</th>
                    <th scope="col">Due date</th>
                    <th scope="col">Dropped</th>
                    <th scope="col">Activity</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="order in visibleOrders" :key="order.id" class="history-row">
                    <td class="history-cell-id">
                      <div class="id-cell">
                        <span class="id-chip">{{ order.id }}</span>
                        <button
                          v-if="order.attachment"
                          type="button"
                          class="doc-button doc-button--attached"
                          :aria-label="`View document for order ${order.id}: ${order.attachment.fileName}`"
                          :title="`View ${order.attachment.fileName}`"
                          @click="emit('openDocument', order)"
                        >
                          <svg viewBox="0 0 24 24" aria-hidden="true">
                            <path
                              d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48"
                              fill="none"
                              stroke="currentColor"
                              stroke-width="1.8"
                              stroke-linecap="round"
                              stroke-linejoin="round"
                            />
                          </svg>
                        </button>
                      </div>
                    </td>
                    <td class="history-product">{{ order.productName }}</td>
                    <td class="cell-num history-qty">
                      {{ formatQuantity(order.quantity, order.unit) }}
                    </td>
                    <td><StatusPill :status="order.status" /></td>
                    <td class="history-date">
                      <time :datetime="order.dueDate">{{ formatDisplayDate(order.dueDate) }}</time>
                    </td>
                    <td>
                      <div class="history-dropped">
                        <span class="history-dropped__actor">{{ order.droppedBy ?? '—' }}</span>
                        <span class="history-dropped__time">{{
                          formatActivityTime(order.droppedAt)
                        }}</span>
                      </div>
                    </td>
                    <td>
                      <ul class="activity-list" :aria-label="`Earlier activity for ${order.id}`">
                        <li
                          v-for="activity in historyActivities(order)"
                          :key="activity.kind"
                          class="activity-list__item"
                        >
                          <span class="activity-list__label">{{ activity.label }}</span>
                          <span class="activity-list__actor">{{ activity.actor }}</span>
                        </li>
                      </ul>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>

        <div class="mobile-only">
          <ul class="history-cards" aria-label="Dropped production orders">
            <li
              v-for="order in visibleOrders"
              :key="order.id"
              class="history-card history-card--item"
            >
              <div class="history-card__top">
                <div class="id-cell">
                  <span class="id-chip">{{ order.id }}</span>
                  <button
                    v-if="order.attachment"
                    type="button"
                    class="doc-button doc-button--attached"
                    :aria-label="`View document for order ${order.id}: ${order.attachment.fileName}`"
                    :title="`View ${order.attachment.fileName}`"
                    @click="emit('openDocument', order)"
                  >
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      <path
                        d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48"
                        fill="none"
                        stroke="currentColor"
                        stroke-width="1.8"
                        stroke-linecap="round"
                        stroke-linejoin="round"
                      />
                    </svg>
                  </button>
                </div>
                <StatusPill :status="order.status" />
              </div>
              <h3 class="history-card__product">{{ order.productName }}</h3>
              <dl class="history-card__meta">
                <div>
                  <dt>Quantity</dt>
                  <dd>{{ formatQuantity(order.quantity, order.unit) }}</dd>
                </div>
                <div>
                  <dt>Due date</dt>
                  <dd class="history-card__date">
                    <time :datetime="order.dueDate">{{ formatDisplayDate(order.dueDate) }}</time>
                  </dd>
                </div>
              </dl>
              <div class="history-card__dropped">
                <span class="history-dropped__label">Dropped by</span>
                <span class="history-dropped__actor">{{ order.droppedBy ?? '—' }}</span>
                <span class="history-dropped__time">{{ formatActivityTime(order.droppedAt) }}</span>
              </div>
              <div class="history-card__activity">
                <span class="history-dropped__label">Activity</span>
                <ul class="activity-list" :aria-label="`Earlier activity for ${order.id}`">
                  <li
                    v-for="activity in historyActivities(order)"
                    :key="activity.kind"
                    class="activity-list__item"
                  >
                    <span class="activity-list__label">{{ activity.label }}</span>
                    <span class="activity-list__actor">{{ activity.actor }}</span>
                  </li>
                </ul>
              </div>
            </li>
          </ul>
        </div>

        <div v-if="hasMore" class="order-history__more">
          <p>Showing {{ visibleOrders.length }} of {{ orders.length }} dropped orders</p>
          <button type="button" class="btn btn--ghost btn--sm" @click="showMore">Show more</button>
        </div>

        <p class="order-history__note">
          Dropped orders leave the queue and stay here as a record. They cannot be changed or
          restored in this version.
        </p>
      </template>
    </div>
  </section>
</template>

<style scoped>
.order-history {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
  margin-top: var(--space-12);
}

.order-history__toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: var(--space-3);
}

.order-history__heading-group {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: var(--space-3);
}

.order-history__heading {
  font-size: var(--text-xl);
}

.order-history__heading:focus {
  outline: none;
}

.order-history__count {
  color: var(--color-text-muted);
  font-size: var(--text-sm);
  font-variant-numeric: tabular-nums;
}

.order-history__toggle {
  flex: none;
}

.order-history__panel {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}

.order-history__more {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: var(--space-3);
  color: var(--color-text-muted);
  font-size: var(--text-sm);
  font-variant-numeric: tabular-nums;
}

.history-card {
  overflow: hidden;
  border: var(--border-width) solid var(--color-border);
  border-radius: var(--radius-lg);
  background: var(--color-surface);
  box-shadow: var(--shadow-card);
}

.history-card--loading {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  padding: var(--space-4);
  box-shadow: none;
}

.history-skeleton-row {
  display: flex;
  align-items: center;
  gap: var(--space-4);
}

.skeleton-history {
  height: 1rem;
}

.skeleton-history--id {
  width: 4.5rem;
}

.skeleton-history--name {
  flex: 1;
  max-width: 16rem;
}

.skeleton-history--pill {
  width: 5.5rem;
  height: 1.5rem;
}

.skeleton-history--meta {
  width: 8rem;
  margin-left: auto;
}

.history-empty {
  padding: var(--space-5);
  border: var(--border-width) dashed var(--color-border-strong);
  background: var(--color-surface);
  color: var(--color-text-muted);
  font-size: var(--text-base);
}

.history-table-scroll {
  overflow-x: auto;
}

.history-table {
  width: 100%;
  min-width: 960px;
  border-collapse: collapse;
  text-align: left;
}

.history-table thead th {
  padding: 0.75rem 1rem;
  border-bottom: var(--border-width) solid var(--color-border);
  background: var(--color-bg-elevated);
  color: var(--color-text-muted);
  font-family: var(--font-body);
  font-size: var(--text-xs);
  font-weight: 600;
  letter-spacing: var(--tracking-wide);
  text-transform: uppercase;
  white-space: nowrap;
}

.history-table tbody td {
  padding: 0.9rem 1rem;
  border-bottom: var(--border-width) solid var(--color-border);
  vertical-align: middle;
  font-size: var(--text-base);
}

.history-table tbody tr:last-child td {
  border-bottom: none;
}

.history-row {
  transition: background-color var(--duration-fast) ease;
}

.history-row:hover {
  background-color: var(--color-surface-hover);
}

.history-cell-id {
  white-space: nowrap;
}

.id-cell {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
}

.doc-button {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 30px;
  height: 30px;
  padding: 0;
  border: 1px solid var(--color-border-strong);
  background: var(--color-accent);
  box-shadow: 2px 2px 0 var(--color-border);
  color: var(--color-accent-ink);
  transition:
    background-color var(--duration-fast) ease,
    transform var(--duration-fast) ease;
}

.doc-button svg {
  width: 1rem;
  height: 1rem;
}

.doc-button:hover {
  background: var(--color-accent-strong);
}

.doc-button:active {
  transform: translateY(1px);
}

.cell-num {
  text-align: right;
}

.history-product {
  max-width: 18rem;
  font-weight: 550;
  color: var(--color-text);
  overflow-wrap: break-word;
}

.history-qty {
  font-family: var(--font-mono);
  font-size: 0.9rem;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.history-date {
  font-family: var(--font-body);
  font-size: var(--text-sm);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.history-dropped {
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
}

.history-dropped__actor {
  color: var(--color-text);
  font-family: var(--font-mono);
  font-size: var(--text-xs);
  font-weight: 600;
  overflow-wrap: anywhere;
}

.history-dropped__time {
  color: var(--color-text-muted);
  font-size: var(--text-xs);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.history-cards {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}

.history-card--item {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  padding: var(--space-4);
}

.history-card__top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: var(--space-2);
}

.history-card__product {
  font-family: var(--font-body);
  font-size: var(--text-lg);
  font-weight: 600;
  letter-spacing: -0.01em;
  line-height: 1.3;
  overflow-wrap: break-word;
  text-transform: none;
}

.history-card__date {
  font-family: var(--font-body);
  font-weight: 600;
}

.history-card__meta {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: var(--space-3);
  padding: var(--space-3) 0;
  border-top: var(--border-width) solid var(--color-border);
  border-bottom: var(--border-width) solid var(--color-border);
}

.history-card__meta dt {
  margin-bottom: 0.2rem;
  color: var(--color-text-muted);
  font-size: var(--text-xs);
  font-weight: 600;
  letter-spacing: var(--tracking-wide);
  text-transform: uppercase;
}

.history-card__meta dd {
  font-family: var(--font-mono);
  font-size: 0.9rem;
  font-variant-numeric: tabular-nums;
}

.history-card__dropped,
.history-card__activity {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
}

.history-card__activity {
  padding-top: var(--space-3);
  border-top: var(--border-width) solid var(--color-border);
}

.history-dropped__label {
  color: var(--color-text-muted);
  font-size: var(--text-xs);
  font-weight: 700;
  letter-spacing: var(--tracking-wide);
  text-transform: uppercase;
}

.order-history__note {
  color: var(--color-text-muted);
  font-size: var(--text-xs);
  line-height: 1.5;
}
</style>
