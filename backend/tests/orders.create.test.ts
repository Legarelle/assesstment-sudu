import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { FIXED_NOW, createTestContext, type TestContext } from './helpers.js';

describe('POST /api/orders and error handling', () => {
  let ctx: TestContext;

  beforeEach(() => {
    ctx = createTestContext({ now: FIXED_NOW });
  });

  afterEach(() => {
    ctx.close();
  });

  it('creates an order with a backend-generated ID, trimmed name, Pending status, and Location header', async () => {
    const response = await request(ctx.app).post('/api/orders').send({
      productName: '  Widget A  ',
      quantity: 120,
      dueDate: '2026-05-20',
    });

    expect(response.status).toBe(201);
    expect(response.headers.location).toBe('/api/orders/PO-0001');
    expect(response.headers['content-type']).toMatch(/application\/json/);
    expect(response.body).toEqual({
      data: {
        id: 'PO-0001',
        productName: 'Widget A',
        quantity: 120,
        completedQuantity: 0,
        remainingQuantity: 120,
        progressUpdates: [],
        unit: 'pcs',
        status: 'Pending',
        dueDate: '2026-05-20',
        createdAt: '2026-05-01T09:30:00.000Z',
        updatedAt: '2026-05-01T09:30:00.000Z',
        createdBy: 'local',
        startedBy: null,
        completedBy: null,
        droppedBy: null,
        droppedAt: null,
        attachment: null,
      },
    });
  });

  it('stores the selected unit and defaults missing units to pcs', async () => {
    const selected = await request(ctx.app).post('/api/orders').send({
      productName: 'Boxed Widget',
      quantity: 12,
      unit: 'boxes',
      dueDate: '2026-05-10',
    });
    expect(selected.status).toBe(201);
    expect(selected.body.data.unit).toBe('boxes');

    const defaulted = await request(ctx.app).post('/api/orders').send({
      productName: 'Loose Widget',
      quantity: 3,
      dueDate: '2026-05-11',
    });
    expect(defaulted.status).toBe(201);
    expect(defaulted.body.data.unit).toBe('pcs');
  });

  it('generates sequential, unique IDs', async () => {
    const first = await request(ctx.app)
      .post('/api/orders')
      .send({ productName: 'First', quantity: 1, dueDate: '2026-05-02' });
    const second = await request(ctx.app)
      .post('/api/orders')
      .send({ productName: 'Second', quantity: 2, dueDate: '2026-05-03' });

    expect(first.status).toBe(201);
    expect(second.status).toBe(201);
    expect(first.body.data.id).toBe('PO-0001');
    expect(second.body.data.id).toBe('PO-0002');
  });

  it('ignores client-supplied id, status, and timestamps', async () => {
    const response = await request(ctx.app).post('/api/orders').send({
      id: 'PO-9999',
      productName: 'Widget B',
      quantity: 5,
      dueDate: '2026-05-10',
      status: 'Completed',
      createdAt: '1999-01-01T00:00:00.000Z',
      updatedAt: '1999-01-01T00:00:00.000Z',
    });

    expect(response.status).toBe(201);
    expect(response.body.data.id).toBe('PO-0001');
    expect(response.body.data.status).toBe('Pending');
    expect(response.body.data.createdAt).toBe(FIXED_NOW);
    expect(response.body.data.updatedAt).toBe(FIXED_NOW);
  });

  it.each([
    ['empty product name', { productName: '', quantity: 1, dueDate: '2026-05-20' }, 'productName'],
    [
      'whitespace product name',
      { productName: '   ', quantity: 1, dueDate: '2026-05-20' },
      'productName',
    ],
    [
      'product name over 120 characters',
      { productName: 'a'.repeat(121), quantity: 1, dueDate: '2026-05-20' },
      'productName',
    ],
    ['missing product name', { quantity: 1, dueDate: '2026-05-20' }, 'productName'],
    ['zero quantity', { productName: 'Widget', quantity: 0, dueDate: '2026-05-20' }, 'quantity'],
    [
      'negative quantity',
      { productName: 'Widget', quantity: -3, dueDate: '2026-05-20' },
      'quantity',
    ],
    [
      'decimal quantity',
      { productName: 'Widget', quantity: 1.5, dueDate: '2026-05-20' },
      'quantity',
    ],
    [
      'numeric string quantity',
      { productName: 'Widget', quantity: '12', dueDate: '2026-05-20' },
      'quantity',
    ],
    ['missing quantity', { productName: 'Widget', dueDate: '2026-05-20' }, 'quantity'],
    [
      'quantity above the upper bound',
      { productName: 'Widget', quantity: 1_000_001, dueDate: '2026-05-20' },
      'quantity',
    ],
    [
      'unsupported unit',
      { productName: 'Widget', quantity: 1, unit: 'lightyears', dueDate: '2026-05-20' },
      'unit',
    ],
    [
      'non-string unit',
      { productName: 'Widget', quantity: 1, unit: 5, dueDate: '2026-05-20' },
      'unit',
    ],
    ['missing due date', { productName: 'Widget', quantity: 1 }, 'dueDate'],
    [
      'non-padded due date',
      { productName: 'Widget', quantity: 1, dueDate: '2026-5-20' },
      'dueDate',
    ],
    [
      'impossible due date',
      { productName: 'Widget', quantity: 1, dueDate: '2026-02-30' },
      'dueDate',
    ],
    ['past due date', { productName: 'Widget', quantity: 1, dueDate: '2026-04-30' }, 'dueDate'],
  ])('rejects %s with a 422 validation error', async (_label, body, field) => {
    const response = await request(ctx.app).post('/api/orders').send(body);

    expect(response.status).toBe(422);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(response.body.error.message).toBe('Request validation failed.');
    expect(response.body.error.details).toEqual(
      expect.arrayContaining([expect.objectContaining({ field })]),
    );

    const list = await request(ctx.app).get('/api/orders');
    expect(list.body.meta.total).toBe(0);
  });

  it('returns a clear message for past dates and allows the current date', async () => {
    const past = await request(ctx.app)
      .post('/api/orders')
      .send({ productName: 'Widget', quantity: 1, dueDate: '2026-04-30' });
    expect(past.status).toBe(422);
    expect(past.body.error.details).toEqual([
      { field: 'dueDate', message: 'Due date cannot be in the past.' },
    ]);

    const today = await request(ctx.app)
      .post('/api/orders')
      .send({ productName: 'Widget', quantity: 1, dueDate: '2026-05-01' });
    expect(today.status).toBe(201);
    expect(today.body.data.dueDate).toBe('2026-05-01');
  });

  it('reports all invalid fields in one validation response', async () => {
    const response = await request(ctx.app)
      .post('/api/orders')
      .send({ productName: '', quantity: 0, dueDate: '2026-02-30' });

    expect(response.status).toBe(422);
    const fields = response.body.error.details.map((detail: { field: string }) => detail.field);
    expect(fields.sort()).toEqual(['dueDate', 'productName', 'quantity']);
  });

  it('accepts boundary values', async () => {
    const response = await request(ctx.app)
      .post('/api/orders')
      .send({
        productName: 'p'.repeat(120),
        quantity: 1_000_000,
        dueDate: '2026-05-02',
      });
    expect(response.status).toBe(201);
    expect(response.body.data.productName).toHaveLength(120);
    expect(response.body.data.quantity).toBe(1_000_000);
  });

  it('rejects malformed JSON with 400 BAD_REQUEST in the shared error shape', async () => {
    const response = await request(ctx.app)
      .post('/api/orders')
      .set('Content-Type', 'application/json')
      .send('{"productName": "Widget", ');

    expect(response.status).toBe(400);
    expect(response.body).toEqual({
      error: { code: 'BAD_REQUEST', message: 'Request body is malformed.' },
    });
  });

  it('rejects non-object JSON bodies with 422 VALIDATION_ERROR', async () => {
    const response = await request(ctx.app)
      .post('/api/orders')
      .set('Content-Type', 'application/json')
      .send('[1, 2, 3]');

    expect(response.status).toBe(422);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(response.body.error.details).toEqual([
      { field: 'body', message: 'Request body must be a JSON object.' },
    ]);
  });

  it('returns 404 NOT_FOUND for unknown routes', async () => {
    const response = await request(ctx.app).get('/api/unknown');

    expect(response.status).toBe(404);
    expect(response.body).toEqual({
      error: { code: 'NOT_FOUND', message: 'Route GET /api/unknown was not found.' },
    });
  });

  it('exposes a public health check', async () => {
    const response = await request(ctx.app).get('/api/health');
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: 'ok' });
  });
});
