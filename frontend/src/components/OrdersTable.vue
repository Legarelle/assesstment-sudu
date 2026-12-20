<script setup lang="ts">
import type { Order, OrderStatus } from '../types/order';
import { orderActivities } from '../utils/activity';
import { getDueInfo } from '../utils/calendarDate';
import { formatQuantity } from '../utils/orderUnits';
import { calculatePriorityScore } from '../utils/priority';
import { SORT_FIELD_LABELS, type SortDirection, type SortField } from '../utils/sorting';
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
    sortField?: SortField;
    sortDirection?: SortDirection;
  }>(),
  {
    orders: () => [],
    pendingIds: () => [],
    loading: false,
    sortField: 'dueDate',
    sortDirection: 'asc',
  },
);

const emit = defineEmits<{
  advance: [payload: { id: string; nextStatus: OrderStatus }];
  progress: [order: Order];
  drop: [order: Order];
  openDocument: [order: Order];
  sort: [field: SortField];
}>();

function isSorted(field: SortField): boolean {
  return props.sortField === field;
}

function ariaSort(field: SortField): 'ascending' | 'descending' | 'none' {
  if (!isSorted(field)) return 'none';
  return props.sortDirection === 'asc' ? 'ascending' : 'descending';
}

function sortIconClass(field: SortField): string {
  if (!isSorted(field)) return '';
  return props.sortDirection === 'asc' ? 'sort-icon--asc' : 'sort-icon--desc';
}

function sortButtonLabel(field: SortField): string {
  const label = SORT_FIELD_LABELS[field];
  if (!isSorted(field)) return `Sort by ${label}`;
  const current = props.sortDirection === 'asc' ? 'ascending' : 'descending';
  const next = props.sortDirection === 'asc' ? 'descending' : 'ascending';
  return `Sort by ${label}: currently ${current}. Activate to sort ${next}.`;
}

function onSort(field: SortField): void {
  emit('sort', field);
}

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
            <th scope="col" :aria-sort="ariaSort('id')">
              <button
                type="button"
                class="sort-button"
                :class="{ 'sort-button--active': isSorted('id') }"
                :aria-label="sortButtonLabel('id')"
                @click="onSort('id')"
              >
                <span>Order ID</span>
                <svg
                  class="sort-icon"
                  :class="sortIconClass('id')"
                  viewBox="0 0 12 16"
                  aria-hidden="true"
                >
                  <path class="sort-icon__arrow sort-icon__arrow--up" d="M6 2.5 9.5 7h-7L6 2.5Z" />
                  <path
                    class="sort-icon__arrow sort-icon__arrow--down"
                    d="M6 13.5 2.5 9h7L6 13.5Z"
                  />
                </svg>
              </button>
            </th>
            <th scope="col" :aria-sort="ariaSort('productName')">
              <button
                type="button"
                class="sort-button"
                :class="{ 'sort-button--active': isSorted('productName') }"
                :aria-label="sortButtonLabel('productName')"
                @click="onSort('productName')"
              >
                <span>Product</span>
                <svg
                  class="sort-icon"
                  :class="sortIconClass('productName')"
                  viewBox="0 0 12 16"
                  aria-hidden="true"
                >
                  <path class="sort-icon__arrow sort-icon__arrow--up" d="M6 2.5 9.5 7h-7L6 2.5Z" />
                  <path
                    class="sort-icon__arrow sort-icon__arrow--down"
                    d="M6 13.5 2.5 9h7L6 13.5Z"
                  />
                </svg>
              </button>
            </th>
            <th scope="col" class="cell-num" :aria-sort="ariaSort('quantity')">
              <button
                type="button"
                class="sort-button"
                :class="{ 'sort-button--active': isSorted('quantity') }"
                :aria-label="sortButtonLabel('quantity')"
                @click="onSort('quantity')"
              >
                <span>Quantity</span>
                <svg
                  class="sort-icon"
                  :class="sortIconClass('quantity')"
                  viewBox="0 0 12 16"
                  aria-hidden="true"
                >
                  <path class="sort-icon__arrow sort-icon__arrow--up" d="M6 2.5 9.5 7h-7L6 2.5Z" />
                  <path
                    class="sort-icon__arrow sort-icon__arrow--down"
                    d="M6 13.5 2.5 9h7L6 13.5Z"
                  />
                </svg>
              </button>
            </th>
            <th scope="col" :aria-sort="ariaSort('status')">
              <button
                type="button"
                class="sort-button"
                :class="{ 'sort-button--active': isSorted('status') }"
                :aria-label="sortButtonLabel('status')"
                @click="onSort('status')"
              >
                <span>Status</span>
                <svg
                  class="sort-icon"
                  :class="sortIconClass('status')"
                  viewBox="0 0 12 16"
                  aria-hidden="true"
                >
                  <path class="sort-icon__arrow sort-icon__arrow--up" d="M6 2.5 9.5 7h-7L6 2.5Z" />
                  <path
                    class="sort-icon__arrow sort-icon__arrow--down"
                    d="M6 13.5 2.5 9h7L6 13.5Z"
                  />
                </svg>
              </button>
            </th>
            <th scope="col" :aria-sort="ariaSort('activity')">
              <button
                type="button"
                class="sort-button"
                :class="{ 'sort-button--active': isSorted('activity') }"
                :aria-label="sortButtonLabel('activity')"
                @click="onSort('activity')"
              >
                <span>Activity</span>
                <svg
                  class="sort-icon"
                  :class="sortIconClass('activity')"
                  viewBox="0 0 12 16"
                  aria-hidden="true"
                >
                  <path class="sort-icon__arrow sort-icon__arrow--up" d="M6 2.5 9.5 7h-7L6 2.5Z" />
                  <path
                    class="sort-icon__arrow sort-icon__arrow--down"
                    d="M6 13.5 2.5 9h7L6 13.5Z"
                  />
                </svg>
              </button>
            </th>
            <th scope="col" :aria-sort="ariaSort('dueDate')">
              <button
                type="button"
                class="sort-button"
                :class="{ 'sort-button--active': isSorted('dueDate') }"
                :aria-label="sortButtonLabel('dueDate')"
                @click="onSort('dueDate')"
              >
                <span>Due date</span>
                <svg
                  class="sort-icon"
                  :class="sortIconClass('dueDate')"
                  viewBox="0 0 12 16"
                  aria-hidden="true"
                >
                  <path class="sort-icon__arrow sort-icon__arrow--up" d="M6 2.5 9.5 7h-7L6 2.5Z" />
                  <path
                    class="sort-icon__arrow sort-icon__arrow--down"
                    d="M6 13.5 2.5 9h7L6 13.5Z"
                  />
                </svg>
              </button>
            </th>
            <th scope="col" class="cell-priority-head" :aria-sort="ariaSort('priority')">
              <div class="priority-head">
                <button
                  type="button"
                  class="sort-button"
                  :class="{ 'sort-button--active': isSorted('priority') }"
                  :aria-label="sortButtonLabel('priority')"
                  @click="onSort('priority')"
                >
                  <span>Priority</span>
                  <svg
                    class="sort-icon"
                    :class="sortIconClass('priority')"
                    viewBox="0 0 12 16"
                    aria-hidden="true"
                  >
                    <path
                      class="sort-icon__arrow sort-icon__arrow--up"
                      d="M6 2.5 9.5 7h-7L6 2.5Z"
                    />
                    <path
                      class="sort-icon__arrow sort-icon__arrow--down"
                      d="M6 13.5 2.5 9h7L6 13.5Z"
                    />
                  </svg>
                </button>
                <PriorityScoreInfo />
              </div>
            </th>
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
              <div class="id-cell">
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
            </td>
            <td class="cell-product">
              <span class="product-name" :title="order.productName">{{ order.productName }}</span>
            </td>
            <td class="cell-num cell-qty">
              <span>{{ formatQuantity(order.quantity, order.unit) }}</span>
              <span
                v-if="order.status === 'In Progress'"
                class="cell-qty__progress"
                :aria-label="`${formatQuantity(order.completedQuantity, order.unit)} done; ${formatQuantity(order.remainingQuantity, order.unit)} left`"
              >
                {{ order.completedQuantity }} done · {{ order.remainingQuantity }} left
              </span>
            </td>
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
                  v-if="order.status === 'Pending'"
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
                  v-if="order.status === 'In Progress'"
                  type="button"
                  class="btn btn--sm row-actions__primary btn--secondary"
                  :disabled="isPending(order.id)"
                  :aria-busy="isPending(order.id) ? 'true' : undefined"
                  :aria-label="
                    order.remainingQuantity > 0
                      ? `Log progress for order ${order.id}; ${formatQuantity(order.remainingQuantity, order.unit)} left`
                      : `View progress timeline for order ${order.id}`
                  "
                  :title="`${formatQuantity(order.remainingQuantity, order.unit)} left`"
                  @click="onProgress(order)"
                >
                  <span v-if="isPending(order.id)" class="spinner" aria-hidden="true"></span>
                  {{
                    isPending(order.id)
                      ? 'Saving…'
                      : order.remainingQuantity > 0
                        ? 'Log progress'
                        : 'View progress'
                  }}
                </button>
                <button
                  v-if="order.status === 'In Progress' && order.remainingQuantity === 0"
                  type="button"
                  class="btn btn--sm row-actions__primary btn--success"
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
                  :class="{
                    'row-actions__drop--solo':
                      order.status === 'Completed' ||
                      (order.status === 'In Progress' && order.remainingQuantity > 0),
                  }"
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
  min-width: 1150px;
  border-collapse: collapse;
  table-layout: fixed;
  text-align: left;
}

.col-id {
  width: 7.75rem;
}

.col-product {
  width: auto;
}

.col-qty {
  width: 7rem;
}

.col-status {
  width: 8rem;
}

.col-activity {
  width: 10rem;
}

.col-due {
  width: 8.5rem;
}

.col-priority {
  width: 7.5rem;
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

.orders-table thead th[aria-sort='ascending'],
.orders-table thead th[aria-sort='descending'] {
  box-shadow: inset 0 -3px 0 var(--color-accent);
  color: var(--color-text);
}

.sort-button {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  margin: -0.25rem -0.35rem;
  padding: 0.25rem 0.35rem;
  border: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  letter-spacing: inherit;
  text-transform: inherit;
  white-space: nowrap;
  cursor: pointer;
  transition:
    background-color var(--duration-fast) ease,
    color var(--duration-fast) ease;
}

.sort-button:hover {
  background: var(--color-surface-hover);
  color: var(--color-text);
}

.sort-button:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: 2px;
}

.sort-button--active {
  color: var(--color-text);
}

.sort-icon {
  flex: none;
  width: 0.5rem;
  height: 0.72rem;
}

.sort-icon__arrow {
  fill: currentColor;
  opacity: 0.35;
}

.sort-icon--asc .sort-icon__arrow--up,
.sort-icon--desc .sort-icon__arrow--down {
  opacity: 1;
}

.priority-head {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
}

.priority-head .sort-button {
  margin-right: -0.15rem;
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
  border: 1px solid transparent;
  background: transparent;
  color: var(--color-text-muted);
  transition:
    background-color var(--duration-fast) ease,
    border-color var(--duration-fast) ease,
    color var(--duration-fast) ease,
    transform var(--duration-fast) ease;
}

.doc-button svg {
  width: 1rem;
  height: 1rem;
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
  text-align: right;
  white-space: nowrap;
}

.cell-qty__progress {
  display: block;
  margin-top: 0.15rem;
  color: var(--color-text-muted);
  font-family: var(--font-body);
  font-size: var(--text-xs);
  font-weight: 450;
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
