<script setup lang="ts">
import type { Order, OrderStatus } from '../types/order';
import { orderActivities } from '../utils/activity';
import { getDueInfo } from '../utils/calendarDate';
import { formatQuantity } from '../utils/orderUnits';
import { calculatePriorityScore } from '../utils/priority';
import { getActionAriaLabel, getNextAction } from '../utils/transitions';
import DueDate from './DueDate.vue';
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
  drop: [order: Order];
}>();

function priorityScore(order: Order): number | null {
  return calculatePriorityScore(order, props.today);
}

function latestActivity(order: Order) {
  const activities = orderActivities(order);
  return activities[activities.length - 1] ?? null;
}

function activitySummary(order: Order): string {
  return orderActivities(order)
    .map((activity) => `${activity.label}: ${activity.actor}`)
    .join(' · ');
}

function rowClass(order: Order): string {
  const { bucket } = getDueInfo(order.dueDate, props.today, order.status);
  if (bucket === 'overdue') return 'order-row--overdue';
  if (bucket === 'due-today' || bucket === 'due-soon') return 'order-row--due-soon';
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

function onDrop(order: Order): void {
  if (isPending(order.id)) return;
  emit('drop', order);
}
</script>

<template>
  <div class="orders-card">
    <div class="orders-table-scroll">
      <table class="orders-table">
        <caption class="sr-only">
          Production orders
        </caption>
        <colgroup>
          <col class="col-id" />
          <col class="col-product" />
          <col class="col-qty" />
          <col class="col-status" />
          <col class="col-activity" />
          <col class="col-due" />
          <col class="col-priority" />
          <col class="col-action" />
        </colgroup>
        <thead>
          <tr>
            <th scope="col">Order ID</th>
            <th scope="col">Product</th>
            <th scope="col" class="cell-num">Quantity</th>
            <th scope="col">Status</th>
            <th scope="col">Activity</th>
            <th scope="col">Due date</th>
            <th scope="col" class="cell-priority-head">Priority</th>
            <th scope="col" class="cell-action-head">Action</th>
          </tr>
        </thead>

        <tbody v-if="loading">
          <tr v-for="n in 4" :key="n" aria-hidden="true">
            <td><span class="skeleton skeleton-cell skeleton-cell--id"></span></td>
            <td><span class="skeleton skeleton-cell skeleton-cell--name"></span></td>
            <td class="cell-num">
              <span class="skeleton skeleton-cell skeleton-cell--qty"></span>
            </td>
            <td><span class="skeleton skeleton-cell skeleton-cell--pill"></span></td>
            <td><span class="skeleton skeleton-cell skeleton-cell--activity"></span></td>
            <td><span class="skeleton skeleton-cell skeleton-cell--date"></span></td>
            <td><span class="skeleton skeleton-cell skeleton-cell--score"></span></td>
            <td class="cell-action">
              <span class="skeleton skeleton-cell skeleton-cell--action"></span>
            </td>
          </tr>
        </tbody>

        <tbody v-else>
          <tr v-for="order in orders" :key="order.id" class="order-row" :class="rowClass(order)">
            <td class="cell-id">
              <span class="id-chip">{{ order.id }}</span>
            </td>
            <td class="cell-product">
              <span class="product-name" :title="order.productName">{{ order.productName }}</span>
            </td>
            <td class="cell-num cell-qty">{{ formatQuantity(order.quantity, order.unit) }}</td>
            <td class="cell-status">
              <StatusPill :status="order.status" />
            </td>
            <td class="cell-activity">
              <ul
                v-if="latestActivity(order)"
                class="activity-list activity-list--compact"
                :aria-label="`Latest activity for ${order.id}`"
              >
                <li class="activity-list__item" :title="activitySummary(order)">
                  <span class="activity-list__label">{{ latestActivity(order)?.label }}</span>
                  <span class="activity-list__actor">{{ latestActivity(order)?.actor }}</span>
                </li>
              </ul>
            </td>
            <td class="cell-due">
              <DueDate :due-date="order.dueDate" :status="order.status" :today="today" />
            </td>
            <td class="cell-priority">
              <template v-if="priorityScore(order) !== null">
                <span class="priority-value">{{ priorityScore(order) }}</span><span
                  class="priority-max"
                  >/100</span
                >
              </template>
              <template v-else>
                <span class="priority-value priority-value--none" aria-hidden="true">—</span>
                <span class="sr-only">No score for completed orders</span>
              </template>
            </td>
            <td class="cell-action">
              <div class="row-actions">
                <button
                  v-if="getNextAction(order.status)"
                  type="button"
                  class="btn btn--sm row-actions__primary"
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
                  type="button"
                  class="btn btn--sm row-actions__drop"
                  :class="{ 'row-actions__drop--solo': !getNextAction(order.status) }"
                  :disabled="isPending(order.id)"
                  :aria-label="`Drop order ${order.id} to history`"
                  @click="onDrop(order)"
                >
                  Drop to history
                </button>
              </div>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <p v-if="loading" class="sr-only" role="status">Loading production orders…</p>
  </div>
</template>

<style scoped>
.orders-card {
  overflow: hidden;
  border: var(--border-width) solid var(--color-border);
  border-radius: var(--radius-lg);
  background: var(--color-surface);
  box-shadow: var(--shadow-card);
}

.orders-table-scroll {
  overflow-x: auto;
}

.orders-table {
  width: 100%;
  min-width: 1168px;
  border-collapse: collapse;
  table-layout: fixed;
  text-align: left;
}

.col-id {
  width: 6.25rem;
}

.col-product {
  width: auto;
}

.col-qty {
  width: 7rem;
}

.col-status {
  width: 8.5rem;
}

.col-activity {
  width: 10.75rem;
}

.col-due {
  width: 9rem;
}

.col-priority {
  width: 6.25rem;
}

.col-action {
  width: 9.25rem;
}

.orders-table thead th {
  padding: 0.75rem;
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

.orders-table tbody td {
  padding: 0.7rem 0.75rem;
  border-bottom: var(--border-width) solid var(--color-border);
  vertical-align: middle;
  font-size: var(--text-base);
}

.orders-table tbody tr:last-child td {
  border-bottom: none;
}

.order-row {
  transition: background-color var(--duration-fast) ease;
}

.order-row:hover {
  background-color: var(--color-surface-hover);
}

.order-row--overdue {
  background-color: var(--row-overdue-bg);
}

.order-row--overdue td:first-child {
  box-shadow: inset 3px 0 0 var(--color-danger);
}

.order-row--due-soon {
  background-color: var(--row-due-soon-bg);
}

.order-row--due-soon td:first-child {
  box-shadow: inset 3px 0 0 var(--color-warning-border);
}

.cell-id {
  white-space: nowrap;
}

.cell-product {
  min-width: 0;
  font-weight: 550;
  color: var(--color-text);
}

.product-name {
  display: -webkit-box;
  overflow: hidden;
  overflow-wrap: break-word;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  line-clamp: 2;
  line-height: 1.35;
}

.cell-num {
  text-align: right;
}

.cell-qty {
  font-family: var(--font-mono);
  font-size: 0.9rem;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.cell-priority {
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}

.priority-value {
  font-family: var(--font-mono);
  font-size: 0.9rem;
  font-weight: 600;
  color: var(--color-text);
}

.priority-max {
  margin-left: 0.15rem;
  font-size: var(--text-xs);
  color: var(--color-text-muted);
}

.priority-value--none {
  color: var(--color-text-muted);
}

.cell-activity {
  min-width: 0;
}

.activity-list--compact .activity-list__item {
  flex-wrap: nowrap;
  overflow: hidden;
  white-space: nowrap;
}

.activity-list--compact .activity-list__label,
.activity-list--compact .activity-list__actor {
  overflow: hidden;
  text-overflow: ellipsis;
}

.cell-action-head {
  text-align: right;
}

.cell-action {
  text-align: right;
  white-space: nowrap;
}

.row-actions {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: 0.3rem;
}

.row-actions .btn {
  width: 100%;
  min-height: 34px;
  padding: 0.3rem 0.4rem;
  font-size: var(--text-xs);
}

.row-actions__drop {
  border-color: transparent;
  background: transparent;
  color: var(--color-text-muted);
}

.row-actions__drop:hover:not(:disabled) {
  border-color: var(--color-danger-border);
  background: var(--color-danger-soft);
  color: var(--color-danger-text);
}

.row-actions__drop--solo {
  min-height: 36px;
  border-color: var(--color-danger-border);
  background: var(--color-surface);
  color: var(--color-danger-text);
}

.skeleton-cell {
  height: 0.9rem;
}

.skeleton-cell--id {
  width: 4.5rem;
}

.skeleton-cell--name {
  width: 12rem;
}

.skeleton-cell--qty {
  width: 3rem;
  margin-left: auto;
}

.skeleton-cell--pill {
  width: 5.5rem;
  height: 1.5rem;
  border-radius: var(--radius-pill);
}

.skeleton-cell--activity {
  width: 7.5rem;
  height: 1.6rem;
}

.skeleton-cell--date {
  width: 6.5rem;
  height: 1.9rem;
}

.skeleton-cell--score {
  width: 2.75rem;
  height: 1rem;
}

.skeleton-cell--action {
  width: 4.5rem;
  height: 2rem;
  margin-left: auto;
}
</style>
