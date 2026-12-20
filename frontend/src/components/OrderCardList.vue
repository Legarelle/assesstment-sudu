<script setup lang="ts">
import type { Order, OrderStatus } from '../types/order';
import { orderActivities } from '../utils/activity';
import { getDueInfo } from '../utils/calendarDate';
import { formatQuantity } from '../utils/orderUnits';
import { calculatePriorityScore } from '../utils/priority';
import { getActionAriaLabel, getNextAction } from '../utils/transitions';
import DueDate from './DueDate.vue';
import PriorityScoreInfo from './PriorityScoreInfo.vue';
import StatusPill from './StatusPill.vue';

const props = withDefaults(
  defineProps<{
    orders?: Order[];
    pendingIds?: string[];
    today: string;
    loading?: boolean;
  }>(),
  { orders: () => [], pendingIds: () => [], loading: false },
);

const emit = defineEmits<{
  advance: [payload: { id: string; nextStatus: OrderStatus }];
  progress: [order: Order];
  drop: [order: Order];
  openDocument: [order: Order];
}>();

function priorityScore(order: Order): number | null {
  return calculatePriorityScore(order, props.today);
}

function priorityText(order: Order): string {
  const score = priorityScore(order);
  return score === null
    ? 'Priority score (heuristic): no score for completed orders'
    : `Priority score (heuristic): ${score} out of 100`;
}

function cardClass(order: Order): string {
  const { bucket } = getDueInfo(order.dueDate, props.today, order.status);
  if (bucket === 'overdue') return 'order-card--overdue';
  if (bucket === 'due-today' || bucket === 'due-soon') return 'order-card--due-soon';
  return '';
}

function isPending(id: string): boolean {
  return props.pendingIds.includes(id);
}

function actionClass(order: Order): string {
  const action = getNextAction(order.status);
  return action?.nextStatus === 'In Progress' ? 'btn--secondary' : 'btn--success';
}

function actionAriaLabel(order: Order): string {
  const action = getNextAction(order.status);
  return action ? getActionAriaLabel(order.id, action.nextStatus) : '';
}

function actionText(order: Order): string {
  const action = getNextAction(order.status);
  if (!action) return '';
  return isPending(order.id) ? action.busyLabel : action.label;
}

function onAdvance(order: Order): void {
  const action = getNextAction(order.status);
  if (!action || isPending(order.id)) return;
  emit('advance', { id: order.id, nextStatus: action.nextStatus });
}

function onProgress(order: Order): void {
  if (isPending(order.id)) return;
  emit('progress', order);
}

function onDrop(order: Order): void {
  if (isPending(order.id)) return;
  emit('drop', order);
}
</script>

<template>
  <div class="order-cards-wrap">
    <ul class="order-cards" aria-label="Production orders">
      <template v-if="loading">
        <li v-for="n in 3" :key="n" class="order-card order-card--skeleton" aria-hidden="true">
          <div class="order-card__top">
            <span class="skeleton skeleton-block skeleton-block--id"></span>
            <span class="skeleton skeleton-block skeleton-block--pill"></span>
          </div>
          <span class="skeleton skeleton-block skeleton-block--title"></span>
          <div class="order-card__meta">
            <span class="skeleton skeleton-block skeleton-block--meta"></span>
            <span class="skeleton skeleton-block skeleton-block--meta"></span>
          </div>
          <span class="skeleton skeleton-block skeleton-block--button"></span>
        </li>
      </template>

      <template v-else>
        <li v-for="order in orders" :key="order.id" class="order-card" :class="cardClass(order)">
          <div class="order-card__top">
            <div class="order-card__id-group">
              <span class="id-chip">{{ order.id }}</span>
              <button
                type="button"
                class="doc-button"
                :class="{ 'doc-button--attached': order.attachment }"
                :aria-label="
                  order.attachment
                    ? `View document for order ${order.id}: ${order.attachment.fileName}`
                    : `Add document to order ${order.id}`
                "
                :title="order.attachment ? `View ${order.attachment.fileName}` : 'Add document'"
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
            <div class="order-card__badges">
              <span class="priority-chip">
                <span class="sr-only">{{ priorityText(order) }}</span>
                <span class="priority-chip__label" aria-hidden="true">Priority</span>
                <strong class="priority-chip__value" aria-hidden="true">{{
                  priorityScore(order) ?? '—'
                }}</strong>
                <span
                  v-if="priorityScore(order) !== null"
                  class="priority-chip__max"
                  aria-hidden="true"
                  >/100</span
                >
                <PriorityScoreInfo />
              </span>
              <StatusPill :status="order.status" />
            </div>
          </div>

          <h3 class="order-card__product">{{ order.productName }}</h3>

          <dl class="order-card__meta">
            <div class="order-card__meta-item">
              <dt>Quantity</dt>
              <dd class="order-card__qty">
                {{ formatQuantity(order.quantity, order.unit) }}
                <span v-if="order.status === 'In Progress'" class="order-card__progress-summary">
                  {{ formatQuantity(order.completedQuantity, order.unit) }} done ·
                  {{ formatQuantity(order.remainingQuantity, order.unit) }} left
                </span>
              </dd>
            </div>
            <div class="order-card__meta-item">
              <dt>Due date</dt>
              <dd>
                <DueDate :due-date="order.dueDate" :status="order.status" :today="today" />
              </dd>
            </div>
            <div class="order-card__meta-item order-card__meta-item--activity">
              <dt>Activity</dt>
              <dd>
                <ul class="activity-list" :aria-label="`Activity for ${order.id}`">
                  <li
                    v-for="activity in orderActivities(order)"
                    :key="activity.kind"
                    class="activity-list__item"
                  >
                    <span class="activity-list__label">{{ activity.label }}</span>
                    <span class="activity-list__actor">{{ activity.actor }}</span>
                  </li>
                </ul>
              </dd>
            </div>
          </dl>

          <div class="order-card__footer">
            <button
              v-if="order.status === 'Pending'"
              type="button"
              class="btn order-card__action"
              :class="actionClass(order)"
              :disabled="isPending(order.id)"
              :aria-busy="isPending(order.id) ? 'true' : undefined"
              :aria-label="actionAriaLabel(order)"
              @click="onAdvance(order)"
            >
              <span v-if="isPending(order.id)" class="spinner" aria-hidden="true"></span>
              {{ actionText(order) }}
            </button>
            <button
              v-if="order.status === 'In Progress' && order.remainingQuantity > 0"
              type="button"
              class="btn btn--secondary order-card__action"
              :disabled="isPending(order.id)"
              :aria-busy="isPending(order.id) ? 'true' : undefined"
              :aria-label="`Log progress for order ${order.id}; ${formatQuantity(order.remainingQuantity, order.unit)} left`"
              :title="`${formatQuantity(order.remainingQuantity, order.unit)} left`"
              @click="onProgress(order)"
            >
              <span v-if="isPending(order.id)" class="spinner" aria-hidden="true"></span>
              {{ isPending(order.id) ? 'Saving…' : 'Log progress' }}
            </button>
            <button
              v-if="order.status === 'In Progress' && order.remainingQuantity === 0"
              type="button"
              class="btn btn--success order-card__action"
              :disabled="isPending(order.id)"
              :aria-busy="isPending(order.id) ? 'true' : undefined"
              :aria-label="actionAriaLabel(order)"
              @click="onAdvance(order)"
            >
              <span v-if="isPending(order.id)" class="spinner" aria-hidden="true"></span>
              {{ actionText(order) }}
            </button>
            <button
              v-if="order.status === 'In Progress' && order.remainingQuantity === 0"
              type="button"
              class="btn btn--ghost order-card__timeline"
              :disabled="isPending(order.id)"
              @click="onProgress(order)"
            >
              Progress timeline
            </button>
            <button
              type="button"
              class="btn order-card__drop"
              :class="{
                'order-card__drop--solo':
                  order.status === 'Completed' ||
                  (order.status === 'In Progress' && order.remainingQuantity === 0),
              }"
              :disabled="isPending(order.id)"
              :aria-label="`Drop order ${order.id} to history`"
              @click="onDrop(order)"
            >
              Drop to history
            </button>
          </div>
        </li>
      </template>
    </ul>
    <p v-if="loading" class="sr-only" role="status">Loading production orders…</p>
  </div>
</template>

<style scoped>
.order-cards-wrap {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}

.order-cards {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}

.order-card {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  padding: var(--space-4);
  border: var(--border-width) solid var(--color-border);
  border-radius: var(--radius-lg);
  background: var(--color-surface);
  box-shadow: var(--shadow-card);
}

.order-card--overdue {
  border-left: 3px solid var(--color-danger);
  background-color: var(--color-surface);
  background-image: linear-gradient(90deg, var(--card-overdue-tint), transparent 55%);
}

.order-card--due-soon {
  border-left: 3px solid var(--color-warning-border);
  background-color: var(--color-surface);
  background-image: linear-gradient(90deg, var(--card-due-soon-tint), transparent 55%);
}

.order-card__top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: var(--space-2);
}

.order-card__badges {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: var(--space-2);
}

.order-card__id-group {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
}

.doc-button {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 34px;
  height: 34px;
  padding: 0;
  border: var(--border-width) solid transparent;
  background: transparent;
  color: var(--color-text-muted);
  transition:
    background-color var(--duration-fast) ease,
    border-color var(--duration-fast) ease,
    color var(--duration-fast) ease,
    transform var(--duration-fast) ease;
}

.doc-button svg {
  width: 1.1rem;
  height: 1.1rem;
}

.doc-button:hover {
  border-color: var(--color-border);
  background: var(--color-bg-elevated);
  color: var(--color-text);
}

.doc-button:active {
  transform: translateY(1px);
}

.doc-button--attached {
  border-color: var(--color-border-strong);
  background: var(--color-accent);
  box-shadow: 2px 2px 0 var(--color-border);
  color: var(--color-accent-ink);
}

.doc-button--attached:hover {
  border-color: var(--color-border-strong);
  background: var(--color-accent-strong);
  color: var(--color-accent-ink);
}

@media (max-width: 860px) {
  .doc-button {
    width: 44px;
    height: 44px;
  }
}

.priority-chip {
  display: inline-flex;
  align-items: baseline;
  gap: 0.25rem;
  padding: 0.3rem 0.6rem;
  border: var(--border-width) solid var(--color-border);
  border-radius: var(--radius-pill);
  background: var(--color-bg-elevated);
  font-size: var(--text-xs);
  line-height: 1.2;
  white-space: nowrap;
}

.priority-chip__label {
  color: var(--color-text-muted);
  font-weight: 500;
}

.priority-chip__value {
  font-family: var(--font-mono);
  font-size: var(--text-sm);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  color: var(--color-text);
}

.priority-chip__max {
  color: var(--color-text-muted);
  font-family: var(--font-mono);
  font-size: var(--text-xs);
  font-variant-numeric: tabular-nums;
}

.priority-chip :deep(.priority-info-trigger) {
  align-self: center;
  width: 22px;
  height: 22px;
  margin: -0.25rem -0.3rem -0.25rem -0.1rem;
}

.order-card__product {
  font-family: var(--font-body);
  font-size: var(--text-lg);
  font-weight: 600;
  letter-spacing: -0.01em;
  line-height: 1.3;
  overflow-wrap: break-word;
  text-transform: none;
}

.order-card__meta {
  display: grid;
  grid-template-columns: minmax(5rem, auto) 1fr;
  gap: var(--space-4);
  padding: var(--space-3) 0;
  border-top: var(--border-width) solid var(--color-border);
  border-bottom: var(--border-width) solid var(--color-border);
}

.order-card__meta-item dt {
  margin-bottom: 0.2rem;
  color: var(--color-text-muted);
  font-size: var(--text-xs);
  font-weight: 600;
  letter-spacing: var(--tracking-wide);
  text-transform: uppercase;
}

.order-card__meta-item--activity {
  grid-column: 1 / -1;
}

.order-card__qty {
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
  font-family: var(--font-mono);
  font-size: 0.95rem;
  font-variant-numeric: tabular-nums;
}

.order-card__progress-summary {
  color: var(--color-text-muted);
  font-family: var(--font-body);
  font-size: var(--text-xs);
  font-weight: 450;
}

.order-card__footer {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: var(--space-2);
}

.order-card__action {
  min-width: 0;
  min-height: 48px;
  font-size: var(--text-md);
}

.order-card__timeline {
  min-height: 48px;
}

.order-card__drop {
  min-width: 0;
  min-height: 44px;
  padding: 0.4rem 0.5rem;
  border-color: transparent;
  background: transparent;
  color: var(--color-text-muted);
  font-size: var(--text-sm);
  letter-spacing: 0;
  text-transform: none;
}

.order-card__drop:hover:not(:disabled) {
  border-color: var(--color-danger-border);
  background: var(--color-danger-soft);
  color: var(--color-danger-text);
}

.order-card__drop--solo {
  grid-column: 1 / -1;
  border-color: var(--color-danger-border);
  background: var(--color-surface);
  color: var(--color-danger-text);
  font-size: var(--text-md);
  letter-spacing: var(--button-tracking);
  text-transform: var(--button-transform);
}

.order-card--skeleton {
  gap: var(--space-3);
}

.skeleton-block {
  height: 0.95rem;
}

.skeleton-block--id {
  width: 4.5rem;
}

.skeleton-block--pill {
  width: 5.5rem;
  height: 1.5rem;
  border-radius: var(--radius-pill);
}

.skeleton-block--title {
  width: 70%;
  height: 1.25rem;
}

.skeleton-block--meta {
  height: 2.2rem;
  width: 100%;
}

.skeleton-block--button {
  height: 3rem;
  width: 100%;
  border-radius: var(--radius-sm);
}
</style>
