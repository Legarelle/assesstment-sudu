import { defineStore } from 'pinia';
import { ApiError } from '../api/client';
import {
  attachOrderDocument as attachOrderDocumentApi,
  addOrderProgress as addOrderProgressApi,
  createOrder as createOrderApi,
  dropOrder as dropOrderApi,
  fetchOrderHistory as fetchOrderHistoryApi,
  fetchOrders as fetchOrdersApi,
  removeOrderDocument as removeOrderDocumentApi,
  updateOrderStatus as updateOrderStatusApi,
} from '../api/orders';
import type { CreateOrderPayload, ErrorDetail, Order, OrderStatus } from '../types/order';
import { getDueInfo, isDueSoonBucket, toCalendarDate } from '../utils/calendarDate';
import {
  DEFAULT_SORT,
  nextSortState,
  sortOrdersBy,
  type SortDirection,
  type SortField,
  type SortState,
} from '../utils/sorting';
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
  | { ok: true; order: Order; attachmentError?: string }
  | { ok: false; message: string; fieldErrors: ErrorDetail[]; unauthorized: boolean };

export type DropOrderOutcome =
  { ok: true; order: Order } | { ok: false; message: string; unauthorized: boolean };

export type AttachmentOutcome =
  { ok: true; order: Order } | { ok: false; message: string; unauthorized: boolean };
export type ProgressOutcome =
  { ok: true; order: Order } | { ok: false; message: string; unauthorized: boolean };

function userMessage(error: unknown, fallback: string): string {
  if (error instanceof ApiError) return error.message;
  return fallback;
}

function replaceOrder(orders: Order[], updated: Order): Order[] {
  return orders.map((order) => (order.id === updated.id ? updated : order));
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
    sortField: DEFAULT_SORT.field as SortField,
    sortDirection: DEFAULT_SORT.direction as SortDirection,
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
      return sortOrdersBy(
        this.orders,
        { field: this.sortField, direction: this.sortDirection },
        this.today,
      );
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

    setSort(sort: SortState): void {
      this.sortField = sort.field;
      this.sortDirection = sort.direction;
    },

    toggleSort(field: SortField): void {
      const next = nextSortState({ field: this.sortField, direction: this.sortDirection }, field);
      this.sortField = next.field;
      this.sortDirection = next.direction;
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
      this.sortField = DEFAULT_SORT.field;
      this.sortDirection = DEFAULT_SORT.direction;
    },

    async fetchOrders(): Promise<FetchOrdersOutcome> {
      if (this.loadStatus === 'loading') return { ok: false, unauthorized: false };
      this.loadStatus = 'loading';
      this.error = null;
      this.today = toCalendarDate(new Date());
      try {
        const orders = await fetchOrdersApi();
        this.orders = orders;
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

    async createOrder(
      payload: CreateOrderPayload,
      attachment?: File | null,
    ): Promise<CreateOrderOutcome> {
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
        let savedOrder = order;
        let attachmentError: string | undefined;
        if (attachment) {
          try {
            savedOrder = await attachOrderDocumentApi(order.id, attachment);
          } catch (error) {
            if (error instanceof ApiError && error.status === 401) {
              useAuthStore().sessionExpired();
            }
            attachmentError = userMessage(
              error,
              'Unable to attach the document. Please try again.',
            );
          }
        }
        this.orders = [...this.orders, savedOrder];
        if (attachmentError) {
          this.setNotice(
            'error',
            `Order ${order.id} created, but the document could not be attached. ${attachmentError}`,
          );
        } else {
          this.setNotice(
            'success',
            attachment
              ? `Order ${order.id} created with the document attached.`
              : `Order ${order.id} created.`,
          );
        }
        return attachmentError
          ? { ok: true, order: savedOrder, attachmentError }
          : { ok: true, order: savedOrder };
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

    async attachDocument(id: string, file: File): Promise<AttachmentOutcome> {
      if (this.pendingIds.includes(id)) {
        return { ok: false, message: 'This order is already being updated.', unauthorized: false };
      }
      const existing =
        this.orders.find((order) => order.id === id) ??
        this.history.find((order) => order.id === id);
      this.pendingIds = [...this.pendingIds, id];
      try {
        const updated = await attachOrderDocumentApi(id, file);
        this.orders = replaceOrder(this.orders, updated);
        this.history = replaceOrder(this.history, updated);
        this.setNotice(
          'success',
          existing?.attachment
            ? `Document updated for order ${updated.id}.`
            : `Document attached to order ${updated.id}.`,
        );
        return { ok: true, order: updated };
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) {
          useAuthStore().sessionExpired();
          return { ok: false, message: error.message, unauthorized: true };
        }
        return {
          ok: false,
          message: userMessage(error, 'Unable to attach the document. Please try again.'),
          unauthorized: false,
        };
      } finally {
        this.pendingIds = this.pendingIds.filter((pendingId) => pendingId !== id);
      }
    },

    async removeDocument(id: string): Promise<AttachmentOutcome> {
      if (this.pendingIds.includes(id)) {
        return { ok: false, message: 'This order is already being updated.', unauthorized: false };
      }
      this.pendingIds = [...this.pendingIds, id];
      try {
        const updated = await removeOrderDocumentApi(id);
        this.orders = replaceOrder(this.orders, updated);
        this.history = replaceOrder(this.history, updated);
        this.setNotice('success', `Document removed from order ${updated.id}.`);
        return { ok: true, order: updated };
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) {
          useAuthStore().sessionExpired();
          return { ok: false, message: error.message, unauthorized: true };
        }
        return {
          ok: false,
          message: userMessage(error, 'Unable to remove the document. Please try again.'),
          unauthorized: false,
        };
      } finally {
        this.pendingIds = this.pendingIds.filter((pendingId) => pendingId !== id);
      }
    },

    async addProgress(id: string, quantityCompleted: number): Promise<ProgressOutcome> {
      if (this.pendingIds.includes(id)) {
        return { ok: false, message: 'This order is already being updated.', unauthorized: false };
      }
      this.pendingIds = [...this.pendingIds, id];
      try {
        const updated = await addOrderProgressApi(id, quantityCompleted);
        this.orders = replaceOrder(this.orders, updated);
        this.history = replaceOrder(this.history, updated);
        this.setNotice(
          'success',
          `Logged ${quantityCompleted} ${updated.unit} for order ${updated.id}. ${updated.remainingQuantity} ${updated.unit} remaining.`,
        );
        return { ok: true, order: updated };
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) {
          useAuthStore().sessionExpired();
          return { ok: false, message: error.message, unauthorized: true };
        }
        return {
          ok: false,
          message: userMessage(error, 'Unable to record progress. Please try again.'),
          unauthorized: false,
        };
      } finally {
        this.pendingIds = this.pendingIds.filter((pendingId) => pendingId !== id);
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
