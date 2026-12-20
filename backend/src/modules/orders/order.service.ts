import {
  AlreadyDroppedError,
  InvalidTransitionError,
  NotFoundError,
  OrderDroppedError,
  ValidationError,
} from '../../errors.js';
import { isValidCalendarDate, toUtcCalendarDate } from '../../lib/calendarDate.js';
import {
  createOrderSchema,
  toValidationDetails,
  updateOrderStatusSchema,
  type CreateOrderInput,
  type Order,
  type OrderStatus,
} from './order.schema.js';
import type { OrderRepository } from './order.repository.js';

export interface OrderService {
  listOrders(): Order[];
  listHistory(): Order[];
  createOrder(input: unknown, actor: string): Order;
  updateOrderStatus(id: string, input: unknown, actor: string): Order;
  dropOrder(id: string, actor: string): Order;
}

const ALLOWED_TRANSITIONS: Record<OrderStatus, readonly OrderStatus[]> = {
  Pending: ['In Progress'],
  'In Progress': ['Completed'],
  Completed: [],
};

const ACTOR_MAX_LENGTH = 80;

function normalizeActor(actor: string): string {
  const trimmed = actor.trim();
  return (trimmed || 'local').slice(0, ACTOR_MAX_LENGTH);
}

function extractDueDate(input: unknown): string | null {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) return null;
  const value = (input as { dueDate?: unknown }).dueDate;
  return typeof value === 'string' ? value : null;
}

export function createOrderService(dependencies: {
  repository: OrderRepository;
  clock: () => Date;
}): OrderService {
  const { repository, clock } = dependencies;

  return {
    listOrders() {
      return repository.listAll();
    },

    listHistory() {
      return repository.listHistory();
    },

    createOrder(input, actor) {
      const parsed = createOrderSchema.safeParse(input);
      const details = parsed.success ? [] : toValidationDetails(parsed.error);

      const today = toUtcCalendarDate(clock());
      const rawDueDate = extractDueDate(input);
      const dueDateFailedSchema = details.some((detail) => detail.field === 'dueDate');
      if (
        rawDueDate &&
        isValidCalendarDate(rawDueDate) &&
        rawDueDate < today &&
        !dueDateFailedSchema
      ) {
        details.push({ field: 'dueDate', message: 'Due date cannot be in the past.' });
      }

      if (!parsed.success) throw new ValidationError(details);
      if (details.length > 0) throw new ValidationError(details);

      const data: CreateOrderInput = parsed.data;
      const timestamp = clock().toISOString();
      return repository.create({
        productName: data.productName,
        quantity: data.quantity,
        unit: data.unit,
        dueDate: data.dueDate,
        createdAt: timestamp,
        updatedAt: timestamp,
        createdBy: normalizeActor(actor),
      });
    },

    updateOrderStatus(id, input, actor) {
      const parsed = updateOrderStatusSchema.safeParse(input);
      if (!parsed.success) throw new ValidationError(toValidationDetails(parsed.error));
      const requestedStatus = parsed.data.status;

      const existing = repository.findById(id);
      if (!existing) throw new NotFoundError(`Order ${id} was not found.`);
      if (existing.droppedAt) throw new OrderDroppedError(id);

      const allowed = ALLOWED_TRANSITIONS[existing.status];
      if (!allowed.includes(requestedStatus)) {
        throw new InvalidTransitionError(
          `Invalid status transition for order ${id}: cannot change from "${existing.status}" to "${requestedStatus}".`,
        );
      }

      const updated = repository.updateStatusIfCurrent(
        id,
        existing.status,
        requestedStatus,
        clock().toISOString(),
        normalizeActor(actor),
      );

      if (!updated) {
        // Another request changed the order between our read and the conditional update.
        const latest = repository.findById(id);
        if (!latest) throw new NotFoundError(`Order ${id} was not found.`);
        if (latest.droppedAt) throw new OrderDroppedError(id);
        throw new InvalidTransitionError(
          `Invalid status transition for order ${id}: cannot change from "${latest.status}" to "${requestedStatus}".`,
        );
      }

      return updated;
    },

    dropOrder(id, actor) {
      const existing = repository.findById(id);
      if (!existing) throw new NotFoundError(`Order ${id} was not found.`);
      if (existing.droppedAt) throw new AlreadyDroppedError(id);

      const dropped = repository.dropIfActive(id, normalizeActor(actor), clock().toISOString());
      if (!dropped) {
        const latest = repository.findById(id);
        if (!latest) throw new NotFoundError(`Order ${id} was not found.`);
        throw new AlreadyDroppedError(id);
      }
      return dropped;
    },
  };
}
