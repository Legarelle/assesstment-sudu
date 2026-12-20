import type { CreateOrderRecord, OrderRepository } from '../modules/orders/order.repository.js';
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
}

const ORDER_COLUMNS =
  'id, product_name, quantity, unit, status, due_date, created_at, updated_at, created_by, started_by, completed_by, dropped_by, dropped_at';

function toOrder(row: OrderRow): Order {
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
  };
}

async function selectOrder(db: D1Database, id: string): Promise<Order | undefined> {
  const row = await db
    .prepare(`SELECT ${ORDER_COLUMNS} FROM orders WHERE id = ?`)
    .bind(id)
    .first<OrderRow>();
  return row ? toOrder(row) : undefined;
}

export function createD1OrderRepository(db: D1Database): OrderRepository {
  return {
    async listAll() {
      const result = await db
        .prepare(
          `SELECT ${ORDER_COLUMNS} FROM orders WHERE dropped_at IS NULL ORDER BY due_date ASC, created_at ASC, id ASC`,
        )
        .all<OrderRow>();
      if (!result.success) throw new Error(result.error ?? 'Could not list D1 orders.');
      return (result.results ?? []).map(toOrder);
    },

    async listHistory() {
      const result = await db
        .prepare(
          `SELECT ${ORDER_COLUMNS} FROM orders WHERE dropped_at IS NOT NULL ORDER BY dropped_at DESC, id DESC`,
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
        .prepare(`SELECT ${ORDER_COLUMNS} FROM orders WHERE rowid = ?`)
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
        db.prepare('DELETE FROM orders'),
        db.prepare(`UPDATE sequences SET value = 0 WHERE name = 'orders'`),
      ]);
      const failed = results.find((result) => !result.success);
      if (failed) throw new Error(failed.error ?? 'Could not reset D1 orders.');
    },
  };
}
