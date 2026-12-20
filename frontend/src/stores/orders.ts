import { defineStore } from 'pinia';
import { ApiError } from '../api/client';
import {
  createOrder as createOrderApi,
  dropOrder as dropOrderApi,
  fetchOrderHistory as fetchOrderHistoryApi,
  fetchOrders as fetchOrdersApi,
  updateOrderStatus as updateOrderStatusApi,
} from '../api/orders';
import type { CreateOrderPayload, ErrorDetail, Order, OrderStatus } from '../types/order';
import { getDueInfo, isDueSoonBucket, toCalendarDate } from '../utils/calendarDate';
import { sortOrders, type SortMode } from '../utils/sorting';
import { useAuthStore } from './auth';

export type LoadStatus = 'idle' | 'loading' | 'ready' | 'error';
export type NoticeKind = 'success' | 'error';

export interface Notice {
  id: number;
  kind: NoticeKind;
  message: string;
}

export interface FetchOrdersOutcome {
  ok: boolean;
  unauthorized: boolean;
}

export type CreateOrderOutcome =
  | { ok: true; order: Order }
  | { ok: false; message: string; fieldErrors: ErrorDetail[]; unauthorized: boolean };

export type DropOrderOutcome =
  | { ok: true; order: Order }
  | { ok: false; message: string; unauthorized: boolean };

function userMessage(error: unknown, fallback: string): string {
  if (error instanceof ApiError) return error.message;
  return fallback;
}

function sortHistory(orders: Order[]): Order[] {
  return [...orders].sort((a, b) => {
    const aTime = a.droppedAt ?? '';
    const bTime = b.droppedAt ?? '';
    if (aTime !== bTime) return aTime < bTime ? 1 : -1;
    if (a.id === b.id) return 0;
    return a.id < b.id ? 1 : -1;
  });
}

export const useOrdersStore = defineStore('orders', {
  state: () => ({
    orders: [] as Order[],
    loadStatus: 'idle' as LoadStatus,
    error: null as string | null,
    history: [] as Order[],
    historyStatus: 'idle' as LoadStatus,
    historyError: null as string | null,
    pendingIds: [] as string[],
    isCreating: false,
    actionError: null as string | null,
    notice: null as Notice | null,
    noticeSeq: 0,
    today: toCalendarDate(new Date()),
    sortMode: 'dueDate' as SortMode,
  }),

  getters: {
    totalOrders: (state): number => state.orders.length,
    pendingCount: (state): number => state.orders.filter((o) => o.status === 'Pending').length,
    inProgressCount: (state): number =>
      state.orders.filter((o) => o.status === 'In Progress').length,
    completedCount: (state): number => state.orders.filter((o) => o.status === 'Completed').length,

    overdueOrders(state): Order[] {
      return state.orders.filter(
        (order) =>
          order.status !== 'Completed' &&
          getDueInfo(order.dueDate, state.today, order.status).bucket === 'overdue',
      );
    },

    dueSoonOrders(state): Order[] {
      return state.orders.filter((order) => {
        if (order.status === 'Completed') return false;
        return isDueSoonBucket(getDueInfo(order.dueDate, state.today, order.status).bucket);
      });
    },

    overdueCount(): number {
      return this.overdueOrders.length;
    },

    dueSoonCount(): number {
      return this.dueSoonOrders.length;
    },

    sortedOrders(): Order[] {
      return sortOrders(this.orders, this.sortMode, this.today);
    },

    historyCount: (state): number => state.history.length,

    isPending: (state) => {
      return (id: string): boolean => state.pendingIds.includes(id);
    },
  },

  actions: {
    setNotice(kind: NoticeKind, message: string): void {
      this.noticeSeq += 1;
      this.notice = { id: this.noticeSeq, kind, message };
    },

    clearNotice(): void {
      this.notice = null;
    },

    clearActionError(): void {
      this.actionError = null;
    },

    setSortMode(mode: SortMode): void {
      this.sortMode = mode;
    },

    refreshToday(): void {
      this.today = toCalendarDate(new Date());
    },

    reset(): void {
      this.orders = [];
      this.loadStatus = 'idle';
      this.error = null;
      this.history = [];
      this.historyStatus = 'idle';
      this.historyError = null;
      this.pendingIds = [];
      this.isCreating = false;
      this.actionError = null;
      this.notice = null;
      this.sortMode = 'dueDate';
    },

    async fetchOrders(): Promise<FetchOrdersOutcome> {
      if (this.loadStatus === 'loading') return { ok: false, unauthorized: false };
      this.loadStatus = 'loading';
      this.error = null;
      this.today = toCalendarDate(new Date());
      try {
        const orders = await fetchOrdersApi();
        this.orders = sortOrders(orders, this.sortMode, this.today);
        this.loadStatus = 'ready';
        return { ok: true, unauthorized: false };
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) {
          this.loadStatus = 'idle';
          this.error = null;
          const auth = useAuthStore();
          if (auth.status === 'checking') auth.requireLogin();
          else auth.sessionExpired();
          return { ok: false, unauthorized: true };
        }
        const message = userMessage(error, 'Unable to load production orders. Please try again.');
        this.error = message;
        this.loadStatus = 'error';
        this.setNotice('error', `Could not load orders. ${message}`);
        return { ok: false, unauthorized: false };
      }
    },

    async fetchHistory(): Promise<FetchOrdersOutcome> {
      if (this.historyStatus === 'loading') return { ok: false, unauthorized: false };
      this.historyStatus = 'loading';
      this.historyError = null;
      try {
        const history = await fetchOrderHistoryApi();
        this.history = sortHistory(history);
        this.historyStatus = 'ready';
        return { ok: true, unauthorized: false };
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) {
          this.historyStatus = 'idle';
          this.historyError = null;
          const auth = useAuthStore();
          if (auth.status === 'checking') auth.requireLogin();
          else auth.sessionExpired();
          return { ok: false, unauthorized: true };
        }
        const message = userMessage(error, 'Unable to load order history. Please try again.');
        this.historyError = message;
        this.historyStatus = 'error';
        return { ok: false, unauthorized: false };
      }
    },

    async createOrder(payload: CreateOrderPayload): Promise<CreateOrderOutcome> {
      if (this.isCreating) {
        return {
          ok: false,
          message: 'An order is already being submitted.',
          fieldErrors: [],
          unauthorized: false,
        };
      }
      this.isCreating = true;
      try {
        const order = await createOrderApi(payload);
        this.orders = sortOrders([...this.orders, order], this.sortMode, this.today);
        this.setNotice('success', `Order ${order.id} created.`);
        return { ok: true, order };
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) {
          useAuthStore().sessionExpired();
          return { ok: false, message: error.message, fieldErrors: [], unauthorized: true };
        }
        const message = userMessage(error, 'Unable to create the order. Please try again.');
        this.setNotice('error', `Could not create order. ${message}`);
        return {
          ok: false,
          message,
          fieldErrors: error instanceof ApiError ? error.details : [],
          unauthorized: false,
        };
      } finally {
        this.isCreating = false;
      }
    },

    async advanceStatus(id: string, nextStatus: OrderStatus): Promise<boolean> {
      if (this.pendingIds.includes(id)) return false;
      this.pendingIds = [...this.pendingIds, id];
      this.actionError = null;
      try {
        const updated = await updateOrderStatusApi(id, nextStatus);
        this.orders = this.orders.map((order) => (order.id === updated.id ? updated : order));
        this.setNotice('success', `Order ${updated.id} moved to ${updated.status}.`);
        return true;
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) {
          useAuthStore().sessionExpired();
          return false;
        }
        const message = userMessage(error, 'Unable to update the order. Please try again.');
        this.actionError = `Could not update order ${id}: ${message}`;
        this.setNotice('error', `Could not update order ${id}. ${message}`);
        return false;
      } finally {
        this.pendingIds = this.pendingIds.filter((pendingId) => pendingId !== id);
      }
    },

    async dropOrder(id: string): Promise<DropOrderOutcome> {
      if (this.pendingIds.includes(id)) {
        return {
          ok: false,
          message: 'This order is already being updated.',
          unauthorized: false,
        };
      }
      const historyWasReady = this.historyStatus === 'ready';
      this.pendingIds = [...this.pendingIds, id];
      this.actionError = null;
      try {
        const dropped = await dropOrderApi(id);
        this.orders = this.orders.filter((order) => order.id !== dropped.id);
        this.history = sortHistory([
          dropped,
          ...this.history.filter((order) => order.id !== dropped.id),
        ]);
        this.historyStatus = 'ready';
        this.historyError = null;
        this.setNotice('success', `Order ${dropped.id} moved to history.`);
        if (!historyWasReady) void this.fetchHistory();
        return { ok: true, order: dropped };
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) {
          useAuthStore().sessionExpired();
          return { ok: false, message: error.message, unauthorized: true };
        }
        const message = userMessage(error, 'Unable to drop the order. Please try again.');
        this.actionError = `Could not drop order ${id}: ${message}`;
        this.setNotice('error', `Could not drop order ${id}. ${message}`);
        return { ok: false, message, unauthorized: false };
      } finally {
        this.pendingIds = this.pendingIds.filter((pendingId) => pendingId !== id);
      }
    },
  },
});
