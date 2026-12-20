import type Database from 'better-sqlite3';
import type { AcceptedDocumentMimeType } from './documentTypes.js';
import type { Order, OrderProgressUpdate, OrderStatus, OrderUnit } from './order.schema.js';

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

interface OrderProgressRow {
  id: number;
  order_id: string;
  quantity_completed: number;
  created_at: string;
  created_by: string;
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
  recordProgressIfWithinRemaining(
    id: string,
    quantityCompleted: number,
    createdAt: string,
    createdBy: string,
  ): Awaitable<boolean>;
  dropIfActive(id: string, droppedBy: string, droppedAt: string): Awaitable<Order | undefined>;
  count(): Awaitable<number>;
  resetAll(): Awaitable<void>;
}

const ORDER_COLUMNS =
  'o.id, o.product_name, o.quantity, o.unit, o.status, o.due_date, o.created_at, o.updated_at, o.created_by, o.started_by, o.completed_by, o.dropped_by, o.dropped_at, a.file_name AS attachment_file_name, a.mime_type AS attachment_mime_type, a.size_bytes AS attachment_size_bytes, a.updated_at AS attachment_updated_at';

const ORDER_SOURCE = 'orders o LEFT JOIN order_attachments a ON a.order_id = o.id';

function toOrder(row: OrderRow, progressRows: OrderProgressRow[] = []): Order {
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
  let completedQuantity = 0;
  const progressUpdates: OrderProgressUpdate[] = progressRows.map((progress) => {
    completedQuantity += progress.quantity_completed;
    return {
      id: progress.id,
      quantityCompleted: progress.quantity_completed,
      completedQuantity,
      remainingQuantity: Math.max(0, row.quantity - completedQuantity),
      createdAt: progress.created_at,
      createdBy: progress.created_by,
    };
  });
  if (row.status === 'Completed') completedQuantity = row.quantity;
  completedQuantity = Math.min(row.quantity, completedQuantity);
  return {
    id: row.id,
    productName: row.product_name,
    quantity: row.quantity,
    completedQuantity,
    remainingQuantity: row.quantity - completedQuantity,
    progressUpdates,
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
  const findProgressStatement = db.prepare(
    `SELECT id, order_id, quantity_completed, created_at, created_by
       FROM order_progress
      WHERE order_id = ?
      ORDER BY id ASC`,
  );
  const listActiveProgressStatement = db.prepare(
    `SELECT p.id, p.order_id, p.quantity_completed, p.created_at, p.created_by
       FROM order_progress p
       JOIN orders o ON o.id = p.order_id
      WHERE o.dropped_at IS NULL
      ORDER BY p.id ASC`,
  );
  const listHistoryProgressStatement = db.prepare(
    `SELECT p.id, p.order_id, p.quantity_completed, p.created_at, p.created_by
       FROM order_progress p
       JOIN orders o ON o.id = p.order_id
      WHERE o.dropped_at IS NOT NULL
      ORDER BY p.id ASC`,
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
  const recordProgressStatement = db.prepare(
    `INSERT INTO order_progress (order_id, quantity_completed, created_at, created_by)
     SELECT @id, @quantityCompleted, @createdAt, @createdBy
      WHERE EXISTS (
        SELECT 1
          FROM orders o
         WHERE o.id = @id
           AND o.status = 'In Progress'
           AND o.dropped_at IS NULL
           AND @quantityCompleted <= o.quantity - COALESCE(
             (SELECT SUM(quantity_completed) FROM order_progress WHERE order_id = o.id),
             0
           )
      )`,
  );
  const dropStatement = db.prepare(
    `UPDATE orders
        SET dropped_at = @droppedAt, dropped_by = @droppedBy, updated_at = @droppedAt
      WHERE id = @id AND dropped_at IS NULL`,
  );
  const countStatement = db.prepare(`SELECT COUNT(*) AS count FROM orders`);
  const deleteChunksStatement = db.prepare(`DELETE FROM order_attachment_chunks`);
  const deleteAttachmentsStatement = db.prepare(`DELETE FROM order_attachments`);
  const deleteProgressStatement = db.prepare(`DELETE FROM order_progress`);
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
    deleteProgressStatement.run();
    deleteAllStatement.run();
    resetSequenceStatement.run();
  });

  return {
    listAll() {
      const rows = listStatement.all() as OrderRow[];
      const progressRows = listActiveProgressStatement.all() as OrderProgressRow[];
      const groupedProgress = groupProgress(progressRows);
      return rows.map((row) => toOrder(row, groupedProgress.get(row.id) ?? []));
    },
    listHistory() {
      const rows = listHistoryStatement.all() as OrderRow[];
      const progressRows = listHistoryProgressStatement.all() as OrderProgressRow[];
      const groupedProgress = groupProgress(progressRows);
      return rows.map((row) => toOrder(row, groupedProgress.get(row.id) ?? []));
    },
    findById(id) {
      const row = findByIdStatement.get(id) as OrderRow | undefined;
      const progressRows = findProgressStatement.all(id) as OrderProgressRow[];
      return row ? toOrder(row, progressRows) : undefined;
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
      const progressRows = findProgressStatement.all(id) as OrderProgressRow[];
      return row ? toOrder(row, progressRows) : undefined;
    },
    recordProgressIfWithinRemaining(id, quantityCompleted, createdAt, createdBy) {
      const result = recordProgressStatement.run({ id, quantityCompleted, createdAt, createdBy });
      return result.changes === 1;
    },
    dropIfActive(id, droppedBy, droppedAt) {
      const result = dropStatement.run({ id, droppedBy, droppedAt });
      if (result.changes !== 1) return undefined;
      const row = findByIdStatement.get(id) as OrderRow | undefined;
      const progressRows = findProgressStatement.all(id) as OrderProgressRow[];
      return row ? toOrder(row, progressRows) : undefined;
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

function groupProgress(rows: OrderProgressRow[]): Map<string, OrderProgressRow[]> {
  const grouped = new Map<string, OrderProgressRow[]>();
  for (const row of rows) {
    const updates = grouped.get(row.order_id) ?? [];
    updates.push(row);
    grouped.set(row.order_id, updates);
  }
  return grouped;
}
