import type Database from 'better-sqlite3';
import type { Express } from 'express';
import { createApp } from '../src/app.js';
import type {
  AppConfig,
  AuthConfig,
  DocumentExtractionConfig,
  OAuthConfig,
  RateLimitConfig,
} from '../src/config.js';
import type { OAuthFetch } from '../src/modules/auth/oauth.service.js';
import type { GeminiFetch } from '../src/modules/orders/documentExtraction.service.js';
import { openDatabase } from '../src/db/connection.js';
import { runMigrations } from '../src/db/migrate.js';
import { silentLogger } from '../src/logger.js';

export const FIXED_NOW = '2026-05-01T09:30:00.000Z';

export interface TestContextOptions {
  now?: string | Date;
  auth?: AuthConfig | null;
  oauth?: Partial<OAuthConfig>;
  oauthFetch?: OAuthFetch;
  documentExtraction?: Partial<DocumentExtractionConfig>;
  geminiFetch?: GeminiFetch;
  dbPath?: string;
  rateLimit?: Partial<RateLimitConfig>;
}

export interface TestContext {
  app: Express;
  db: Database.Database;
  setNow(value: string | Date): void;
  advanceMs(ms: number): void;
  close(): void;
}

export function createTestConfig(overrides: Partial<AppConfig> = {}): AppConfig {
  return {
    nodeEnv: 'test',
    host: '127.0.0.1',
    port: 0,
    databasePath: ':memory:',
    corsOrigins: ['http://localhost:5173'],
    jsonBodyLimit: '16kb',
    rateLimit: {
      enabled: false,
      windowMs: 15 * 60 * 1000,
      max: 1000,
      loginMax: 100,
      registerMax: 100,
      extractMax: 100,
    },
    auth: null,
    oauth: {
      google: null,
      github: null,
      callbackBaseUrl: 'http://localhost:3001',
      frontendUrl: 'http://localhost:5173',
    },
    documentExtraction: {
      gemini: null,
      maxUploadBytes: 10 * 1024 * 1024,
    },
    ...overrides,
  };
}

export function createTestContext(options: TestContextOptions = {}): TestContext {
  const dbPath = options.dbPath ?? ':memory:';
  const db = openDatabase(dbPath);
  runMigrations(db);
  let currentTime = new Date(options.now ?? FIXED_NOW);
  const config = createTestConfig({
    auth: options.auth ?? null,
    databasePath: dbPath,
    oauth: {
      google: null,
      github: null,
      callbackBaseUrl: 'http://localhost:3001',
      frontendUrl: 'http://localhost:5173',
      ...options.oauth,
    },
    rateLimit: {
      enabled: false,
      windowMs: 15 * 60 * 1000,
      max: 1000,
      loginMax: 100,
      registerMax: 100,
      extractMax: 100,
      ...options.rateLimit,
    },
    documentExtraction: {
      gemini: null,
      maxUploadBytes: 10 * 1024 * 1024,
      ...options.documentExtraction,
    },
  });
  const app = createApp({
    db,
    config,
    clock: () => new Date(currentTime.getTime()),
    logger: silentLogger,
    oauthFetch: options.oauthFetch,
    geminiFetch: options.geminiFetch,
  });
  return {
    app,
    db,
    setNow(value) {
      currentTime = new Date(value);
    },
    advanceMs(ms) {
      currentTime = new Date(currentTime.getTime() + ms);
    },
    close() {
      db.close();
    },
  };
}
