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

async function signIn(app: TestContext['app'], username: string): Promise<string> {
  const response = await request(app)
    .post('/api/auth/login')
    .send({ username, password: username === 'manager' ? 'manager123' : 'strong-pass-123' });
  expect(response.status).toBe(200);
  return response.body.data.token as string;
}

describe('Order attribution (who did what)', () => {
  let ctx: TestContext;

  beforeEach(() => {
    ctx = createTestContext({ now: FIXED_NOW, auth: authConfig });
  });

  afterEach(() => {
    ctx.close();
  });

  it('records the username of whoever created, started, and completed an order', async () => {
    await request(ctx.app).post('/api/auth/register').send({
      username: 'alice',
      email: 'alice@example.com',
      password: 'strong-pass-123',
    });
    const alice = await signIn(ctx.app, 'alice');
    const manager = await signIn(ctx.app, 'manager');

    const created = await request(ctx.app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${alice}`)
      .send({ productName: 'Attributed Widget', quantity: 12, dueDate: '2026-05-20' });
    expect(created.status).toBe(201);
    expect(created.body.data).toMatchObject({
      createdBy: 'alice',
      startedBy: null,
      completedBy: null,
      droppedBy: null,
      droppedAt: null,
    });

    ctx.setNow('2026-05-01T10:00:00.000Z');
    const started = await request(ctx.app)
      .patch('/api/orders/PO-0001')
      .set('Authorization', `Bearer ${manager}`)
      .send({ status: 'In Progress' });
    expect(started.status).toBe(200);
    expect(started.body.data).toMatchObject({
      status: 'In Progress',
      createdBy: 'alice',
      startedBy: 'manager',
      completedBy: null,
      updatedAt: '2026-05-01T10:00:00.000Z',
    });

    const progress = await request(ctx.app)
      .post('/api/orders/PO-0001/progress')
      .set('Authorization', `Bearer ${alice}`)
      .send({ quantityCompleted: 12 });
    expect(progress.status).toBe(200);
    expect(progress.body.data.progressUpdates[0]).toMatchObject({
      quantityCompleted: 12,
      createdBy: 'alice',
    });

    ctx.setNow('2026-05-01T11:00:00.000Z');
    const completed = await request(ctx.app)
      .patch('/api/orders/PO-0001')
      .set('Authorization', `Bearer ${alice}`)
      .send({ status: 'Completed' });
    expect(completed.status).toBe(200);
    expect(completed.body.data).toMatchObject({
      status: 'Completed',
      createdBy: 'alice',
      startedBy: 'manager',
      completedBy: 'alice',
      droppedBy: null,
    });

    const listed = await request(ctx.app)
      .get('/api/orders')
      .set('Authorization', `Bearer ${manager}`);
    expect(listed.body.data[0]).toMatchObject({
      createdBy: 'alice',
      startedBy: 'manager',
      completedBy: 'alice',
    });
  });

  it('attributes actions to the email-login account username, not the entered email', async () => {
    await request(ctx.app).post('/api/auth/register').send({
      username: 'broski',
      email: 'broskie@gmail.com',
      password: 'strong-pass-123',
    });
    const token = await signIn(ctx.app, 'broskie@gmail.com');

    const created = await request(ctx.app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${token}`)
      .send({ productName: 'Email login order', quantity: 3, dueDate: '2026-05-20' });

    expect(created.status).toBe(201);
    expect(created.body.data.createdBy).toBe('broski');
  });

  it('uses "local" when authentication is disabled', async () => {
    const open = createTestContext({ now: FIXED_NOW });
    try {
      const created = await request(open.app).post('/api/orders').send({
        productName: 'Local order',
        quantity: 4,
        dueDate: '2026-05-20',
      });
      expect(created.status).toBe(201);
      expect(created.body.data.createdBy).toBe('local');

      const started = await request(open.app)
        .patch('/api/orders/PO-0001')
        .send({ status: 'In Progress' });
      expect(started.body.data.startedBy).toBe('local');

      const progress = await request(open.app)
        .post('/api/orders/PO-0001/progress')
        .send({ quantityCompleted: 4 });
      expect(progress.body.data.progressUpdates[0].createdBy).toBe('local');

      const completed = await request(open.app)
        .patch('/api/orders/PO-0001')
        .send({ status: 'Completed' });
      expect(completed.body.data.completedBy).toBe('local');
    } finally {
      open.close();
    }
  });
});
