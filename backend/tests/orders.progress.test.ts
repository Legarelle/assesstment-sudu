import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { FIXED_NOW, createTestContext, type TestContext } from './helpers.js';

async function createInProgressOrder(ctx: TestContext, quantity = 20): Promise<string> {
  const created = await request(ctx.app)
    .post('/api/orders')
    .send({ productName: 'Progress Widget', quantity, dueDate: '2026-05-20' });
  expect(created.status).toBe(201);
  const id = created.body.data.id as string;
  const started = await request(ctx.app).patch(`/api/orders/${id}`).send({
    status: 'In Progress',
  });
  expect(started.status).toBe(200);
  return id;
}

describe('POST /api/orders/:id/progress', () => {
  let ctx: TestContext;

  beforeEach(() => {
    ctx = createTestContext({ now: FIXED_NOW });
  });

  afterEach(() => {
    ctx.close();
  });

  it('appends incremental progress and returns cumulative and remaining quantities', async () => {
    const id = await createInProgressOrder(ctx);
    const first = await request(ctx.app)
      .post(`/api/orders/${id}/progress`)
      .send({ quantityCompleted: 8 });
    expect(first.status).toBe(200);
    expect(first.body.data).toMatchObject({
      completedQuantity: 8,
      remainingQuantity: 12,
      progressUpdates: [
        {
          quantityCompleted: 8,
          completedQuantity: 8,
          remainingQuantity: 12,
          createdAt: FIXED_NOW,
          createdBy: 'local',
        },
      ],
    });

    ctx.advanceMs(24 * 60 * 60 * 1000);
    const second = await request(ctx.app)
      .post(`/api/orders/${id}/progress`)
      .send({ quantityCompleted: 12 });
    expect(second.status).toBe(200);
    expect(second.body.data).toMatchObject({
      completedQuantity: 20,
      remainingQuantity: 0,
      progressUpdates: [
        { quantityCompleted: 8, completedQuantity: 8, remainingQuantity: 12 },
        { quantityCompleted: 12, completedQuantity: 20, remainingQuantity: 0 },
      ],
    });
  });

  it('rejects a progress increment larger than the remaining quantity', async () => {
    const id = await createInProgressOrder(ctx);
    await request(ctx.app).post(`/api/orders/${id}/progress`).send({ quantityCompleted: 8 });

    const response = await request(ctx.app)
      .post(`/api/orders/${id}/progress`)
      .send({ quantityCompleted: 13 });

    expect(response.status).toBe(422);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(response.body.error.details).toEqual([
      {
        field: 'quantityCompleted',
        message: 'Only 12 pcs remain on this order.',
      },
    ]);
  });

  it.each([0, -1, 1.5, '2'])('rejects invalid quantityCompleted value %s', async (value) => {
    const id = await createInProgressOrder(ctx);
    const response = await request(ctx.app)
      .post(`/api/orders/${id}/progress`)
      .send({ quantityCompleted: value });
    expect(response.status).toBe(422);
    expect(response.body.error.details[0].field).toBe('quantityCompleted');
  });

  it('does not allow progress before an order is In Progress', async () => {
    const created = await request(ctx.app)
      .post('/api/orders')
      .send({ productName: 'Pending Widget', quantity: 5, dueDate: '2026-05-20' });

    const response = await request(ctx.app)
      .post(`/api/orders/${created.body.data.id}/progress`)
      .send({ quantityCompleted: 1 });

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('INVALID_TRANSITION');
    expect(response.body.error.message).toContain('In Progress');
  });

  it('allows only one concurrent increment to consume the same remaining quantity', async () => {
    const id = await createInProgressOrder(ctx, 12);
    const responses = await Promise.all([
      request(ctx.app).post(`/api/orders/${id}/progress`).send({ quantityCompleted: 12 }),
      request(ctx.app).post(`/api/orders/${id}/progress`).send({ quantityCompleted: 12 }),
    ]);

    expect(responses.map((response) => response.status).sort()).toEqual([200, 422]);
    const latest = await request(ctx.app).get('/api/orders');
    expect(latest.body.data[0]).toMatchObject({
      completedQuantity: 12,
      remainingQuantity: 0,
      progressUpdates: [{ quantityCompleted: 12 }],
    });
  });

  it('treats legacy completed orders without progress entries as fully complete', async () => {
    const id = await createInProgressOrder(ctx, 12);
    ctx.db.prepare("UPDATE orders SET status = 'Completed' WHERE id = ?").run(id);

    const response = await request(ctx.app).get('/api/orders');

    expect(response.body.data[0]).toMatchObject({
      id,
      status: 'Completed',
      quantity: 12,
      completedQuantity: 12,
      remainingQuantity: 0,
      progressUpdates: [],
    });
  });
});
