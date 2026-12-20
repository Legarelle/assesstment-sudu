import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { openDatabase } from '../src/db/connection.js';
import { runMigrations } from '../src/db/migrate.js';
import { silentLogger } from '../src/logger.js';
import { createTestConfig, createTestContext, type TestContext } from './helpers.js';

const JWT_SECRET = 'test-jwt-secret-that-is-at-least-32-chars-long';
const authConfig = {
  username: 'manager',
  passwordHash: bcrypt.hashSync('manager123', 4),
  jwtSecret: JWT_SECRET,
  tokenTtlSeconds: 3600,
  passwordSaltRounds: 4,
};

async function login(app: Parameters<typeof request>[0], password = 'manager123') {
  return request(app).post('/api/auth/login').send({ username: 'manager', password });
}

describe('JWT authentication', () => {
  let ctx: TestContext;

  beforeEach(() => {
    ctx = createTestContext({ auth: authConfig });
  });

  afterEach(() => {
    ctx.close();
  });

  it('keeps /api/health public', async () => {
    const response = await request(ctx.app).get('/api/health');
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: 'ok' });
  });

  it('rejects order requests without a token with 401 UNAUTHORIZED', async () => {
    const response = await request(ctx.app).get('/api/orders');

    expect(response.status).toBe(401);
    expect(response.body).toEqual({
      error: { code: 'UNAUTHORIZED', message: 'Authentication is required.' },
    });
  });

  it('rejects an invalid token with 401', async () => {
    const response = await request(ctx.app)
      .get('/api/orders')
      .set('Authorization', 'Bearer not-a-real-token');

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('UNAUTHORIZED');
  });

  it('rejects an expired token with 401', async () => {
    const expired = jwt.sign({ sub: 'manager' }, JWT_SECRET, {
      expiresIn: -10,
      issuer: 'sudu-orders-api',
      audience: 'sudu-dashboard',
    });
    const response = await request(ctx.app)
      .get('/api/orders')
      .set('Authorization', `Bearer ${expired}`);

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('UNAUTHORIZED');
  });

  it('logs in with valid credentials and grants access to orders', async () => {
    const loginResponse = await login(ctx.app);

    expect(loginResponse.status).toBe(200);
    expect(loginResponse.body.data).toEqual({
      token: expect.any(String),
      tokenType: 'Bearer',
      expiresIn: 3600,
    });

    const token = loginResponse.body.data.token as string;
    const list = await request(ctx.app).get('/api/orders').set('Authorization', `Bearer ${token}`);
    expect(list.status).toBe(200);
    expect(list.body).toEqual({ data: [], meta: { total: 0 } });

    const created = await request(ctx.app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${token}`)
      .send({ productName: 'Authenticated Widget', quantity: 3, dueDate: '2026-05-20' });
    expect(created.status).toBe(201);
  });

  it('rejects a wrong password with 401', async () => {
    const response = await login(ctx.app, 'wrong-password');

    expect(response.status).toBe(401);
    expect(response.body).toEqual({
      error: { code: 'UNAUTHORIZED', message: 'Invalid username or password.' },
    });
  });

  it('rejects an unknown username with 401', async () => {
    const response = await request(ctx.app)
      .post('/api/auth/login')
      .send({ username: 'someone-else', password: 'manager123' });

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('UNAUTHORIZED');
  });

  it('rejects a login without a password with 422 VALIDATION_ERROR', async () => {
    const response = await request(ctx.app)
      .post('/api/auth/login')
      .send({ username: 'manager', password: '' });

    expect(response.status).toBe(422);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(response.body.error.details).toEqual([expect.objectContaining({ field: 'password' })]);
  });

  it('rate-limits repeated login attempts', async () => {
    const db = openDatabase(':memory:');
    runMigrations(db);
    const app = createApp({
      db,
      config: createTestConfig({
        auth: authConfig,
        rateLimit: {
          enabled: true,
          windowMs: 60_000,
          max: 100,
          loginMax: 2,
          registerMax: 100,
          extractMax: 100,
        },
      }),
      logger: silentLogger,
    });
    try {
      expect((await login(app, 'bad')).status).toBe(401);
      expect((await login(app, 'bad')).status).toBe(401);
      const third = await login(app);
      expect(third.status).toBe(429);
      expect(third.body.error.code).toBe('RATE_LIMITED');
    } finally {
      db.close();
    }
  });
});
