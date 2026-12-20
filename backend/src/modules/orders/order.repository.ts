import type Database from 'better-sqlite3';
import type { AcceptedDocumentMimeType } from './documentTypes.js';
import type { Order, OrderStatus, OrderUnit } from './order.schema.js';

interface OrderRow {
  id: string;
  product_name: string;
  quantity: number;
  unit: OrderUnit;
  status: OrderStatus;
  due_date: string;
  created_at: string;
  updated_at: string;
  created_by: string;
  started_by: string | null;
  completed_by: string | null;
  dropped_by: string | null;
  dropped_at: string | null;
  attachment_file_name: string | null;
  attachment_mime_type: AcceptedDocumentMimeType | null;
  attachment_size_bytes: number | null;
  attachment_updated_at: string | null;
}

export interface CreateOrderRecord {
  productName: string;
  quantity: number;
  unit: OrderUnit;
  dueDate: string;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
}

export type Awaitable<T> = T | Promise<T>;

export interface OrderRepository {
  listAll(): Awaitable<Order[]>;
  listHistory(): Awaitable<Order[]>;
  findById(id: string): Awaitable<Order | undefined>;
  create(record: CreateOrderRecord): Awaitable<Order>;
  updateStatusIfCurrent(
    id: string,
    expectedStatus: OrderStatus,
    nextStatus: OrderStatus,
    updatedAt: string,
    actor: string,
  ): Awaitable<Order | undefined>;
  dropIfActive(id: string, droppedBy: string, droppedAt: string): Awaitable<Order | undefined>;
  count(): Awaitable<number>;
  resetAll(): Awaitable<void>;
}

const ORDER_COLUMNS =
  'o.id, o.product_name, o.quantity, o.unit, o.status, o.due_date, o.created_at, o.updated_at, o.created_by, o.started_by, o.completed_by, o.dropped_by, o.dropped_at, a.file_name AS attachment_file_name, a.mime_type AS attachment_mime_type, a.size_bytes AS attachment_size_bytes, a.updated_at AS attachment_updated_at';

const ORDER_SOURCE = 'orders o LEFT JOIN order_attachments a ON a.order_id = o.id';

function toOrder(row: OrderRow): Order {
  const attachment =
    row.attachment_file_name !== null &&
    row.attachment_mime_type !== null &&
    row.attachment_size_bytes !== null &&
    row.attachment_updated_at !== null
      ? {
          fileName: row.attachment_file_name,
          mimeType: row.attachment_mime_type,
          sizeBytes: row.attachment_size_bytes,
          updatedAt: row.attachment_updated_at,
        }
      : null;
  return {
    id: row.id,
    productName: row.product_name,
    quantity: row.quantity,
    unit: row.unit,
    status: row.status,
    dueDate: row.due_date,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    createdBy: row.created_by,
    startedBy: row.started_by,
    completedBy: row.completed_by,
    droppedBy: row.dropped_by,
    droppedAt: row.dropped_at,
    attachment,
  };
}

export function createOrderRepository(db: Database.Database): OrderRepository {
  const listStatement = db.prepare(
    `SELECT ${ORDER_COLUMNS} FROM ${ORDER_SOURCE} WHERE o.dropped_at IS NULL ORDER BY o.due_date ASC, o.created_at ASC, o.id ASC`,
  );
  const listHistoryStatement = db.prepare(
    `SELECT ${ORDER_COLUMNS} FROM ${ORDER_SOURCE} WHERE o.dropped_at IS NOT NULL ORDER BY o.dropped_at DESC, o.id DESC`,
  );
  const findByIdStatement = db.prepare(
    `SELECT ${ORDER_COLUMNS} FROM ${ORDER_SOURCE} WHERE o.id = ?`,
  );
  const insertStatement = db.prepare(
    `INSERT INTO orders (id, product_name, quantity, unit, status, due_date, created_at, updated_at, created_by)
     VALUES (@id, @productName, @quantity, @unit, 'Pending', @dueDate, @createdAt, @updatedAt, @createdBy)`,
  );
  const nextSequenceStatement = db.prepare(
    `UPDATE sequences SET value = value + 1 WHERE name = 'orders' RETURNING value`,
  );
  const ensureSequenceStatement = db.prepare(
    `INSERT OR IGNORE INTO sequences (name, value) VALUES ('orders', 0)`,
  );
  const updateStatusStatement = db.prepare(
    `UPDATE orders
        SET status = @nextStatus,
            updated_at = @updatedAt,
            started_by = CASE WHEN @nextStatus = 'In Progress' THEN @actor ELSE started_by END,
            completed_by = CASE WHEN @nextStatus = 'Completed' THEN @actor ELSE completed_by END
      WHERE id = @id AND status = @expectedStatus AND dropped_at IS NULL`,
  );
  const dropStatement = db.prepare(
    `UPDATE orders
        SET dropped_at = @droppedAt, dropped_by = @droppedBy, updated_at = @droppedAt
      WHERE id = @id AND dropped_at IS NULL`,
  );
  const countStatement = db.prepare(`SELECT COUNT(*) AS count FROM orders`);
  const deleteChunksStatement = db.prepare(`DELETE FROM order_attachment_chunks`);
  const deleteAttachmentsStatement = db.prepare(`DELETE FROM order_attachments`);
  const deleteAllStatement = db.prepare(`DELETE FROM orders`);
  const resetSequenceStatement = db.prepare(`UPDATE sequences SET value = 0 WHERE name = 'orders'`);

  const createTransaction = db.transaction((record: CreateOrderRecord): Order => {
    ensureSequenceStatement.run();
    const sequenceRow = nextSequenceStatement.get() as { value: number } | undefined;
    if (!sequenceRow) throw new Error('Order ID sequence is not initialized.');
    const id = `PO-${String(sequenceRow.value).padStart(4, '0')}`;
    insertStatement.run({
      id,
      productName: record.productName,
      quantity: record.quantity,
      unit: record.unit,
      dueDate: record.dueDate,
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
      createdBy: record.createdBy,
    });
    const row = findByIdStatement.get(id) as OrderRow | undefined;
    if (!row) throw new Error('Created order could not be read back.');
    return toOrder(row);
  });

  const resetTransaction = db.transaction(() => {
    deleteChunksStatement.run();
    deleteAttachmentsStatement.run();
    deleteAllStatement.run();
    resetSequenceStatement.run();
  });

  return {
    listAll() {
      const rows = listStatement.all() as OrderRow[];
      return rows.map(toOrder);
    },
    listHistory() {
      const rows = listHistoryStatement.all() as OrderRow[];
      return rows.map(toOrder);
    },
    findById(id) {
      const row = findByIdStatement.get(id) as OrderRow | undefined;
      return row ? toOrder(row) : undefined;
    },
    create(record) {
      return createTransaction(record);
    },
    updateStatusIfCurrent(id, expectedStatus, nextStatus, updatedAt, actor) {
      const result = updateStatusStatement.run({
        id,
        expectedStatus,
        nextStatus,
        updatedAt,
        actor,
      });
      if (result.changes !== 1) return undefined;
      const row = findByIdStatement.get(id) as OrderRow | undefined;
      return row ? toOrder(row) : undefined;
    },
    dropIfActive(id, droppedBy, droppedAt) {
      const result = dropStatement.run({ id, droppedBy, droppedAt });
      if (result.changes !== 1) return undefined;
      const row = findByIdStatement.get(id) as OrderRow | undefined;
      return row ? toOrder(row) : undefined;
    },
    count() {
      const row = countStatement.get() as { count: number };
      return row.count;
    },
    resetAll() {
      resetTransaction();
    },
  };
}
