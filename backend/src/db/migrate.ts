import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type Database from 'better-sqlite3';
import { loadConfig, loadDotEnv } from '../config.js';
import { createLogger } from '../logger.js';
import { openDatabase } from './connection.js';
import {
  ORDERS_TABLE_SQL,
  ORDER_ATTACHMENTS_TABLE_SQL,
  ORDER_ATTACHMENT_CHUNKS_TABLE_SQL,
  ORDER_PROGRESS_TABLE_SQL,
  ORDER_UNIT_COLUMN_SQL,
  USERS_TABLE_SQL,
} from './schema.js';

interface TableInfoRow {
  name: string;
}

interface LegacyUserRow {
  id: number;
  name?: string | null;
  email?: string | null;
  password_hash?: string | null;
  created_at: string;
}

function columnNames(db: Database.Database, table: string): string[] {
  return (db.prepare(`PRAGMA table_info(${table})`).all() as TableInfoRow[]).map((row) => row.name);
}

function ensureOrderColumns(db: Database.Database): void {
  const columns = new Set(columnNames(db, 'orders'));
  if (!columns.has('unit')) {
    db.exec(`ALTER TABLE orders ADD COLUMN ${ORDER_UNIT_COLUMN_SQL}`);
  }
  if (!columns.has('created_by')) {
    db.exec(`ALTER TABLE orders ADD COLUMN created_by TEXT NOT NULL DEFAULT 'system'`);
  }
  if (!columns.has('started_by')) db.exec('ALTER TABLE orders ADD COLUMN started_by TEXT');
  if (!columns.has('completed_by')) db.exec('ALTER TABLE orders ADD COLUMN completed_by TEXT');
  if (!columns.has('dropped_by')) db.exec('ALTER TABLE orders ADD COLUMN dropped_by TEXT');
  if (!columns.has('dropped_at')) db.exec('ALTER TABLE orders ADD COLUMN dropped_at TEXT');
}

function sanitizeLegacyUsername(raw: string | null | undefined): string {
  if (typeof raw !== 'string') return '';
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '_')
    .replace(/^[._-]+|[._-]+$/g, '')
    .slice(0, 30);
}

/** Rebuilds the pre-username users table, deriving usernames from names or email local parts. */
function rebuildLegacyUsers(db: Database.Database): void {
  const rebuild = db.transaction(() => {
    db.exec('ALTER TABLE users RENAME TO users_legacy');
    db.exec(USERS_TABLE_SQL);
    const legacyRows = db
      .prepare('SELECT * FROM users_legacy ORDER BY id ASC')
      .all() as LegacyUserRow[];
    const used = new Set<string>();
    const insert = db.prepare(
      `INSERT INTO users (id, username, email, password_hash, created_at)
       VALUES (?, ?, ?, ?, ?)`,
    );
    for (const row of legacyRows) {
      const email = typeof row.email === 'string' ? row.email.trim().toLowerCase() : null;
      const base =
        sanitizeLegacyUsername(row.name) ||
        sanitizeLegacyUsername(email?.split('@')[0]) ||
        `user${row.id}`;
      let candidate = base;
      let suffix = 2;
      while (used.has(candidate.toLowerCase())) {
        const tail = `_${suffix}`;
        candidate = `${base.slice(0, 30 - tail.length)}${tail}`;
        suffix += 1;
      }
      used.add(candidate.toLowerCase());
      insert.run(row.id, candidate, email, row.password_hash ?? null, row.created_at);
    }
    db.exec('DROP TABLE users_legacy');
  });
  rebuild();
}

function ensureUsersTable(db: Database.Database): void {
  const columns = columnNames(db, 'users');
  if (columns.length === 0) {
    db.exec(USERS_TABLE_SQL);
    return;
  }
  if (!columns.includes('username')) {
    rebuildLegacyUsers(db);
    return;
  }
  if (!columns.includes('provider')) db.exec('ALTER TABLE users ADD COLUMN provider TEXT');
  if (!columns.includes('provider_subject')) {
    db.exec('ALTER TABLE users ADD COLUMN provider_subject TEXT');
  }
}

/** Idempotent schema migration; safe to run on every startup and upgrades legacy databases. */
export function runMigrations(db: Database.Database): void {
  db.exec(ORDERS_TABLE_SQL);
  ensureOrderColumns(db);
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_orders_status_due ON orders (status, due_date);
    CREATE INDEX IF NOT EXISTS idx_orders_due_created ON orders (due_date, created_at);
    CREATE INDEX IF NOT EXISTS idx_orders_dropped ON orders (dropped_at);

    CREATE TABLE IF NOT EXISTS sequences (
      name  TEXT PRIMARY KEY,
      value INTEGER NOT NULL CHECK (value >= 0)
    );

    INSERT OR IGNORE INTO sequences (name, value) VALUES ('orders', 0);
  `);
  ensureUsersTable(db);
  db.exec(`
    CREATE UNIQUE INDEX IF NOT EXISTS idx_users_provider
      ON users (provider, provider_subject)
      WHERE provider IS NOT NULL AND provider_subject IS NOT NULL;
  `);
  db.exec(ORDER_ATTACHMENTS_TABLE_SQL);
  db.exec(ORDER_ATTACHMENT_CHUNKS_TABLE_SQL);
  db.exec(ORDER_PROGRESS_TABLE_SQL);
}

function isMainModule(): boolean {
  const entry = process.argv[1];
  if (!entry) return false;
  return path.resolve(entry) === fileURLToPath(import.meta.url);
}

if (isMainModule()) {
  loadDotEnv();
  const config = loadConfig();
  const logger = createLogger();
  const db = openDatabase(config.databasePath);
  try {
    runMigrations(db);
    logger.info('database.migrated', { databasePath: config.databasePath });
  } finally {
    db.close();
  }
}
