import type { CreateOrderRecord, OrderRepository } from '../modules/orders/order.repository.js';
import type { AcceptedDocumentMimeType } from '../modules/orders/documentTypes.js';
import type { Order, OrderStatus, OrderUnit } from '../modules/orders/order.schema.js';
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

async function selectOrder(db: D1Database, id: string): Promise<Order | undefined> {
  const row = await db
    .prepare(`SELECT ${ORDER_COLUMNS} FROM ${ORDER_SOURCE} WHERE o.id = ?`)
    .bind(id)
    .first<OrderRow>();
  return row ? toOrder(row) : undefined;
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
      return (result.results ?? []).map(toOrder);
    },

    async listHistory() {
      const result = await db
        .prepare(
          `SELECT ${ORDER_COLUMNS} FROM ${ORDER_SOURCE} WHERE o.dropped_at IS NOT NULL ORDER BY o.dropped_at DESC, o.id DESC`,
        )
        .all<OrderRow>();
      if (!result.success) throw new Error(result.error ?? 'Could not list D1 order history.');
      return (result.results ?? []).map(toOrder);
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
        db.prepare('DELETE FROM orders'),
        db.prepare(`UPDATE sequences SET value = 0 WHERE name = 'orders'`),
      ]);
      const failed = results.find((result) => !result.success);
      if (failed) throw new Error(failed.error ?? 'Could not reset D1 orders.');
    },
  };
}
