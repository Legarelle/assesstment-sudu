import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import bcrypt from 'bcryptjs';
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';
import { openDatabase } from '../src/db/connection.js';
import { runMigrations } from '../src/db/migrate.js';
import { createTestContext } from './helpers.js';

const authConfig = {
  username: 'manager',
  passwordHash: bcrypt.hashSync('manager123', 4),
  jwtSecret: 'test-jwt-secret-that-is-at-least-32-chars-long',
  tokenTtlSeconds: 3600,
  passwordSaltRounds: 4,
};

const LEGACY_SCHEMA_SQL = `
CREATE TABLE orders (
  id           TEXT PRIMARY KEY,
  product_name TEXT NOT NULL CHECK (length(trim(product_name)) > 0),
  quantity     INTEGER NOT NULL CHECK (quantity > 0 AND quantity <= 1000000),
  status       TEXT NOT NULL DEFAULT 'Pending'
               CHECK (status IN ('Pending', 'In Progress', 'Completed')),
  due_date     TEXT NOT NULL CHECK (due_date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  created_at   TEXT NOT NULL,
  updated_at   TEXT NOT NULL
);

CREATE INDEX idx_orders_status_due ON orders (status, due_date);
CREATE INDEX idx_orders_due_created ON orders (due_date, created_at);

CREATE TABLE sequences (
  name  TEXT PRIMARY KEY,
  value INTEGER NOT NULL CHECK (value >= 0)
);

INSERT INTO sequences (name, value) VALUES ('orders', 1);

CREATE TABLE users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  name          TEXT NOT NULL CHECK (length(trim(name)) > 0),
  email         TEXT NOT NULL COLLATE NOCASE UNIQUE,
  password_hash TEXT NOT NULL,
  created_at    TEXT NOT NULL
);
`;

function columnNames(db: ReturnType<typeof openDatabase>, table: string): string[] {
  return (db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>).map(
    (row) => row.name,
  );
}

describe('Database migrations for existing databases', () => {
  const tempDirs: string[] = [];

  afterEach(() => {
    for (const dir of tempDirs.splice(0)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  function createLegacyDatabase(): string {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sudu-legacy-'));
    tempDirs.push(dir);
    const dbPath = path.join(dir, 'orders.db');
    const db = openDatabase(dbPath);
    db.exec(LEGACY_SCHEMA_SQL);
    db.prepare(
      `INSERT INTO orders (id, product_name, quantity, status, due_date, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      'PO-0001',
      'Legacy Widget',
      15,
      'In Progress',
      '2026-05-20',
      '2026-04-01T08:00:00.000Z',
      '2026-04-02T08:00:00.000Z',
    );
    db.prepare(
      `INSERT INTO users (name, email, password_hash, created_at) VALUES (?, ?, ?, ?)`,
    ).run(
      'broski',
      'broskie@gmail.com',
      bcrypt.hashSync('asd123asd123', 4),
      '2026-04-01T08:00:00.000Z',
    );
    db.close();
    return dbPath;
  }

  it('upgrades legacy orders and users while keeping existing data and sign-in working', async () => {
    const dbPath = createLegacyDatabase();

    const ctx = createTestContext({
      auth: authConfig,
      dbPath,
      now: '2026-05-01T09:30:00.000Z',
    });
    try {
      const orderColumns = columnNames(ctx.db, 'orders');
      expect(orderColumns).toEqual(
        expect.arrayContaining([
          'unit',
          'created_by',
          'started_by',
          'completed_by',
          'dropped_by',
          'dropped_at',
        ]),
      );

      const users = ctx.db
        .prepare('SELECT id, username, email, provider FROM users')
        .all() as Array<{
        id: number;
        username: string;
        email: string;
        provider: string | null;
      }>;
      expect(users).toEqual([
        { id: 1, username: 'broski', email: 'broskie@gmail.com', provider: null },
      ]);
      const legacyTable = ctx.db
        .prepare(`SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'users_legacy'`)
        .get();
      expect(legacyTable).toBeUndefined();

      // The owner's earlier account was created with the display name "broski" and can now sign in with it.
      const login = await request(ctx.app)
        .post('/api/auth/login')
        .send({ username: 'broski', password: 'asd123asd123' });
      expect(login.status).toBe(200);
      const token = login.body.data.token as string;

      const legacyOrder = await request(ctx.app)
        .get('/api/orders')
        .set('Authorization', `Bearer ${token}`);
      expect(legacyOrder.status).toBe(200);
      expect(legacyOrder.body.data[0]).toMatchObject({
        id: 'PO-0001',
        productName: 'Legacy Widget',
        quantity: 15,
        unit: 'pcs',
        status: 'In Progress',
        createdBy: 'system',
        startedBy: null,
        completedBy: null,
        droppedBy: null,
        droppedAt: null,
      });

      const created = await request(ctx.app)
        .post('/api/orders')
        .set('Authorization', `Bearer ${token}`)
        .send({
          productName: 'Post-migration order',
          quantity: 1,
          unit: 'boxes',
          dueDate: '2026-05-10',
        });
      expect(created.status).toBe(201);
      expect(created.body.data).toMatchObject({
        id: 'PO-0002',
        unit: 'boxes',
        createdBy: 'broski',
      });

      const dropped = await request(ctx.app)
        .post('/api/orders/PO-0001/drop')
        .set('Authorization', `Bearer ${token}`);
      expect(dropped.status).toBe(200);
      const history = await request(ctx.app)
        .get('/api/orders/history')
        .set('Authorization', `Bearer ${token}`);
      expect(history.body.meta.total).toBe(1);
    } finally {
      ctx.close();
    }
  });

  it('is idempotent when run repeatedly', () => {
    const dbPath = createLegacyDatabase();
    const db = openDatabase(dbPath);
    try {
      runMigrations(db);
      runMigrations(db);
      runMigrations(db);

      expect(columnNames(db, 'orders').filter((name) => name === 'created_by')).toHaveLength(1);
      expect(columnNames(db, 'orders').filter((name) => name === 'unit')).toHaveLength(1);
      expect(columnNames(db, 'order_attachments')).toEqual(
        expect.arrayContaining([
          'order_id',
          'file_name',
          'mime_type',
          'size_bytes',
          'created_at',
          'updated_at',
        ]),
      );
      expect(columnNames(db, 'order_attachment_chunks')).toEqual(
        expect.arrayContaining(['order_id', 'chunk_index', 'data']),
      );
      expect(columnNames(db, 'users')).toEqual(
        expect.arrayContaining([
          'username',
          'email',
          'password_hash',
          'provider',
          'provider_subject',
        ]),
      );
      const count = db.prepare('SELECT COUNT(*) AS count FROM users').get() as { count: number };
      expect(count.count).toBe(1);
    } finally {
      db.close();
    }
  });

  it('derives unique usernames from legacy names, email local parts, and id fallbacks', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sudu-legacy-users-'));
    tempDirs.push(dir);
    const dbPath = path.join(dir, 'orders.db');
    const db = openDatabase(dbPath);
    db.exec(LEGACY_SCHEMA_SQL);
    const insert = db.prepare(
      `INSERT INTO users (name, email, password_hash, created_at) VALUES (?, ?, ?, ?)`,
    );
    insert.run('Jane Doe', 'jane1@example.com', 'hash', '2026-04-01T08:00:00.000Z');
    insert.run('Jane Doe', 'jane2@example.com', 'hash', '2026-04-02T08:00:00.000Z');
    insert.run('!!!', 'fallback@example.com', 'hash', '2026-04-03T08:00:00.000Z');
    insert.run('???', '!!!@example.com', 'hash', '2026-04-04T08:00:00.000Z');
    runMigrations(db);

    const users = db.prepare('SELECT username, email FROM users ORDER BY id').all();
    expect(users).toEqual([
      { username: 'jane_doe', email: 'jane1@example.com' },
      { username: 'jane_doe_2', email: 'jane2@example.com' },
      { username: 'fallback', email: 'fallback@example.com' },
      { username: 'user4', email: '!!!@example.com' },
    ]);
    db.close();
  });

  it('adds provider columns to a users table that already has usernames', () => {
    const db = openDatabase(':memory:');
    try {
      db.exec(`
        CREATE TABLE users (
          id            INTEGER PRIMARY KEY AUTOINCREMENT,
          username      TEXT NOT NULL UNIQUE COLLATE NOCASE,
          email         TEXT COLLATE NOCASE UNIQUE,
          password_hash TEXT NOT NULL,
          created_at    TEXT NOT NULL
        )
      `);
      runMigrations(db);

      expect(columnNames(db, 'users')).toEqual(
        expect.arrayContaining([
          'username',
          'email',
          'password_hash',
          'provider',
          'provider_subject',
        ]),
      );
      db.prepare(
        `INSERT INTO users (username, email, password_hash, provider, provider_subject, created_at)
         VALUES ('one', 'one@example.com', 'hash', 'google', 'g-1', '2026-01-01T00:00:00.000Z')`,
      ).run();
      expect(() =>
        db
          .prepare(
            `INSERT INTO users (username, email, password_hash, provider, provider_subject, created_at)
             VALUES ('two', 'two@example.com', 'hash', 'google', 'g-1', '2026-01-01T00:00:00.000Z')`,
          )
          .run(),
      ).toThrow();
    } finally {
      db.close();
    }
  });
});
