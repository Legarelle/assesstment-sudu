import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';
import { createTestContext } from './helpers.js';

describe('SQLite persistence', () => {
  const tempDirs: string[] = [];

  afterEach(() => {
    for (const dir of tempDirs.splice(0)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('keeps orders and status changes after reopening the database file', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sudu-orders-'));
    tempDirs.push(dir);
    const dbPath = path.join(dir, 'orders.db');

    const first = createTestContext({ dbPath, now: '2026-05-01T09:00:00.000Z' });
    const created = await request(first.app).post('/api/orders').send({
      productName: 'Persistent Widget',
      quantity: 25,
      dueDate: '2026-05-20',
    });
    expect(created.status).toBe(201);
    const id = created.body.data.id as string;

    const advanced = await request(first.app)
      .patch(`/api/orders/${id}`)
      .send({ status: 'In Progress' });
    expect(advanced.status).toBe(200);
    first.close();

    const second = createTestContext({ dbPath, now: '2026-05-02T09:00:00.000Z' });
    const listed = await request(second.app).get('/api/orders');
    expect(listed.status).toBe(200);
    expect(listed.body.meta.total).toBe(1);
    expect(listed.body.data[0]).toMatchObject({
      id,
      productName: 'Persistent Widget',
      quantity: 25,
      status: 'In Progress',
      dueDate: '2026-05-20',
    });

    const secondOrder = await request(second.app).post('/api/orders').send({
      productName: 'Second Widget',
      quantity: 5,
      dueDate: '2026-05-21',
    });
    expect(secondOrder.body.data.id).toBe('PO-0002');
    second.close();

    const third = createTestContext({ dbPath, now: '2026-05-03T09:00:00.000Z' });
    const listedAgain = await request(third.app).get('/api/orders');
    expect(listedAgain.body.meta.total).toBe(2);
    third.close();
  });
});
