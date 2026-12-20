import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createTestContext, type TestContext } from './helpers.js';

describe('GET /api/orders', () => {
  let ctx: TestContext;

  beforeEach(() => {
    ctx = createTestContext({ now: '2026-05-01T08:00:00.000Z' });
  });

  afterEach(() => {
    ctx.close();
  });

  it('returns the documented empty shape', async () => {
    const response = await request(ctx.app).get('/api/orders');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ data: [], meta: { total: 0 } });
  });

  it('sorts by due date, then creation time, then ID, and returns the documented fields', async () => {
    const create = async (productName: string, dueDate: string) =>
      request(ctx.app).post('/api/orders').send({ productName, quantity: 10, dueDate });

    await create('Same-day PO-0001', '2026-05-10');
    ctx.setNow('2026-05-01T09:00:00.000Z');
    await create('Later PO-0002', '2026-05-10');
    await create('Same-time PO-0003', '2026-05-10');
    await create('Far PO-0004', '2026-06-01');
    await create('Earliest PO-0005', '2026-05-05');

    const response = await request(ctx.app).get('/api/orders');

    expect(response.status).toBe(200);
    expect(response.body.meta).toEqual({ total: 5 });
    expect(response.body.data.map((order: { id: string }) => order.id)).toEqual([
      'PO-0005',
      'PO-0001',
      'PO-0002',
      'PO-0003',
      'PO-0004',
    ]);
    for (const order of response.body.data) {
      expect(Object.keys(order).sort()).toEqual([
        'attachment',
        'completedBy',
        'completedQuantity',
        'createdAt',
        'createdBy',
        'droppedAt',
        'droppedBy',
        'dueDate',
        'id',
        'productName',
        'progressUpdates',
        'quantity',
        'remainingQuantity',
        'startedBy',
        'status',
        'unit',
        'updatedAt',
      ]);
      expect(order.unit).toBe('pcs');
      expect(order.dueDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(order.createdAt).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    }
  });

  it('creates SQLite constraints that reject invalid rows even if validation is bypassed', () => {
    const insert = ctx.db.prepare(
      `INSERT INTO orders (id, product_name, quantity, status, due_date, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    );
    expect(() => insert.run('PO-X1', '   ', 1, 'Pending', '2026-05-10', 'now', 'now')).toThrow();
    expect(() => insert.run('PO-X2', 'Widget', 0, 'Pending', '2026-05-10', 'now', 'now')).toThrow();
    expect(() => insert.run('PO-X3', 'Widget', 1, 'Shipped', '2026-05-10', 'now', 'now')).toThrow();
    const insertWithUnit = ctx.db.prepare(
      `INSERT INTO orders (id, product_name, quantity, unit, status, due_date, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    expect(() =>
      insertWithUnit.run('PO-X4', 'Widget', 1, 'lightyears', 'Pending', '2026-05-10', 'now', 'now'),
    ).toThrow();
  });
});
