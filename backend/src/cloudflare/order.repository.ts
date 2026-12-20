import type { CreateOrderRecord, OrderRepository } from '../modules/orders/order.repository.js';
import type { AcceptedDocumentMimeType } from '../modules/orders/documentTypes.js';
import type {
  Order,
  OrderProgressUpdate,
  OrderStatus,
  OrderUnit,
} from '../modules/orders/order.schema.js';
import type { D1Database } from './d1.types.js';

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

function groupProgress(rows: OrderProgressRow[]): Map<string, OrderProgressRow[]> {
  const grouped = new Map<string, OrderProgressRow[]>();
  for (const row of rows) {
    const updates = grouped.get(row.order_id) ?? [];
    updates.push(row);
    grouped.set(row.order_id, updates);
  }
  return grouped;
}

async function selectOrder(db: D1Database, id: string): Promise<Order | undefined> {
  const row = await db
    .prepare(`SELECT ${ORDER_COLUMNS} FROM ${ORDER_SOURCE} WHERE o.id = ?`)
    .bind(id)
    .first<OrderRow>();
  if (!row) return undefined;
  const progressResult = await db
    .prepare(
      `SELECT id, order_id, quantity_completed, created_at, created_by
         FROM order_progress WHERE order_id = ? ORDER BY id ASC`,
    )
    .bind(id)
    .all<OrderProgressRow>();
  if (!progressResult.success) {
    throw new Error(progressResult.error ?? `Could not read progress for D1 order ${id}.`);
  }
  return toOrder(row, progressResult.results ?? []);
}

export function createD1OrderRepository(db: D1Database): OrderRepository {
  return {
    async listAll() {
      const result = await db
        .prepare(
          `SELECT ${ORDER_COLUMNS} FROM ${ORDER_SOURCE} WHERE o.dropped_at IS NULL ORDER BY o.due_date ASC, o.created_at ASC, o.id ASC`,
        )
        .all<OrderRow>();
      if (!result.success) throw new Error(result.error ?? 'Could not list D1 orders.');
      const progressResult = await db
        .prepare(
          `SELECT p.id, p.order_id, p.quantity_completed, p.created_at, p.created_by
             FROM order_progress p
             JOIN orders o ON o.id = p.order_id
            WHERE o.dropped_at IS NULL
            ORDER BY p.id ASC`,
        )
        .all<OrderProgressRow>();
      if (!progressResult.success) {
        throw new Error(progressResult.error ?? 'Could not list D1 order progress.');
      }
      const groupedProgress = groupProgress(progressResult.results ?? []);
      return (result.results ?? []).map((row) => toOrder(row, groupedProgress.get(row.id) ?? []));
    },

    async listHistory() {
      const result = await db
        .prepare(
          `SELECT ${ORDER_COLUMNS} FROM ${ORDER_SOURCE} WHERE o.dropped_at IS NOT NULL ORDER BY o.dropped_at DESC, o.id DESC`,
        )
        .all<OrderRow>();
      if (!result.success) throw new Error(result.error ?? 'Could not list D1 order history.');
      const progressResult = await db
        .prepare(
          `SELECT p.id, p.order_id, p.quantity_completed, p.created_at, p.created_by
             FROM order_progress p
             JOIN orders o ON o.id = p.order_id
            WHERE o.dropped_at IS NOT NULL
            ORDER BY p.id ASC`,
        )
        .all<OrderProgressRow>();
      if (!progressResult.success) {
        throw new Error(progressResult.error ?? 'Could not list D1 order history progress.');
      }
      const groupedProgress = groupProgress(progressResult.results ?? []);
      return (result.results ?? []).map((row) => toOrder(row, groupedProgress.get(row.id) ?? []));
    },

    findById(id) {
      return selectOrder(db, id);
    },

    async create(record: CreateOrderRecord) {
      const results = await db.batch([
        db.prepare(`INSERT OR IGNORE INTO sequences (name, value) VALUES ('orders', 0)`),
        db.prepare(`UPDATE sequences SET value = value + 1 WHERE name = 'orders'`),
        db
          .prepare(
            `INSERT INTO orders (id, product_name, quantity, unit, status, due_date, created_at, updated_at, created_by)
             SELECT 'PO-' || printf('%04d', value), ?, ?, ?, 'Pending', ?, ?, ?, ?
             FROM sequences WHERE name = 'orders'`,
          )
          .bind(
            record.productName,
            record.quantity,
            record.unit,
            record.dueDate,
            record.createdAt,
            record.updatedAt,
            record.createdBy,
          ),
      ]);
      const inserted = results[2];
      if (!inserted?.success || inserted.meta.last_row_id === undefined) {
        throw new Error(inserted?.error ?? 'Created D1 order could not be located.');
      }

      const row = await db
        .prepare(`SELECT ${ORDER_COLUMNS} FROM ${ORDER_SOURCE} WHERE o.rowid = ?`)
        .bind(inserted.meta.last_row_id)
        .first<OrderRow>();
      if (!row) throw new Error('Created D1 order could not be read back.');
      return toOrder(row);
    },

    async updateStatusIfCurrent(id, expectedStatus, nextStatus, updatedAt, actor) {
      const result = await db
        .prepare(
          `UPDATE orders
              SET status = ?,
                  updated_at = ?,
                  started_by = CASE WHEN ? = 'In Progress' THEN ? ELSE started_by END,
                  completed_by = CASE WHEN ? = 'Completed' THEN ? ELSE completed_by END
            WHERE id = ? AND status = ? AND dropped_at IS NULL`,
        )
        .bind(nextStatus, updatedAt, nextStatus, actor, nextStatus, actor, id, expectedStatus)
        .run();
      if (!result.success) throw new Error(result.error ?? 'Could not update D1 order status.');
      if (result.meta.changes !== 1) return undefined;
      return selectOrder(db, id);
    },

    async recordProgressIfWithinRemaining(id, quantityCompleted, createdAt, createdBy) {
      const result = await db
        .prepare(
          `INSERT INTO order_progress (order_id, quantity_completed, created_at, created_by)
           SELECT ?, ?, ?, ?
            WHERE EXISTS (
              SELECT 1
                FROM orders o
               WHERE o.id = ?
                 AND o.status = 'In Progress'
                 AND o.dropped_at IS NULL
                 AND ? <= o.quantity - COALESCE(
                   (SELECT SUM(quantity_completed) FROM order_progress WHERE order_id = o.id),
                   0
                 )
            )`,
        )
        .bind(id, quantityCompleted, createdAt, createdBy, id, quantityCompleted)
        .run();
      if (!result.success) throw new Error(result.error ?? 'Could not record D1 order progress.');
      return result.meta.changes === 1;
    },

    async dropIfActive(id, droppedBy, droppedAt) {
      const result = await db
        .prepare(
          `UPDATE orders
              SET dropped_at = ?, dropped_by = ?, updated_at = ?
            WHERE id = ? AND dropped_at IS NULL`,
        )
        .bind(droppedAt, droppedBy, droppedAt, id)
        .run();
      if (!result.success) throw new Error(result.error ?? 'Could not move D1 order to history.');
      if (result.meta.changes !== 1) return undefined;
      return selectOrder(db, id);
    },

    async count() {
      const row = await db
        .prepare('SELECT COUNT(*) AS count FROM orders')
        .first<{ count: number }>();
      if (!row) throw new Error('Could not count D1 orders.');
      return row.count;
    },

    async resetAll() {
      const results = await db.batch([
        db.prepare('DELETE FROM order_attachment_chunks'),
        db.prepare('DELETE FROM order_attachments'),
        db.prepare('DELETE FROM order_progress'),
        db.prepare('DELETE FROM orders'),
        db.prepare(`UPDATE sequences SET value = 0 WHERE name = 'orders'`),
      ]);
      const failed = results.find((result) => !result.success);
      if (failed) throw new Error(failed.error ?? 'Could not reset D1 orders.');
    },
  };
}
