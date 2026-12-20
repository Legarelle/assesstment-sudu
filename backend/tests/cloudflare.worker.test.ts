import { afterEach, describe, expect, it, vi } from 'vitest';
import worker, { type CloudflareBindings } from '../src/cloudflare/worker.js';
import { openDatabase } from '../src/db/connection.js';
import { runMigrations } from '../src/db/migrate.js';
import type { D1Database, D1PreparedStatement, D1Result } from '../src/cloudflare/d1.types.js';
import type Database from 'better-sqlite3';

class SqliteD1Statement implements D1PreparedStatement {
  private values: (string | number | null)[] = [];

  constructor(
    private readonly db: Database.Database,
    private readonly query: string,
  ) {}

  bind(...values: (string | number | null)[]): D1PreparedStatement {
    this.values = values;
    return this;
  }

  async first<T>(): Promise<T | null> {
    const row = this.db.prepare(this.query).get(...this.values) as T | undefined;
    return row ?? null;
  }

  async all<T>(): Promise<D1Result<T>> {
    const rows = this.db.prepare(this.query).all(...this.values) as T[];
    return { success: true, results: rows, meta: {} };
  }

  async run(): Promise<D1Result> {
    const result = this.db.prepare(this.query).run(...this.values);
    return {
      success: true,
      meta: { changes: result.changes, last_row_id: Number(result.lastInsertRowid) },
    };
  }
}

function createSqliteD1Database(db: Database.Database): D1Database {
  return {
    prepare: (query) => new SqliteD1Statement(db, query),
    async batch(statements) {
      const results = db.transaction(() => statements.map((statement) => statement.run()))();
      return await Promise.all(results);
    },
  };
}

describe('Cloudflare Worker error logging', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('includes the underlying error message in logs for failed D1 requests', async () => {
    const databaseError = new Error('D1 smoke-test failure');
    const statement: D1PreparedStatement = {
      bind: () => statement,
      first: async () => null,
      all: async <T>(): Promise<D1Result<T>> => {
        throw databaseError;
      },
      run: async () => ({ success: true, meta: {} }),
    };
    const db: D1Database = {
      prepare: () => statement,
      batch: async () => [],
    };
    const env: CloudflareBindings = {
      DB: db,
      API_RATE_LIMITER: { limit: async () => ({ success: true }) },
      LOGIN_RATE_LIMITER: { limit: async () => ({ success: true }) },
      REGISTER_RATE_LIMITER: { limit: async () => ({ success: true }) },
      EXTRACT_RATE_LIMITER: { limit: async () => ({ success: true }) },
    };
    const errorLog = vi.spyOn(console, 'error').mockImplementation(() => {});

    const response = await worker.fetch(new Request('http://localhost/api/orders'), env);

    expect(response.status).toBe(500);
    expect(errorLog).toHaveBeenCalledWith(expect.stringContaining('D1 smoke-test failure'));
  });
});

describe('Cloudflare Worker order progress', () => {
  it('records D1 progress increments and only completes fully accounted orders', async () => {
    const sqlite = openDatabase(':memory:');
    runMigrations(sqlite);
    const env: CloudflareBindings = {
      DB: createSqliteD1Database(sqlite),
      API_RATE_LIMITER: { limit: async () => ({ success: true }) },
      LOGIN_RATE_LIMITER: { limit: async () => ({ success: true }) },
      REGISTER_RATE_LIMITER: { limit: async () => ({ success: true }) },
      EXTRACT_RATE_LIMITER: { limit: async () => ({ success: true }) },
    };
    const postJson = (url: string, body: unknown) =>
      worker.fetch(
        new Request(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        }),
        env,
      );
    try {
      const created = await postJson('http://localhost/api/orders', {
        productName: 'Worker Widget',
        quantity: 20,
        unit: 'boxes',
        dueDate: '2027-01-15',
      });
      expect(created.status).toBe(201);
      const { data: order } = (await created.json()) as {
        data: { id: string };
      };

      const started = await worker.fetch(
        new Request(`http://localhost/api/orders/${order.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ status: 'In Progress' }),
        }),
        env,
      );
      expect(started.status).toBe(200);

      const recorded = await postJson(`http://localhost/api/orders/${order.id}/progress`, {
        quantityCompleted: 8,
      });
      expect(recorded.status).toBe(200);
      expect(await recorded.json()).toMatchObject({
        data: { completedQuantity: 8, remainingQuantity: 12 },
      });

      const premature = await worker.fetch(
        new Request(`http://localhost/api/orders/${order.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ status: 'Completed' }),
        }),
        env,
      );
      expect(premature.status).toBe(409);

      const finished = await postJson(`http://localhost/api/orders/${order.id}/progress`, {
        quantityCompleted: 12,
      });
      expect(finished.status).toBe(200);
      expect(await finished.json()).toMatchObject({
        data: { completedQuantity: 20, remainingQuantity: 0 },
      });
    } finally {
      sqlite.close();
    }
  });
});
