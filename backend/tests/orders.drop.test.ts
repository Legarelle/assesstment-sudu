import bcrypt from 'bcryptjs';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { FIXED_NOW, createTestContext, type TestContext } from './helpers.js';

const authConfig = {
  username: 'manager',
  passwordHash: bcrypt.hashSync('manager123', 4),
  jwtSecret: 'test-jwt-secret-that-is-at-least-32-chars-long',
  tokenTtlSeconds: 3600,
  passwordSaltRounds: 4,
};

async function createOrder(ctx: TestContext, productName = 'Widget A'): Promise<string> {
  const response = await request(ctx.app)
    .post('/api/orders')
    .send({ productName, quantity: 10, dueDate: '2026-05-20' });
  expect(response.status).toBe(201);
  return response.body.data.id as string;
}

describe('POST /api/orders/:id/drop and GET /api/orders/history', () => {
  let ctx: TestContext;

  beforeEach(() => {
    ctx = createTestContext({ now: FIXED_NOW });
  });

  afterEach(() => {
    ctx.close();
  });

  it('moves an order out of the active list into history with dropped attribution', async () => {
    const first = await createOrder(ctx, 'Drop me');
    await createOrder(ctx, 'Keep me');

    ctx.setNow('2026-05-01T10:00:00.000Z');
    const dropped = await request(ctx.app).post(`/api/orders/${first}/drop`);

    expect(dropped.status).toBe(200);
    expect(dropped.body.data).toMatchObject({
      id: first,
      productName: 'Drop me',
      status: 'Pending',
      droppedBy: 'local',
      droppedAt: '2026-05-01T10:00:00.000Z',
      updatedAt: '2026-05-01T10:00:00.000Z',
    });

    const active = await request(ctx.app).get('/api/orders');
    expect(active.status).toBe(200);
    expect(active.body.meta.total).toBe(1);
    expect(active.body.data.map((order: { id: string }) => order.id)).toEqual(['PO-0002']);

    const history = await request(ctx.app).get('/api/orders/history');
    expect(history.status).toBe(200);
    expect(history.body.meta.total).toBe(1);
    expect(history.body.data[0]).toMatchObject({
      id: first,
      droppedBy: 'local',
      droppedAt: '2026-05-01T10:00:00.000Z',
    });
  });

  it('returns the history ordered by most recently dropped first', async () => {
    await createOrder(ctx, 'One');
    await createOrder(ctx, 'Two');
    await createOrder(ctx, 'Three');

    ctx.setNow('2026-05-01T10:00:00.000Z');
    await request(ctx.app).post('/api/orders/PO-0001/drop');
    ctx.setNow('2026-05-01T12:00:00.000Z');
    await request(ctx.app).post('/api/orders/PO-0003/drop');
    ctx.setNow('2026-05-01T11:00:00.000Z');
    await request(ctx.app).post('/api/orders/PO-0002/drop');

    const history = await request(ctx.app).get('/api/orders/history');
    expect(history.body.data.map((order: { id: string }) => order.id)).toEqual([
      'PO-0003',
      'PO-0002',
      'PO-0001',
    ]);
  });

  it('records the signed-in username as droppedBy and preserves earlier attribution', async () => {
    const authed = createTestContext({ now: FIXED_NOW, auth: authConfig });
    try {
      const login = await request(authed.app)
        .post('/api/auth/login')
        .send({ username: 'manager', password: 'manager123' });
      const token = login.body.data.token as string;
      const created = await request(authed.app)
        .post('/api/orders')
        .set('Authorization', `Bearer ${token}`)
        .send({ productName: 'Authed Widget', quantity: 5, dueDate: '2026-05-20' });
      const id = created.body.data.id as string;
      await request(authed.app)
        .patch(`/api/orders/${id}`)
        .set('Authorization', `Bearer ${token}`)
        .send({ status: 'In Progress' });

      authed.setNow('2026-05-01T13:00:00.000Z');
      const dropped = await request(authed.app)
        .post(`/api/orders/${id}/drop`)
        .set('Authorization', `Bearer ${token}`);

      expect(dropped.status).toBe(200);
      expect(dropped.body.data).toMatchObject({
        createdBy: 'manager',
        startedBy: 'manager',
        completedBy: null,
        droppedBy: 'manager',
        droppedAt: '2026-05-01T13:00:00.000Z',
      });
    } finally {
      authed.close();
    }
  });

  it('can drop an order that is already In Progress or Completed', async () => {
    const inProgressId = await createOrder(ctx, 'In progress');
    const completedId = await createOrder(ctx, 'Completed');
    await request(ctx.app).patch(`/api/orders/${inProgressId}`).send({ status: 'In Progress' });
    await request(ctx.app).patch(`/api/orders/${completedId}`).send({ status: 'In Progress' });
    await request(ctx.app)
      .post(`/api/orders/${completedId}/progress`)
      .send({ quantityCompleted: 10 });
    await request(ctx.app).patch(`/api/orders/${completedId}`).send({ status: 'Completed' });

    expect((await request(ctx.app).post(`/api/orders/${inProgressId}/drop`)).status).toBe(200);
    expect((await request(ctx.app).post(`/api/orders/${completedId}/drop`)).status).toBe(200);
    expect((await request(ctx.app).get('/api/orders')).body.meta.total).toBe(0);
    expect((await request(ctx.app).get('/api/orders/history')).body.meta.total).toBe(2);
  });

  it('rejects dropping an order twice with 409 ALREADY_DROPPED', async () => {
    const id = await createOrder(ctx);
    expect((await request(ctx.app).post(`/api/orders/${id}/drop`)).status).toBe(200);

    const second = await request(ctx.app).post(`/api/orders/${id}/drop`);
    expect(second.status).toBe(409);
    expect(second.body).toEqual({
      error: { code: 'ALREADY_DROPPED', message: `Order ${id} is already in history.` },
    });
  });

  it('rejects status changes on a dropped order with 409 ORDER_DROPPED', async () => {
    const id = await createOrder(ctx);
    await request(ctx.app).post(`/api/orders/${id}/drop`);

    for (const status of ['In Progress', 'Completed']) {
      const response = await request(ctx.app).patch(`/api/orders/${id}`).send({ status });
      expect(response.status).toBe(409);
      expect(response.body).toEqual({
        error: {
          code: 'ORDER_DROPPED',
          message: `Order ${id} is in history and cannot be changed.`,
        },
      });
    }
  });

  it('returns 404 NOT_FOUND when dropping an unknown order', async () => {
    const response = await request(ctx.app).post('/api/orders/PO-9999/drop');

    expect(response.status).toBe(404);
    expect(response.body).toEqual({
      error: { code: 'NOT_FOUND', message: 'Order PO-9999 was not found.' },
    });
  });

  it('still validates the status before reporting that a dropped order cannot change', async () => {
    const id = await createOrder(ctx);
    await request(ctx.app).post(`/api/orders/${id}/drop`);

    const response = await request(ctx.app).patch(`/api/orders/${id}`).send({ status: 'Shipped' });
    expect(response.status).toBe(422);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('allows only one of two simultaneous drops to succeed', async () => {
    const id = await createOrder(ctx);

    const responses = await Promise.all([
      request(ctx.app).post(`/api/orders/${id}/drop`),
      request(ctx.app).post(`/api/orders/${id}/drop`),
    ]);

    expect(responses.map((response) => response.status).sort()).toEqual([200, 409]);
    expect((await request(ctx.app).get('/api/orders/history')).body.meta.total).toBe(1);
  });

  it('requires authentication when auth is enabled', async () => {
    const authed = createTestContext({ auth: authConfig });
    try {
      expect((await request(authed.app).get('/api/orders/history')).status).toBe(401);
      expect((await request(authed.app).post('/api/orders/PO-0001/drop')).status).toBe(401);
    } finally {
      authed.close();
    }
  });

  it('keeps dropped orders in the database and out of new ID allocation', async () => {
    const first = await createOrder(ctx);
    await request(ctx.app).post(`/api/orders/${first}/drop`);
    const next = await request(ctx.app).post('/api/orders').send({
      productName: 'After drop',
      quantity: 1,
      dueDate: '2026-05-21',
    });

    expect(next.body.data.id).toBe('PO-0002');
    const row = ctx.db
      .prepare('SELECT dropped_at, dropped_by FROM orders WHERE id = ?')
      .get(first) as {
      dropped_at: string | null;
      dropped_by: string | null;
    };
    expect(row.dropped_at).toBe(FIXED_NOW);
    expect(row.dropped_by).toBe('local');
  });
});
