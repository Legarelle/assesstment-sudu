import { afterEach, describe, expect, it, vi } from 'vitest';
import worker, { type CloudflareBindings } from '../src/cloudflare/worker.js';
import type { D1Database, D1PreparedStatement, D1Result } from '../src/cloudflare/d1.types.js';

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
