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
import OrderHistory from './components/OrderHistory.vue';
import OrdersTable from './components/OrdersTable.vue';
import PriorityInfo from './components/PriorityInfo.vue';
import SummaryStrip from './components/SummaryStrip.vue';
import { useAuthStore } from './stores/auth';
import { useOrdersStore } from './stores/orders';
import type { Order, OrderStatus } from './types/order';
import { filterOrders, ORDER_FILTER_LABELS, type OrderFilter } from './utils/filters';
import { oauthErrorMessage, parseOAuthRedirect } from './utils/oauthRedirect';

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
const activeFilter = ref<OrderFilter>('all');
let createTrigger: HTMLElement | null = null;
let dropTrigger: HTMLElement | null = null;
let completeTrigger: HTMLElement | null = null;

const showLogin = computed(() => auth.status === 'login-required');
const isInitialLoading = computed(
  () => loadStatus.value === 'idle' || loadStatus.value === 'loading',
);
const showDashboardContent = computed(() => loadStatus.value === 'ready');
const showOrdersList = computed(() => loadStatus.value === 'ready' && orders.orders.length > 0);
const filteredOrders = computed(() =>
  filterOrders(orders.sortedOrders, activeFilter.value, orders.today),
);
const showListComponents = computed(
  () => isInitialLoading.value || (showOrdersList.value && filteredOrders.value.length > 0),
);
const showFilterEmpty = computed(
  () =>
    showDashboardContent.value && activeFilter.value !== 'all' && filteredOrders.value.length === 0,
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
      isCreateOpen.value = false;
      createTrigger = null;
      dropTarget.value = null;
      dropTrigger = null;
      completeTarget.value = null;
      completeTrigger = null;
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
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  return ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName);
}

function handleShortcutKeydown(event: KeyboardEvent): void {
  if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
  if (event.key.toLowerCase() !== 'n') return;
  if (showLogin.value || isCreateOpen.value || completeTarget.value || dropTarget.value) return;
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

function handleSortChange(event: Event): void {
  const target = event.target as HTMLSelectElement;
  orders.setSortMode(target.value === 'priority' ? 'priority' : 'dueDate');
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
              <p v-if="isInitialLoading" class="orders-section__count">Loading orders…</p>
              <p v-else-if="activeFilter === 'all'" class="orders-section__count">
                {{ orders.totalOrders }} {{ orders.totalOrders === 1 ? 'order' : 'orders' }}
              </p>
              <p v-else class="orders-section__count">
                {{ filteredOrders.length }} of {{ orders.totalOrders }}
                {{ orders.totalOrders === 1 ? 'order' : 'orders' }}
              </p>
              <div v-if="!isInitialLoading" class="sort-control">
                <label class="sort-control__label" for="order-sort">Sort by</label>
                <div class="sort-control__field">
                  <select
                    id="order-sort"
                    class="sort-control__select"
                    :value="orders.sortMode"
                    @change="handleSortChange"
                  >
                    <option value="dueDate">Due date (default)</option>
                    <option value="priority">Priority score (heuristic)</option>
                  </select>
                  <svg class="sort-control__chevron" viewBox="0 0 16 16" aria-hidden="true">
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
            </div>
          </div>

          <PriorityInfo />

          <ErrorBanner
            v-if="actionError"
            title="Order update failed"
            :message="actionError"
            dismissible
            @dismiss="orders.clearActionError()"
          />

          <div v-if="showFilterEmpty" class="filter-empty">
            <p class="filter-empty__title">
              No {{ ORDER_FILTER_LABELS[activeFilter] }} orders in the queue.
            </p>
            <p class="filter-empty__text">Summary counts still reflect all loaded orders.</p>
            <button type="button" class="btn btn--ghost btn--sm" @click="handleFilterUpdate('all')">
              Show all orders
            </button>
          </div>

          <div v-if="showListComponents" class="desktop-only">
            <OrdersTable
              :orders="filteredOrders"
              :pending-ids="pendingIds"
              :today="today"
              :loading="isInitialLoading"
              @advance="handleAdvance"
              @drop="openDropDialog"
            />
          </div>

          <div v-if="showListComponents" class="mobile-only">
            <OrderCardList
              :orders="filteredOrders"
              :pending-ids="pendingIds"
              :today="today"
              :loading="isInitialLoading"
              @advance="handleAdvance"
              @drop="openDropDialog"
            />
          </div>
        </section>

        <OrderHistory
          v-if="showDashboardContent"
          :orders="history"
          :status="historyStatus"
          :error="historyError"
          @retry="orders.fetchHistory()"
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
  gap: var(--space-4);
}

.orders-section__count {
  color: var(--color-text-muted);
  font-size: var(--text-sm);
  font-variant-numeric: tabular-nums;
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

.sort-control {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
}

.sort-control__label {
  color: var(--color-text-muted);
  font-size: var(--text-sm);
  font-weight: 500;
  white-space: nowrap;
}

.sort-control__field {
  position: relative;
  display: inline-flex;
  align-items: center;
  min-width: 0;
}

.sort-control__select {
  appearance: none;
  -webkit-appearance: none;
  width: 100%;
  min-height: 40px;
  padding: 0.35rem 2.15rem 0.35rem 0.75rem;
  border: var(--border-width) solid var(--color-border-strong);
  border-radius: var(--radius-sm);
  background: var(--color-surface);
  box-shadow: 2px 2px 0 var(--color-border);
  color: var(--color-text);
  font-size: var(--text-sm);
  font-weight: 600;
  cursor: pointer;
  transition:
    background-color var(--duration-fast) ease,
    box-shadow var(--duration-fast) ease,
    transform var(--duration-fast) ease;
}

.sort-control__select:hover {
  background: var(--color-surface-hover);
}

.sort-control__select:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: 2px;
}

.sort-control__select:active {
  box-shadow: 1px 1px 0 var(--color-border);
  transform: translate(1px, 1px);
}

.sort-control__select option {
  background: var(--color-surface);
  color: var(--color-text);
}

.sort-control__chevron {
  position: absolute;
  top: 50%;
  right: 0.7rem;
  width: 0.9rem;
  height: 0.9rem;
  color: var(--color-text);
  transform: translateY(-50%);
  pointer-events: none;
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
    gap: var(--space-3);
  }

  .sort-control {
    flex: 1;
    justify-content: flex-end;
    min-width: 0;
  }

  .sort-control__field {
    flex: 1;
    min-width: 0;
  }

  .sort-control__select {
    min-width: 0;
    min-height: 44px;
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
