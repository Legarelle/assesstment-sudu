<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { storeToRefs } from 'pinia';
import AppHeader from './components/AppHeader.vue';
import CompleteOrderDialog from './components/CompleteOrderDialog.vue';
import CreateOrderForm from './components/CreateOrderForm.vue';
import DropOrderDialog from './components/DropOrderDialog.vue';
import EmptyState from './components/EmptyState.vue';
import ErrorBanner from './components/ErrorBanner.vue';
import LoginView from './components/LoginView.vue';
import OrderCardList from './components/OrderCardList.vue';
import OrderDocumentDialog from './components/OrderDocumentDialog.vue';
import OrderFilterPanel from './components/OrderFilterPanel.vue';
import OrderHistory from './components/OrderHistory.vue';
import OrderProgressDialog from './components/OrderProgressDialog.vue';
import OrdersTable from './components/OrdersTable.vue';
import SummaryStrip from './components/SummaryStrip.vue';
import { useAuthStore } from './stores/auth';
import { useOrdersStore } from './stores/orders';
import type { Order, OrderStatus } from './types/order';
import {
  createEmptyAdvancedFilters,
  describeAdvancedFilters,
  filterOrders,
  filterOrdersAdvanced,
  removeAdvancedFilter,
  type AdvancedFilterKey,
  type AdvancedOrderFilters,
  type OrderFilter,
} from './utils/filters';
import { oauthErrorMessage, parseOAuthRedirect } from './utils/oauthRedirect';
import { DEFAULT_SORT, SORT_FIELD_LABELS, type SortField, type SortState } from './utils/sorting';

const QUICK_FILTER_CHIP_LABELS: Record<OrderFilter, string> = {
  all: 'All orders',
  overdue: 'Overdue',
  'due-soon': 'Due within 7 days',
  pending: 'Pending',
  'in-progress': 'In progress',
  completed: 'Completed',
};

type ActiveFilterChipKey = 'quick' | AdvancedFilterKey;

interface ActiveFilterChip {
  key: ActiveFilterChipKey;
  label: string;
}

const orders = useOrdersStore();
const auth = useAuthStore();

const {
  loadStatus,
  error,
  notice,
  actionError,
  pendingIds,
  today,
  history,
  historyStatus,
  historyError,
} = storeToRefs(orders);
const { isAuthenticated, username } = storeToRefs(auth);

const headerRef = ref<InstanceType<typeof AppHeader> | null>(null);
const isCreateOpen = ref(false);
const dropTarget = ref<Order | null>(null);
const completeTarget = ref<Order | null>(null);
const documentTarget = ref<Order | null>(null);
const progressTarget = ref<Order | null>(null);
const activeFilter = ref<OrderFilter>('all');
const advancedFilters = ref<AdvancedOrderFilters>(createEmptyAdvancedFilters());
const orderToolsOpen = ref(false);
const orderToolsToggle = ref<HTMLButtonElement | null>(null);
let createTrigger: HTMLElement | null = null;
let dropTrigger: HTMLElement | null = null;
let completeTrigger: HTMLElement | null = null;
let documentTrigger: HTMLElement | null = null;
let progressTrigger: HTMLElement | null = null;

const showLogin = computed(() => auth.status === 'login-required');
const isInitialLoading = computed(
  () => loadStatus.value === 'idle' || loadStatus.value === 'loading',
);
const showDashboardContent = computed(() => loadStatus.value === 'ready');
const showOrdersList = computed(() => loadStatus.value === 'ready' && orders.orders.length > 0);
const sortState = computed<SortState>(() => ({
  field: orders.sortField,
  direction: orders.sortDirection,
}));
const sortSummary = computed(() => ({
  label: SORT_FIELD_LABELS[sortState.value.field],
  directionLabel: sortState.value.direction === 'asc' ? 'ascending' : 'descending',
}));
const advancedFilterChips = computed(() => describeAdvancedFilters(advancedFilters.value));
const hasAdvancedFilters = computed(() => advancedFilterChips.value.length > 0);
const activeFilterChips = computed<ActiveFilterChip[]>(() => {
  const chips: ActiveFilterChip[] = [];
  if (activeFilter.value !== 'all') {
    chips.push({
      key: 'quick',
      label: `View: ${QUICK_FILTER_CHIP_LABELS[activeFilter.value]}`,
    });
  }
  for (const chip of advancedFilterChips.value) {
    chips.push({ key: chip.key, label: chip.label });
  }
  return chips;
});
const hasAnyFilters = computed(() => activeFilterChips.value.length > 0);
const canResetOrderTools = computed(
  () =>
    hasAnyFilters.value ||
    sortState.value.field !== DEFAULT_SORT.field ||
    sortState.value.direction !== DEFAULT_SORT.direction,
);
const filteredOrders = computed(() =>
  filterOrdersAdvanced(
    filterOrders(orders.sortedOrders, activeFilter.value, orders.today),
    advancedFilters.value,
    orders.today,
  ),
);
const showListComponents = computed(
  () => isInitialLoading.value || (showOrdersList.value && filteredOrders.value.length > 0),
);
const showFilterEmpty = computed(
  () => showDashboardContent.value && hasAnyFilters.value && filteredOrders.value.length === 0,
);

async function loadDashboard(): Promise<void> {
  const outcome = await orders.fetchOrders();
  if (outcome.ok) {
    if (auth.status === 'checking') auth.setNotRequired();
    void orders.fetchHistory();
  }
}

watch(
  () => auth.status,
  (status, previous) => {
    if (status === 'authenticated') {
      void loadDashboard();
    } else if (status === 'login-required' && previous === 'authenticated') {
      orders.reset();
      activeFilter.value = 'all';
      advancedFilters.value = createEmptyAdvancedFilters();
      orderToolsOpen.value = false;
      isCreateOpen.value = false;
      createTrigger = null;
      dropTarget.value = null;
      dropTrigger = null;
      completeTarget.value = null;
      completeTrigger = null;
      documentTarget.value = null;
      documentTrigger = null;
      progressTarget.value = null;
      progressTrigger = null;
    }
  },
);

function handleLogout(): void {
  auth.logout();
}

function openCreateForm(): void {
  createTrigger = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  isCreateOpen.value = true;
}

function handleCreateOpenChange(value: boolean): void {
  isCreateOpen.value = value;
  if (!value) {
    const trigger = createTrigger;
    createTrigger = null;
    void nextTick(() => {
      if (trigger?.isConnected) trigger.focus();
      else headerRef.value?.focusCreateButton();
    });
  }
}

function handleCreateOrdered(_orderId: string): void {
  activeFilter.value = 'all';
}

function handleFilterUpdate(filter: OrderFilter): void {
  activeFilter.value = filter;
  if (filter !== 'all' && advancedFilters.value.status !== 'all') {
    advancedFilters.value = { ...advancedFilters.value, status: 'all' };
  }
}

function handleAdvancedFiltersUpdate(filters: AdvancedOrderFilters): void {
  advancedFilters.value = filters;
  if (filters.status !== 'all' && activeFilter.value !== 'all') {
    activeFilter.value = 'all';
  }
}

function handleSortUpdate(sort: SortState): void {
  orders.setSort(sort);
}

function handleHeaderSort(field: SortField): void {
  orders.toggleSort(field);
}

function toggleOrderTools(): void {
  orderToolsOpen.value = !orderToolsOpen.value;
}

function closeOrderTools(): void {
  orderToolsOpen.value = false;
  void nextTick(() => orderToolsToggle.value?.focus());
}

function clearFilters(): void {
  activeFilter.value = 'all';
  advancedFilters.value = createEmptyAdvancedFilters();
}

function resetOrderTools(): void {
  clearFilters();
  orders.setSort({ ...DEFAULT_SORT });
}

function removeFilterChip(key: ActiveFilterChipKey): void {
  if (key === 'quick') {
    activeFilter.value = 'all';
    return;
  }
  advancedFilters.value = removeAdvancedFilter(advancedFilters.value, key);
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  return ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName);
}

function handleShortcutKeydown(event: KeyboardEvent): void {
  if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
  if (event.key.toLowerCase() !== 'n') return;
  if (
    showLogin.value ||
    isCreateOpen.value ||
    completeTarget.value ||
    dropTarget.value ||
    documentTarget.value ||
    progressTarget.value
  ) {
    return;
  }
  if (isEditableTarget(event.target)) return;
  event.preventDefault();
  openCreateForm();
}

function handleAdvance(payload: { id: string; nextStatus: OrderStatus }): void {
  if (payload.nextStatus === 'Completed') {
    const order = orders.orders.find((candidate) => candidate.id === payload.id);
    if (order) {
      openCompleteDialog(order);
      return;
    }
  }
  void orders.advanceStatus(payload.id, payload.nextStatus);
}

function openCompleteDialog(order: Order): void {
  completeTrigger = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  completeTarget.value = order;
}

function handleCompleteOpenChange(value: boolean): void {
  if (value) return;
  completeTarget.value = null;
  const trigger = completeTrigger;
  completeTrigger = null;
  void nextTick(() => {
    if (trigger?.isConnected) trigger.focus();
    else headerRef.value?.focusCreateButton();
  });
}

function openDropDialog(order: Order): void {
  dropTrigger = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  dropTarget.value = order;
}

function handleDropOpenChange(value: boolean): void {
  if (value) return;
  dropTarget.value = null;
  const trigger = dropTrigger;
  dropTrigger = null;
  void nextTick(() => {
    if (trigger?.isConnected) {
      trigger.focus();
      return;
    }
    const historyHeading = document.getElementById('history-heading');
    if (historyHeading) {
      historyHeading.focus();
      return;
    }
    headerRef.value?.focusCreateButton();
  });
}

function openDocumentDialog(order: Order): void {
  documentTrigger = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  documentTarget.value = order;
}

function handleDocumentOpenChange(value: boolean): void {
  if (value) return;
  documentTarget.value = null;
  const trigger = documentTrigger;
  documentTrigger = null;
  void nextTick(() => {
    if (trigger?.isConnected) trigger.focus();
    else headerRef.value?.focusCreateButton();
  });
}

function handleDocumentUpdated(order: Order): void {
  documentTarget.value = order;
}

function openProgressDialog(order: Order): void {
  progressTrigger = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  progressTarget.value = order;
}

function handleProgressOpenChange(value: boolean): void {
  if (value) return;
  progressTarget.value = null;
  const trigger = progressTrigger;
  progressTrigger = null;
  void nextTick(() => {
    if (trigger?.isConnected) trigger.focus();
    else headerRef.value?.focusCreateButton();
  });
}

function handleProgressUpdated(order: Order): void {
  progressTarget.value = order;
}

function handleVisibilityChange(): void {
  if (document.visibilityState === 'visible') orders.refreshToday();
}

onMounted(() => {
  document.addEventListener('visibilitychange', handleVisibilityChange);
  document.addEventListener('keydown', handleShortcutKeydown);

  const redirect = parseOAuthRedirect(new URL(window.location.href));
  if (redirect.token) {
    window.history.replaceState(null, '', window.location.pathname);
    auth.completeOAuth(redirect.token);
    return;
  }
  if (redirect.error) {
    window.history.replaceState(null, '', window.location.pathname);
    auth.requireLogin(oauthErrorMessage(redirect.error));
    return;
  }

  void loadDashboard();
});

onBeforeUnmount(() => {
  document.removeEventListener('visibilitychange', handleVisibilityChange);
  document.removeEventListener('keydown', handleShortcutKeydown);
});
</script>

<template>
  <template v-if="showLogin">
    <a class="skip-link" href="#login-main">Skip to sign in</a>
    <LoginView />
  </template>

  <template v-else>
    <a class="skip-link" href="#orders-main">Skip to production orders</a>

    <div class="app-shell">
      <AppHeader
        ref="headerRef"
        :can-create="true"
        :can-logout="isAuthenticated"
        :username="username"
        @create="openCreateForm"
        @logout="handleLogout"
      />

      <main id="orders-main" class="app-main" tabindex="-1">
        <SummaryStrip
          v-if="showDashboardContent || isInitialLoading"
          :total="orders.totalOrders"
          :pending="orders.pendingCount"
          :in-progress="orders.inProgressCount"
          :completed="orders.completedCount"
          :overdue="orders.overdueCount"
          :due-soon="orders.dueSoonCount"
          :loading="isInitialLoading"
          :active-filter="activeFilter"
          @update:filter="handleFilterUpdate"
        />

        <ErrorBanner
          v-if="loadStatus === 'error'"
          title="Production orders could not be loaded"
          :message="error ?? 'Unable to load production orders. Please try again.'"
          action-label="Try again"
          @action="loadDashboard"
        />

        <EmptyState
          v-else-if="showDashboardContent && orders.orders.length === 0"
          @create="openCreateForm"
        />

        <section v-else class="orders-section" aria-labelledby="orders-heading">
          <div class="orders-section__toolbar">
            <h2 id="orders-heading" class="orders-section__heading">Order queue</h2>
            <div class="orders-section__controls">
              <div class="orders-section__meta">
                <p v-if="isInitialLoading" class="orders-section__count">Loading orders…</p>
                <p v-else-if="hasAnyFilters" class="orders-section__count">
                  {{ filteredOrders.length }} of {{ orders.totalOrders }}
                  {{ orders.totalOrders === 1 ? 'order' : 'orders' }}
                </p>
                <p v-else class="orders-section__count">
                  {{ orders.totalOrders }} {{ orders.totalOrders === 1 ? 'order' : 'orders' }}
                </p>
                <p v-if="!isInitialLoading" class="orders-section__sort-state" aria-live="polite">
                  <span class="orders-section__sort-prefix">Sorted by</span>
                  <strong class="orders-section__sort-field">{{ sortSummary.label }}</strong>
                  <svg class="orders-section__sort-arrow" viewBox="0 0 12 12" aria-hidden="true">
                    <path
                      v-if="sortState.direction === 'asc'"
                      d="M6 2.5 10 8H2L6 2.5Z"
                      fill="currentColor"
                    />
                    <path v-else d="M6 9.5 2 4h8L6 9.5Z" fill="currentColor" />
                  </svg>
                  <span class="sr-only">{{ sortSummary.directionLabel }}</span>
                </p>
              </div>
              <button
                v-if="!isInitialLoading"
                ref="orderToolsToggle"
                type="button"
                class="btn btn--secondary order-tools-toggle"
                :aria-expanded="orderToolsOpen ? 'true' : 'false'"
                aria-controls="order-tools-panel"
                @click="toggleOrderTools"
              >
                <svg class="order-tools-toggle__icon" viewBox="0 0 20 20" aria-hidden="true">
                  <path
                    d="M3 6h8M14.5 6H17M3 10h3M8.5 10H17M3 14h9M15.5 14H17"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="1.7"
                    stroke-linecap="round"
                  />
                  <circle
                    cx="12.5"
                    cy="6"
                    r="1.7"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="1.6"
                  />
                  <circle
                    cx="6.8"
                    cy="10"
                    r="1.7"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="1.6"
                  />
                  <circle
                    cx="13.5"
                    cy="14"
                    r="1.7"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="1.6"
                  />
                </svg>
                <span>Sort &amp; filter</span>
                <span v-if="hasAdvancedFilters" class="order-tools-toggle__badge">
                  {{ advancedFilterChips.length }}
                </span>
                <svg
                  class="order-tools-toggle__chevron"
                  :class="{ 'is-open': orderToolsOpen }"
                  viewBox="0 0 16 16"
                  aria-hidden="true"
                >
                  <path
                    d="m3.5 6 4.5 4.5L12.5 6"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="1.9"
                    stroke-linecap="round"
                    stroke-linejoin="round"
                  />
                </svg>
              </button>
            </div>
          </div>

          <div v-if="hasAnyFilters" class="active-filters" aria-label="Active filters">
            <span class="active-filters__label">Active filters</span>
            <button
              v-for="chip in activeFilterChips"
              :key="chip.key"
              type="button"
              class="filter-chip"
              :aria-label="`Remove filter: ${chip.label}`"
              @click="removeFilterChip(chip.key)"
            >
              <span>{{ chip.label }}</span>
              <svg class="filter-chip__icon" viewBox="0 0 12 12" aria-hidden="true">
                <path
                  d="m2.5 2.5 7 7m0-7-7 7"
                  stroke="currentColor"
                  stroke-width="1.6"
                  stroke-linecap="round"
                />
              </svg>
            </button>
            <button type="button" class="active-filters__clear" @click="clearFilters">
              Clear all
            </button>
          </div>

          <Transition name="order-panel">
            <OrderFilterPanel
              v-if="orderToolsOpen && !isInitialLoading"
              :filters="advancedFilters"
              :sort="sortState"
              :result-count="filteredOrders.length"
              :total-count="orders.totalOrders"
              :can-reset="canResetOrderTools"
              @update:filters="handleAdvancedFiltersUpdate"
              @update:sort="handleSortUpdate"
              @reset="resetOrderTools"
              @close="closeOrderTools"
            />
          </Transition>

          <ErrorBanner
            v-if="actionError"
            title="Order update failed"
            :message="actionError"
            dismissible
            @dismiss="orders.clearActionError()"
          />

          <div v-if="showFilterEmpty" class="filter-empty">
            <p class="filter-empty__title">No orders match the current filters.</p>
            <p class="filter-empty__text">
              Try widening or clearing filters. Summary counts still reflect all loaded orders.
            </p>
            <button type="button" class="btn btn--ghost btn--sm" @click="clearFilters">
              Clear all filters
            </button>
          </div>

          <div v-if="showListComponents" class="desktop-only">
            <OrdersTable
              :orders="filteredOrders"
              :pending-ids="pendingIds"
              :today="today"
              :loading="isInitialLoading"
              :sort-field="orders.sortField"
              :sort-direction="orders.sortDirection"
              @advance="handleAdvance"
              @progress="openProgressDialog"
              @drop="openDropDialog"
              @open-document="openDocumentDialog"
              @sort="handleHeaderSort"
            />
          </div>

          <div v-if="showListComponents" class="mobile-only">
            <OrderCardList
              :orders="filteredOrders"
              :pending-ids="pendingIds"
              :today="today"
              :loading="isInitialLoading"
              @advance="handleAdvance"
              @progress="openProgressDialog"
              @drop="openDropDialog"
              @open-document="openDocumentDialog"
            />
          </div>
        </section>

        <OrderHistory
          v-if="showDashboardContent"
          :orders="history"
          :status="historyStatus"
          :error="historyError"
          @retry="orders.fetchHistory()"
          @open-document="openDocumentDialog"
        />
      </main>

      <footer class="app-footer">
        <p>Production Order Dashboard — Operations Control Room prototype</p>
        <p>Summary counts are derived from the loaded orders.</p>
      </footer>
    </div>

    <CreateOrderForm
      :open="isCreateOpen"
      @update:open="handleCreateOpenChange"
      @created="handleCreateOrdered"
    />

    <DropOrderDialog :order="dropTarget" @update:open="handleDropOpenChange" />
    <CompleteOrderDialog :order="completeTarget" @update:open="handleCompleteOpenChange" />
    <OrderProgressDialog
      :order="progressTarget"
      @update:open="handleProgressOpenChange"
      @updated="handleProgressUpdated"
    />
    <OrderDocumentDialog
      :order="documentTarget"
      @update:open="handleDocumentOpenChange"
      @updated="handleDocumentUpdated"
    />
  </template>

  <div class="live-region" role="status" aria-live="polite" aria-atomic="true">
    <span v-if="notice" :key="notice.id" class="sr-only">{{ notice.message }}</span>
  </div>

  <Transition name="toast">
    <div v-if="notice && notice.kind === 'success'" :key="notice.id" class="toast">
      <svg class="toast__icon" viewBox="0 0 16 16" aria-hidden="true">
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
      <span class="toast__message">{{ notice.message }}</span>
      <button
        type="button"
        class="toast__close"
        aria-label="Dismiss notification"
        @click="orders.clearNotice()"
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
  </Transition>
</template>

<style scoped>
.app-shell {
  display: flex;
  flex-direction: column;
  width: 100%;
  max-width: var(--content-max);
  min-height: 100vh;
  margin: 0 auto;
  padding: 0 var(--page-gutter) var(--space-8);
}

.app-main {
  flex: 1;
}

.app-main:focus {
  outline: none;
}

.orders-section {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}

.orders-section__toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: var(--space-4);
}

.orders-section__heading {
  font-size: var(--text-xl);
}

.orders-section__controls {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--space-3) var(--space-4);
}

.orders-section__meta {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--space-2) var(--space-3);
}

.orders-section__count {
  color: var(--color-text-muted);
  font-size: var(--text-sm);
  font-variant-numeric: tabular-nums;
}

.orders-section__sort-state {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  color: var(--color-text-muted);
  font-size: var(--text-sm);
  white-space: nowrap;
}

.orders-section__sort-field {
  color: var(--color-text);
  font-weight: 600;
}

.orders-section__sort-arrow {
  width: 0.6rem;
  height: 0.6rem;
  color: var(--color-text);
}

.filter-empty {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--space-2);
  padding: var(--space-5);
  border: var(--border-width) dashed var(--color-border-strong);
  background: var(--color-surface);
}

.filter-empty__title {
  font-family: var(--font-body);
  font-size: var(--text-base);
  font-weight: 700;
}

.filter-empty__text {
  color: var(--color-text-muted);
  font-size: var(--text-sm);
}

.order-tools-toggle {
  min-height: 40px;
  padding: 0.35rem 0.7rem;
  border-color: var(--color-border-strong);
  background: var(--color-surface);
  box-shadow: 2px 2px 0 var(--color-border);
  color: var(--color-text);
  transition:
    background-color var(--duration-fast) ease,
    box-shadow var(--duration-fast) ease,
    transform var(--duration-fast) ease;
}

.order-tools-toggle:hover:not(:disabled) {
  border-color: var(--color-border-strong);
  background: var(--color-surface-hover);
  color: var(--color-text);
}

.order-tools-toggle:active,
.order-tools-toggle[aria-expanded='true'] {
  box-shadow: 1px 1px 0 var(--color-border);
  transform: translate(1px, 1px);
}

.order-tools-toggle[aria-expanded='true'] {
  background: var(--color-bg-elevated);
}

.order-tools-toggle__icon {
  flex: none;
  width: 1.05rem;
  height: 1.05rem;
}

.order-tools-toggle__badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 1.35rem;
  height: 1.35rem;
  padding: 0 0.3rem;
  border: 1px solid var(--color-border);
  background: var(--color-text);
  color: var(--color-bg-elevated);
  font-family: var(--font-mono);
  font-size: 0.7rem;
  font-weight: 700;
  line-height: 1;
}

.order-tools-toggle__chevron {
  flex: none;
  width: 0.9rem;
  height: 0.9rem;
  transition: transform var(--duration-fast) ease;
}

.order-tools-toggle__chevron.is-open {
  transform: rotate(180deg);
}

.active-filters {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--space-2);
}

.active-filters__label {
  color: var(--color-text-muted);
  font-size: var(--text-xs);
  font-weight: 700;
  letter-spacing: var(--tracking-wide);
  text-transform: uppercase;
}

.filter-chip {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  min-height: 30px;
  padding: 0.15rem 0.45rem 0.15rem 0.55rem;
  border: var(--border-width) solid var(--color-border-strong);
  background: var(--color-surface);
  box-shadow: 2px 2px 0 var(--color-border);
  color: var(--color-text);
  font-family: var(--font-body);
  font-size: var(--text-xs);
  font-weight: 600;
  line-height: 1.2;
  cursor: pointer;
  transition:
    background-color var(--duration-fast) ease,
    border-color var(--duration-fast) ease,
    color var(--duration-fast) ease,
    box-shadow var(--duration-fast) ease,
    transform var(--duration-fast) ease;
}

.filter-chip:hover {
  border-color: var(--color-danger-border);
  background: var(--color-danger-soft);
  color: var(--color-danger-text);
}

.filter-chip:active {
  box-shadow: 1px 1px 0 var(--color-border);
  transform: translate(1px, 1px);
}

.filter-chip__icon {
  flex: none;
  width: 0.65rem;
  height: 0.65rem;
}

.active-filters__clear {
  min-height: 30px;
  padding: 0.15rem 0.35rem;
  border: 1px solid transparent;
  background: transparent;
  color: var(--color-text-muted);
  font-family: var(--font-body);
  font-size: var(--text-xs);
  font-weight: 600;
  text-decoration: underline;
  text-underline-offset: 0.16em;
  cursor: pointer;
}

.active-filters__clear:hover {
  color: var(--color-text);
}

.order-panel-enter-active,
.order-panel-leave-active {
  transition:
    opacity var(--duration-fast) ease,
    transform var(--duration-fast) var(--ease-out);
}

.order-panel-enter-from,
.order-panel-leave-to {
  opacity: 0;
  transform: translateY(-4px);
}

.app-footer {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: var(--space-2);
  margin-top: var(--space-12);
  padding-top: var(--space-4);
  border-top: var(--border-width) solid var(--color-border);
  color: var(--color-text-muted);
  font-size: var(--text-xs);
}

.toast {
  position: fixed;
  right: var(--space-6);
  bottom: var(--space-6);
  z-index: 60;
  display: flex;
  align-items: center;
  gap: var(--space-3);
  max-width: min(380px, calc(100vw - 2rem));
  padding: 0.7rem 0.75rem 0.7rem 1rem;
  border: var(--border-width) solid var(--color-success-border);
  border-radius: var(--radius-md);
  background: var(--color-surface-raised);
  box-shadow: var(--shadow-toast);
  color: var(--color-text);
  font-size: var(--text-base);
}

.toast__icon {
  flex: none;
  width: 1.1rem;
  height: 1.1rem;
  color: var(--color-success-text);
}

.toast__message {
  flex: 1;
  min-width: 0;
}

.toast__close {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  border: var(--border-width) solid transparent;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--color-text-muted);
}

.toast__close:hover {
  background: var(--color-surface-hover);
  color: var(--color-text);
}

.toast-enter-active,
.toast-leave-active {
  transition:
    opacity var(--duration-base) ease,
    transform var(--duration-base) var(--ease-out);
}

.toast-enter-from,
.toast-leave-to {
  opacity: 0;
  transform: translateY(8px);
}

@media (max-width: 560px) {
  .orders-section {
    gap: var(--space-3);
  }

  .orders-section__toolbar {
    flex-direction: column;
    align-items: stretch;
    gap: var(--space-3);
  }

  .orders-section__controls {
    justify-content: space-between;
    gap: var(--space-2) var(--space-3);
  }

  .orders-section__meta {
    flex-direction: column;
    align-items: flex-start;
    gap: 0.15rem;
  }

  .orders-section__sort-state {
    white-space: normal;
  }

  .filter-chip,
  .active-filters__clear {
    min-height: 36px;
  }

  .toast {
    right: var(--space-4);
    bottom: var(--space-4);
    left: var(--space-4);
    max-width: none;
  }

  .toast__close {
    width: 44px;
    height: 44px;
  }
}
</style>
