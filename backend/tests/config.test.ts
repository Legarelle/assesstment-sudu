import { describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config.js';

describe('loadConfig', () => {
  it('applies safe defaults when environment variables are absent', () => {
    const config = loadConfig({});

    expect(config.port).toBe(3001);
    expect(config.host).toBe('0.0.0.0');
    expect(config.databasePath.replace(/\\/g, '/')).toMatch(/\/data\/orders\.db$/);
    expect(config.corsOrigins).toEqual(['http://localhost:5173']);
    expect(config.auth).toBeNull();
    expect(config.oauth).toEqual({
      google: null,
      github: null,
      callbackBaseUrl: 'http://localhost:3001',
      frontendUrl: 'http://localhost:5173',
    });
    expect(config.documentExtraction).toEqual({
      gemini: null,
      maxUploadBytes: 10 * 1024 * 1024,
    });
    expect(config.rateLimit.enabled).toBe(true);
    expect(config.rateLimit.registerMax).toBe(5);
    expect(config.rateLimit.extractMax).toBe(20);
  });

  it('parses Gemini document extraction settings', () => {
    const config = loadConfig({
      GEMINI_API_KEY: 'gemini-test-key',
      GEMINI_MODEL: 'gemini-2.5-flash-lite',
      DOCUMENT_UPLOAD_MAX_BYTES: '2048000',
      EXTRACT_RATE_LIMIT_MAX: '7',
    });

    expect(config.documentExtraction).toEqual({
      gemini: { apiKey: 'gemini-test-key', model: 'gemini-2.5-flash-lite' },
      maxUploadBytes: 2_048_000,
    });
    expect(config.rateLimit.extractMax).toBe(7);
  });

  it('uses the default Gemini model when GEMINI_API_KEY is set without GEMINI_MODEL', () => {
    const config = loadConfig({ GEMINI_API_KEY: 'gemini-test-key' });
    expect(config.documentExtraction.gemini).toEqual({
      apiKey: 'gemini-test-key',
      model: 'gemini-3.5-flash-lite',
    });
  });

  it('parses password salt rounds and the registration rate limit', () => {
    const config = loadConfig({
      AUTH_USERNAME: 'manager',
      AUTH_PASSWORD_HASH: '$2b$10$abcdefghijklmnopqrstuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuu',
      JWT_SECRET: 'a-very-long-test-jwt-secret-with-32-plus-chars',
      BCRYPT_ROUNDS: '12',
      REGISTER_RATE_LIMIT_MAX: '3',
    });

    expect(config.auth?.passwordSaltRounds).toBe(12);
    expect(config.rateLimit.registerMax).toBe(3);
  });

  it('rejects bcrypt cost factors outside the supported range', () => {
    const base = {
      AUTH_USERNAME: 'manager',
      AUTH_PASSWORD_HASH: '$2b$10$abcdefghijklmnopqrstuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuu',
      JWT_SECRET: 'a-very-long-test-jwt-secret-with-32-plus-chars',
    };
    expect(() => loadConfig({ ...base, BCRYPT_ROUNDS: '3' })).toThrow(/BCRYPT_ROUNDS/);
    expect(() => loadConfig({ ...base, BCRYPT_ROUNDS: '16' })).toThrow(/BCRYPT_ROUNDS/);
  });

  it('parses OAuth provider credentials and URLs when auth is configured', () => {
    const config = loadConfig({
      AUTH_USERNAME: 'manager',
      AUTH_PASSWORD_HASH: '$2b$10$abcdefghijklmnopqrstuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuu',
      JWT_SECRET: 'a-very-long-test-jwt-secret-with-32-plus-chars',
      GOOGLE_CLIENT_ID: 'google-id',
      GOOGLE_CLIENT_SECRET: 'google-secret',
      GITHUB_CLIENT_ID: 'github-id',
      GITHUB_CLIENT_SECRET: 'github-secret',
      OAUTH_CALLBACK_BASE_URL: 'https://api.example.com/',
      FRONTEND_URL: 'https://app.example.com/',
    });

    expect(config.oauth).toEqual({
      google: { clientId: 'google-id', clientSecret: 'google-secret' },
      github: { clientId: 'github-id', clientSecret: 'github-secret' },
      callbackBaseUrl: 'https://api.example.com',
      frontendUrl: 'https://app.example.com',
    });
  });

  it('rejects partially configured OAuth providers', () => {
    expect(() => loadConfig({ GOOGLE_CLIENT_ID: 'google-id' })).toThrow(/partially configured/i);
    expect(() => loadConfig({ GITHUB_CLIENT_SECRET: 'secret' })).toThrow(/partially configured/i);
  });

  it('rejects OAuth configuration when JWT auth is not configured', () => {
    expect(() =>
      loadConfig({ GOOGLE_CLIENT_ID: 'google-id', GOOGLE_CLIENT_SECRET: 'google-secret' }),
    ).toThrow(/requires AUTH_USERNAME/i);
  });

  it('parses CORS origins and disables rate limiting in the test environment', () => {
    const config = loadConfig({
      NODE_ENV: 'test',
      CORS_ORIGIN: 'http://localhost:5173, https://demo.example.com',
      PORT: '4000',
    });

    expect(config.corsOrigins).toEqual(['http://localhost:5173', 'https://demo.example.com']);
    expect(config.port).toBe(4000);
    expect(config.rateLimit.enabled).toBe(false);
  });

  it('rejects partially configured auth', () => {
    expect(() => loadConfig({ AUTH_USERNAME: 'manager' })).toThrow(/partially configured/i);
  });

  it('rejects a weak JWT secret', () => {
    expect(() =>
      loadConfig({
        AUTH_USERNAME: 'manager',
        AUTH_PASSWORD_HASH: '$2b$10$abcdefghijklmnopqrstuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuu',
        JWT_SECRET: 'short',
      }),
    ).toThrow(/at least 32 characters/i);
  });

  it('rejects invalid numeric values', () => {
    expect(() => loadConfig({ PORT: 'abc' })).toThrow(/PORT/);
    expect(() => loadConfig({ PORT: '0' })).toThrow(/PORT/);
    expect(() => loadConfig({ DOCUMENT_UPLOAD_MAX_BYTES: '0' })).toThrow(
      /DOCUMENT_UPLOAD_MAX_BYTES/,
    );
    expect(() => loadConfig({ EXTRACT_RATE_LIMIT_MAX: 'abc' })).toThrow(/EXTRACT_RATE_LIMIT_MAX/);
  });
});
