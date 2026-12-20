import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { FIXED_NOW, createTestContext, type TestContext } from './helpers.js';

async function createOrder(ctx: TestContext, productName = 'Widget A'): Promise<string> {
  const response = await request(ctx.app)
    .post('/api/orders')
    .send({ productName, quantity: 10, dueDate: '2026-05-20' });
  expect(response.status).toBe(201);
  return response.body.data.id as string;
}

describe('PATCH /api/orders/:id', () => {
  let ctx: TestContext;

  beforeEach(() => {
    ctx = createTestContext({ now: FIXED_NOW });
  });

  afterEach(() => {
    ctx.close();
  });

  it('moves an order from Pending to In Progress and refreshes updatedAt', async () => {
    const id = await createOrder(ctx);
    ctx.advanceMs(60 * 60 * 1000);

    const response = await request(ctx.app).patch(`/api/orders/${id}`).send({
      status: 'In Progress',
    });

    expect(response.status).toBe(200);
    expect(response.body.data).toMatchObject({
      id,
      status: 'In Progress',
      createdAt: FIXED_NOW,
      updatedAt: '2026-05-01T10:30:00.000Z',
    });

    const list = await request(ctx.app).get('/api/orders');
    expect(list.body.data[0].status).toBe('In Progress');
  });

  it('allows In Progress to Completed, then rejects every further transition', async () => {
    const id = await createOrder(ctx);

    const inProgress = await request(ctx.app)
      .patch(`/api/orders/${id}`)
      .send({ status: 'In Progress' });
    expect(inProgress.status).toBe(200);

    const prematureCompletion = await request(ctx.app)
      .patch(`/api/orders/${id}`)
      .send({ status: 'Completed' });
    expect(prematureCompletion.status).toBe(409);
    expect(prematureCompletion.body.error.message).toContain('10');
    expect(prematureCompletion.body.error.message).toContain('remaining');

    await request(ctx.app).post(`/api/orders/${id}/progress`).send({ quantityCompleted: 10 });
    ctx.advanceMs(60 * 1000);
    const completed = await request(ctx.app)
      .patch(`/api/orders/${id}`)
      .send({ status: 'Completed' });
    expect(completed.status).toBe(200);
    expect(completed.body.data).toMatchObject({
      status: 'Completed',
      completedQuantity: 10,
      remainingQuantity: 0,
    });

    for (const status of ['Pending', 'In Progress', 'Completed']) {
      const response = await request(ctx.app).patch(`/api/orders/${id}`).send({ status });
      expect(response.status).toBe(409);
      expect(response.body.error.code).toBe('INVALID_TRANSITION');
      expect(response.body.error.message).toContain('Completed');
      expect(response.body.error.message).toContain(status);
    }
  });

  it.each([
    ['Pending', 'Pending'],
    ['Pending', 'Completed'],
  ])('rejects %s -> %s with 409 INVALID_TRANSITION', async (from, to) => {
    const id = await createOrder(ctx);
    expect(from).toBe('Pending');

    const response = await request(ctx.app).patch(`/api/orders/${id}`).send({ status: to });

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('INVALID_TRANSITION');
    expect(response.body.error.message).toContain(`"${from}"`);
    expect(response.body.error.message).toContain(`"${to}"`);

    const list = await request(ctx.app).get('/api/orders');
    expect(list.body.data[0].status).toBe('Pending');
  });

  it('rejects In Progress -> In Progress and In Progress -> Pending with 409', async () => {
    const id = await createOrder(ctx);
    await request(ctx.app).patch(`/api/orders/${id}`).send({ status: 'In Progress' });

    for (const status of ['In Progress', 'Pending']) {
      const response = await request(ctx.app).patch(`/api/orders/${id}`).send({ status });
      expect(response.status).toBe(409);
      expect(response.body.error.code).toBe('INVALID_TRANSITION');
      expect(response.body.error.message).toContain('"In Progress"');
      expect(response.body.error.message).toContain(`"${status}"`);
    }
  });

  it('returns 404 NOT_FOUND for an unknown order ID', async () => {
    const response = await request(ctx.app)
      .patch('/api/orders/PO-9999')
      .send({ status: 'In Progress' });

    expect(response.status).toBe(404);
    expect(response.body).toEqual({
      error: { code: 'NOT_FOUND', message: 'Order PO-9999 was not found.' },
    });
  });

  it.each([
    ['missing status', {}],
    ['unknown status', { status: 'Shipped' }],
    ['lowercase status', { status: 'pending' }],
    ['non-string status', { status: 123 }],
  ])('rejects %s with 422 VALIDATION_ERROR', async (_label, body) => {
    const id = await createOrder(ctx);

    const response = await request(ctx.app).patch(`/api/orders/${id}`).send(body);

    expect(response.status).toBe(422);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(response.body.error.details).toEqual([expect.objectContaining({ field: 'status' })]);
  });

  it('validates the status before checking whether the order exists', async () => {
    const response = await request(ctx.app).patch('/api/orders/PO-9999').send({});

    expect(response.status).toBe(422);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('ignores unknown fields when updating status', async () => {
    const id = await createOrder(ctx);
    ctx.advanceMs(5 * 60 * 1000);

    const response = await request(ctx.app).patch(`/api/orders/${id}`).send({
      status: 'In Progress',
      updatedAt: '1999-01-01T00:00:00.000Z',
      productName: 'Changed',
    });

    expect(response.status).toBe(200);
    expect(response.body.data.productName).toBe('Widget A');
    expect(response.body.data.updatedAt).toBe('2026-05-01T09:35:00.000Z');
  });

  it('allows only one of two simultaneous transitions to succeed', async () => {
    const id = await createOrder(ctx);

    const responses = await Promise.all([
      request(ctx.app).patch(`/api/orders/${id}`).send({ status: 'In Progress' }),
      request(ctx.app).patch(`/api/orders/${id}`).send({ status: 'In Progress' }),
    ]);

    const statuses = responses.map((response) => response.status).sort();
    expect(statuses).toEqual([200, 409]);

    const list = await request(ctx.app).get('/api/orders');
    expect(list.body.data[0].status).toBe('In Progress');
  });

  it('rejects malformed JSON with 400 BAD_REQUEST', async () => {
    const response = await request(ctx.app)
      .patch('/api/orders/PO-0001')
      .set('Content-Type', 'application/json')
      .send('{"status": ');

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('BAD_REQUEST');
  });
});
