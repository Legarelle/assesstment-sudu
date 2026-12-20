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
  recordOrderProgressSchema,
  toValidationDetails,
  updateOrderStatusSchema,
  type CreateOrderInput,
  type Order,
  type OrderStatus,
} from './order.schema.js';
import type { OrderRepository } from './order.repository.js';

export interface OrderService {
  listOrders(): Promise<Order[]>;
  listHistory(): Promise<Order[]>;
  createOrder(input: unknown, actor: string): Promise<Order>;
  updateOrderStatus(id: string, input: unknown, actor: string): Promise<Order>;
  addOrderProgress(id: string, input: unknown, actor: string): Promise<Order>;
  dropOrder(id: string, actor: string): Promise<Order>;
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
    async listOrders() {
      return await repository.listAll();
    },

    async listHistory() {
      return await repository.listHistory();
    },

    async createOrder(input, actor) {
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
      return await repository.create({
        productName: data.productName,
        quantity: data.quantity,
        unit: data.unit,
        dueDate: data.dueDate,
        createdAt: timestamp,
        updatedAt: timestamp,
        createdBy: normalizeActor(actor),
      });
    },

    async updateOrderStatus(id, input, actor) {
      const parsed = updateOrderStatusSchema.safeParse(input);
      if (!parsed.success) throw new ValidationError(toValidationDetails(parsed.error));
      const requestedStatus = parsed.data.status;

      const existing = await repository.findById(id);
      if (!existing) throw new NotFoundError(`Order ${id} was not found.`);
      if (existing.droppedAt) throw new OrderDroppedError(id);

      const allowed = ALLOWED_TRANSITIONS[existing.status];
      if (!allowed.includes(requestedStatus)) {
        throw new InvalidTransitionError(
          `Invalid status transition for order ${id}: cannot change from "${existing.status}" to "${requestedStatus}".`,
        );
      }
      if (requestedStatus === 'Completed' && existing.remainingQuantity > 0) {
        throw new InvalidTransitionError(
          `Order ${id} still has ${existing.remainingQuantity} ${existing.unit} remaining. Record progress before completing it.`,
        );
      }

      const updated = await repository.updateStatusIfCurrent(
        id,
        existing.status,
        requestedStatus,
        clock().toISOString(),
        normalizeActor(actor),
      );

      if (!updated) {
        // Another request changed the order between our read and the conditional update.
        const latest = await repository.findById(id);
        if (!latest) throw new NotFoundError(`Order ${id} was not found.`);
        if (latest.droppedAt) throw new OrderDroppedError(id);
        throw new InvalidTransitionError(
          `Invalid status transition for order ${id}: cannot change from "${latest.status}" to "${requestedStatus}".`,
        );
      }

      return updated;
    },

    async addOrderProgress(id, input, actor): Promise<Order> {
      const parsed = recordOrderProgressSchema.safeParse(input);
      if (!parsed.success) throw new ValidationError(toValidationDetails(parsed.error));

      const existing = await repository.findById(id);
      if (!existing) throw new NotFoundError(`Order ${id} was not found.`);
      if (existing.droppedAt) throw new OrderDroppedError(id);
      if (existing.status !== 'In Progress') {
        throw new InvalidTransitionError(
          `Progress can only be recorded while order ${id} is In Progress.`,
        );
      }
      if (parsed.data.quantityCompleted > existing.remainingQuantity) {
        throw new ValidationError([
          {
            field: 'quantityCompleted',
            message: `Only ${existing.remainingQuantity} ${existing.unit} remain on this order.`,
          },
        ]);
      }

      const recorded = await repository.recordProgressIfWithinRemaining(
        id,
        parsed.data.quantityCompleted,
        clock().toISOString(),
        normalizeActor(actor),
      );
      if (!recorded) {
        const latest = await repository.findById(id);
        if (!latest) throw new NotFoundError(`Order ${id} was not found.`);
        if (latest.droppedAt) throw new OrderDroppedError(id);
        if (latest.status !== 'In Progress') {
          throw new InvalidTransitionError(
            `Progress can only be recorded while order ${id} is In Progress.`,
          );
        }
        if (parsed.data.quantityCompleted > latest.remainingQuantity) {
          throw new ValidationError([
            {
              field: 'quantityCompleted',
              message: `Only ${latest.remainingQuantity} ${latest.unit} remain on this order.`,
            },
          ]);
        }
        throw new InvalidTransitionError(`Progress for order ${id} could not be recorded.`);
      }

      const updated = await repository.findById(id);
      if (!updated) throw new NotFoundError(`Order ${id} was not found.`);
      return updated;
    },

    async dropOrder(id, actor) {
      const existing = await repository.findById(id);
      if (!existing) throw new NotFoundError(`Order ${id} was not found.`);
      if (existing.droppedAt) throw new AlreadyDroppedError(id);

      const dropped = await repository.dropIfActive(
        id,
        normalizeActor(actor),
        clock().toISOString(),
      );
      if (!dropped) {
        const latest = await repository.findById(id);
        if (!latest) throw new NotFoundError(`Order ${id} was not found.`);
        throw new AlreadyDroppedError(id);
      }
      return dropped;
    },
  };
}
