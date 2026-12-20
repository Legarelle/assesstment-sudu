import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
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

const validRegistration = {
  username: 'jane.doe',
  email: 'jane.doe@example.com',
  password: 'strong-pass-123',
};

async function register(
  app: Parameters<typeof request>[0],
  body: Record<string, unknown> = validRegistration,
) {
  return request(app).post('/api/auth/register').send(body);
}

function subjectOf(token: string): string | null {
  const payload = jwt.verify(token, JWT_SECRET, {
    issuer: 'sudu-orders-api',
    audience: 'sudu-dashboard',
  });
  return typeof payload === 'object' && payload !== null && typeof payload.sub === 'string'
    ? payload.sub
    : null;
}

describe('Account registration', () => {
  let ctx: TestContext;

  beforeEach(() => {
    ctx = createTestContext({ auth: authConfig });
  });

  afterEach(() => {
    ctx.close();
  });

  it('creates an account, normalizes the input, and returns a working token', async () => {
    const response = await register(ctx.app, {
      username: '  Jane.Doe  ',
      email: '  Jane.Doe@Example.COM ',
      password: validRegistration.password,
    });

    expect(response.status).toBe(201);
    expect(response.body.data).toEqual({
      token: expect.any(String),
      tokenType: 'Bearer',
      expiresIn: 3600,
      user: { username: 'Jane.Doe', email: 'jane.doe@example.com' },
    });

    const token = response.body.data.token as string;
    expect(subjectOf(token)).toBe('Jane.Doe');

    const list = await request(ctx.app).get('/api/orders').set('Authorization', `Bearer ${token}`);
    expect(list.status).toBe(200);

    const created = await request(ctx.app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${token}`)
      .send({ productName: 'Registered user order', quantity: 2, dueDate: '2026-05-20' });
    expect(created.status).toBe(201);
    expect(created.body.data.createdBy).toBe('Jane.Doe');
  });

  it('stores a bcrypt hash instead of the plaintext password', async () => {
    await register(ctx.app);

    const row = ctx.db
      .prepare(
        'SELECT username, email, password_hash, provider, provider_subject, created_at FROM users',
      )
      .get() as {
      username: string;
      email: string;
      password_hash: string;
      provider: string | null;
      provider_subject: string | null;
      created_at: string;
    };

    expect(row.username).toBe('jane.doe');
    expect(row.email).toBe('jane.doe@example.com');
    expect(row.password_hash).not.toBe(validRegistration.password);
    expect(await bcrypt.compare(validRegistration.password, row.password_hash)).toBe(true);
    expect(row.provider).toBeNull();
    expect(row.provider_subject).toBeNull();
    expect(row.created_at).toBe('2026-05-01T09:30:00.000Z');
  });

  it('lets a registered user sign in with their username or email and always uses the username as subject', async () => {
    await register(ctx.app);

    const byUsername = await request(ctx.app)
      .post('/api/auth/login')
      .send({ username: '  JANE.DOE  ', password: validRegistration.password });
    expect(byUsername.status).toBe(200);
    const usernameToken = byUsername.body.data.token as string;
    expect(subjectOf(usernameToken)).toBe('jane.doe');

    const byEmail = await request(ctx.app)
      .post('/api/auth/login')
      .send({ username: ' JANE.DOE@EXAMPLE.COM ', password: validRegistration.password });
    expect(byEmail.status).toBe(200);
    const emailToken = byEmail.body.data.token as string;
    expect(subjectOf(emailToken)).toBe('jane.doe');

    const orders = await request(ctx.app)
      .get('/api/orders')
      .set('Authorization', `Bearer ${emailToken}`);
    expect(orders.status).toBe(200);

    const created = await request(ctx.app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${emailToken}`)
      .send({ productName: 'Email sign-in order', quantity: 3, dueDate: '2026-05-20' });
    expect(created.status).toBe(201);
    expect(created.body.data.createdBy).toBe('jane.doe');

    const wrong = await request(ctx.app)
      .post('/api/auth/login')
      .send({ username: 'jane.doe', password: 'wrong-password' });
    expect(wrong.status).toBe(401);
    expect(wrong.body.error.code).toBe('UNAUTHORIZED');
  });

  it('keeps the environment demo account working alongside registered users', async () => {
    await register(ctx.app);

    const managerLogin = await request(ctx.app)
      .post('/api/auth/login')
      .send({ username: 'manager', password: 'manager123' });

    expect(managerLogin.status).toBe(200);
  });

  it('rejects a duplicate username (case-insensitive) with 409 USERNAME_TAKEN', async () => {
    expect((await register(ctx.app)).status).toBe(201);

    const duplicate = await register(ctx.app, {
      ...validRegistration,
      username: 'JANE.doe',
      email: 'other@example.com',
    });

    expect(duplicate.status).toBe(409);
    expect(duplicate.body).toEqual({
      error: { code: 'USERNAME_TAKEN', message: 'That username is already taken.' },
    });
  });

  it('rejects a duplicate email (case-insensitive) with 409 EMAIL_TAKEN', async () => {
    expect((await register(ctx.app)).status).toBe(201);

    const duplicate = await register(ctx.app, {
      ...validRegistration,
      username: 'another.user',
      email: 'JANE.doe@example.com',
    });

    expect(duplicate.status).toBe(409);
    expect(duplicate.body).toEqual({
      error: { code: 'EMAIL_TAKEN', message: 'An account with this email already exists.' },
    });
  });

  it('does not let a registration shadow the configured demo account', async () => {
    const custom = createTestContext({
      auth: {
        ...authConfig,
        username: 'owner',
        passwordHash: bcrypt.hashSync('owner-pass-123', 4),
      },
    });
    try {
      const response = await register(custom.app, {
        ...validRegistration,
        username: 'Owner',
      });

      expect(response.status).toBe(409);
      expect(response.body.error.code).toBe('USERNAME_TAKEN');

      const login = await request(custom.app)
        .post('/api/auth/login')
        .send({ username: 'owner', password: 'owner-pass-123' });
      expect(login.status).toBe(200);
    } finally {
      custom.close();
    }
  });

  it('returns field-level validation messages for invalid registration input', async () => {
    const response = await register(ctx.app, {
      username: '   ',
      email: 'not-an-email',
      password: 'short',
    });

    expect(response.status).toBe(422);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(response.body.error.details).toEqual([
      { field: 'username', message: 'Username is required.' },
      { field: 'email', message: 'Enter a valid email address.' },
      { field: 'password', message: 'Password must be at least 8 characters.' },
    ]);
  });

  it.each([
    ['ab', 'Username must be 3-30 characters.'],
    ['a'.repeat(31), 'Username must be 3-30 characters.'],
    ['bad name', 'Username can only contain letters, numbers, dots, dashes, and underscores.'],
    ['bad@name', 'Username can only contain letters, numbers, dots, dashes, and underscores.'],
  ])('rejects the invalid username %j with a field message', async (username, message) => {
    const response = await register(ctx.app, { ...validRegistration, username });

    expect(response.status).toBe(422);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(response.body.error.details).toEqual([{ field: 'username', message }]);
  });

  it('validates missing fields, overlong values, and non-object bodies', async () => {
    const missing = await request(ctx.app).post('/api/auth/register').send({});
    expect(missing.status).toBe(422);
    expect(missing.body.error.details).toEqual([
      { field: 'username', message: 'Username is required.' },
      { field: 'email', message: 'Email is required.' },
      { field: 'password', message: 'Password is required.' },
    ]);

    const tooLong = await register(ctx.app, {
      username: 'a'.repeat(31),
      email: `${'a'.repeat(250)}@example.com`,
      password: 'p'.repeat(73),
    });
    expect(tooLong.status).toBe(422);
    expect(tooLong.body.error.details).toEqual([
      { field: 'username', message: 'Username must be 3-30 characters.' },
      { field: 'email', message: 'Email must be 254 characters or fewer.' },
      { field: 'password', message: 'Password must be 72 characters or fewer.' },
    ]);

    const notObject = await request(ctx.app).post('/api/auth/register').send([1, 2, 3]);
    expect(notObject.status).toBe(422);
    expect(notObject.body.error.details).toEqual([
      { field: 'body', message: 'Request body must be a JSON object.' },
    ]);
  });

  it('ignores unknown fields on registration', async () => {
    const response = await register(ctx.app, {
      ...validRegistration,
      name: 'Legacy Name',
      role: 'admin',
      id: 1,
    });

    expect(response.status).toBe(201);
    const count = ctx.db.prepare('SELECT COUNT(*) AS count FROM users').get() as {
      count: number;
    };
    expect(count.count).toBe(1);
  });

  it('is unavailable (404) when authentication is not configured', async () => {
    const open = createTestContext();
    try {
      const response = await register(open.app);
      expect(response.status).toBe(404);
      expect(response.body.error.code).toBe('NOT_FOUND');
    } finally {
      open.close();
    }
  });

  it('rate-limits repeated registration attempts', async () => {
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
          loginMax: 100,
          registerMax: 2,
          extractMax: 100,
        },
      }),
      logger: silentLogger,
    });
    try {
      expect(
        (
          await register(app, {
            ...validRegistration,
            username: 'first.user',
            email: 'first@example.com',
          })
        ).status,
      ).toBe(201);
      expect(
        (
          await register(app, {
            ...validRegistration,
            username: 'second.user',
            email: 'second@example.com',
          })
        ).status,
      ).toBe(201);
      const third = await register(app, {
        ...validRegistration,
        username: 'third.user',
        email: 'third@example.com',
      });
      expect(third.status).toBe(429);
      expect(third.body.error.code).toBe('RATE_LIMITED');
    } finally {
      db.close();
    }
  });

  it('persists registered users across a database reopen', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sudu-users-'));
    const dbPath = path.join(dir, 'orders.db');
    try {
      const first = createTestContext({ auth: authConfig, dbPath });
      try {
        expect((await register(first.app)).status).toBe(201);
      } finally {
        first.close();
      }

      const reopened = createTestContext({ auth: authConfig, dbPath });
      try {
        const login = await request(reopened.app)
          .post('/api/auth/login')
          .send({ username: validRegistration.username, password: validRegistration.password });
        expect(login.status).toBe(200);
        expect(subjectOf(login.body.data.token as string)).toBe(validRegistration.username);
      } finally {
        reopened.close();
      }
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
