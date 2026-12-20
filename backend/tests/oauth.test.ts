import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { OAuthConfig } from '../src/config.js';
import type { OAuthFetch } from '../src/modules/auth/oauth.service.js';
import { createTestContext, type TestContext } from './helpers.js';

const JWT_SECRET = 'test-jwt-secret-that-is-at-least-32-chars-long';
const authConfig = {
  username: 'manager',
  passwordHash: bcrypt.hashSync('manager123', 4),
  jwtSecret: JWT_SECRET,
  tokenTtlSeconds: 3600,
  passwordSaltRounds: 4,
};

const oauthConfig: OAuthConfig = {
  google: { clientId: 'google-client-id', clientSecret: 'google-client-secret' },
  github: { clientId: 'github-client-id', clientSecret: 'github-client-secret' },
  callbackBaseUrl: 'http://localhost:3001',
  frontendUrl: 'http://localhost:5173',
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function makeFetch(
  handler: (url: string, init: RequestInit) => Response | Promise<Response>,
): OAuthFetch {
  return vi.fn(async (url: string, init: RequestInit) => handler(url, init));
}

async function startProvider(ctx: TestContext, provider: 'google' | 'github'): Promise<string> {
  const response = await request(ctx.app).get(`/api/auth/oauth/${provider}`).redirects(0);
  expect(response.status).toBe(302);
  const location = new URL(response.headers.location as string);
  const state = location.searchParams.get('state');
  expect(state).toBeTruthy();
  return state as string;
}

function tokenFromRedirect(response: request.Response): string {
  const location = response.headers.location as string;
  expect(location.startsWith('http://localhost:5173/#oauth_token=')).toBe(true);
  return decodeURIComponent(location.slice('http://localhost:5173/#oauth_token='.length));
}

function errorFromRedirect(response: request.Response): string | null {
  const location = new URL(response.headers.location as string);
  expect(location.origin + location.pathname).toBe('http://localhost:5173/');
  return location.searchParams.get('oauth_error');
}

function subjectOf(token: string): string | null {
  const payload = jwt.verify(token, JWT_SECRET, {
    issuer: 'sudu-orders-api',
    audience: 'sudu-dashboard',
  });
  return typeof payload !== 'string' && typeof payload.sub === 'string' ? payload.sub : null;
}

describe('OAuth sign-in', () => {
  let ctx: TestContext | null = null;

  afterEach(() => {
    ctx?.close();
    ctx = null;
  });

  it('reports configured providers', async () => {
    ctx = createTestContext({ auth: authConfig, oauth: oauthConfig });

    const response = await request(ctx.app).get('/api/auth/oauth/providers');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ data: { google: true, github: true } });
  });

  it('reports providers unavailable when OAuth is not configured', async () => {
    ctx = createTestContext();

    const response = await request(ctx.app).get('/api/auth/oauth/providers');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ data: { google: false, github: false } });
  });

  it('redirects to Google with authorize parameters and a signed state', async () => {
    ctx = createTestContext({ auth: authConfig, oauth: oauthConfig });

    const response = await request(ctx.app).get('/api/auth/oauth/google').redirects(0);

    expect(response.status).toBe(302);
    const location = new URL(response.headers.location as string);
    expect(location.origin).toBe('https://accounts.google.com');
    expect(location.pathname).toBe('/o/oauth2/v2/auth');
    expect(location.searchParams.get('client_id')).toBe('google-client-id');
    expect(location.searchParams.get('redirect_uri')).toBe(
      'http://localhost:3001/api/auth/oauth/google/callback',
    );
    expect(location.searchParams.get('response_type')).toBe('code');
    expect(location.searchParams.get('scope')).toBe('openid email profile');
    expect(location.searchParams.get('prompt')).toBe('select_account');
    expect(location.searchParams.get('state')?.split('.')).toHaveLength(3);
  });

  it('redirects to GitHub with authorize parameters', async () => {
    ctx = createTestContext({ auth: authConfig, oauth: oauthConfig });

    const response = await request(ctx.app).get('/api/auth/oauth/github').redirects(0);

    expect(response.status).toBe(302);
    const location = new URL(response.headers.location as string);
    expect(location.origin).toBe('https://github.com');
    expect(location.pathname).toBe('/login/oauth/authorize');
    expect(location.searchParams.get('client_id')).toBe('github-client-id');
    expect(location.searchParams.get('redirect_uri')).toBe(
      'http://localhost:3001/api/auth/oauth/github/callback',
    );
    expect(location.searchParams.get('scope')).toBe('read:user user:email');
    expect(location.searchParams.get('state')?.split('.')).toHaveLength(3);
  });

  it('completes the Google callback, issues a working JWT, and redirects to the frontend', async () => {
    const calls: Array<{ url: string; init: RequestInit }> = [];
    const oauthFetch = makeFetch((url, init) => {
      calls.push({ url, init });
      if (url === 'https://oauth2.googleapis.com/token') {
        return jsonResponse({ access_token: 'google-access-token' });
      }
      if (url === 'https://openidconnect.googleapis.com/v1/userinfo') {
        return jsonResponse({ sub: 'g-1', email: 'manager@example.com', name: 'Manager Person' });
      }
      throw new Error(`Unexpected fetch: ${url}`);
    });
    ctx = createTestContext({ auth: authConfig, oauth: oauthConfig, oauthFetch });

    const state = await startProvider(ctx, 'google');
    const callback = await request(ctx.app)
      .get('/api/auth/oauth/google/callback')
      .query({ code: 'google-code', state })
      .redirects(0);

    expect(callback.status).toBe(302);
    const token = tokenFromRedirect(callback);
    // "manager" is the reserved demo username, so the OAuth account gets a suffix.
    expect(subjectOf(token)).toBe('manager_2');

    const orders = await request(ctx.app)
      .get('/api/orders')
      .set('Authorization', `Bearer ${token}`);
    expect(orders.status).toBe(200);

    const created = await request(ctx.app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${token}`)
      .send({ productName: 'Google order', quantity: 1, dueDate: '2026-05-20' });
    expect(created.status).toBe(201);
    expect(created.body.data.createdBy).toBe('manager_2');

    const user = ctx.db
      .prepare('SELECT username, email, password_hash, provider, provider_subject FROM users')
      .get() as {
      username: string;
      email: string;
      password_hash: string | null;
      provider: string;
      provider_subject: string;
    };
    expect(user).toEqual({
      username: 'manager_2',
      email: 'manager@example.com',
      password_hash: null,
      provider: 'google',
      provider_subject: 'g-1',
    });

    const tokenCall = calls.find((call) => call.url === 'https://oauth2.googleapis.com/token');
    expect(tokenCall?.init.method).toBe('POST');
    const tokenBody = new URLSearchParams(String(tokenCall?.init.body));
    expect(tokenBody.get('code')).toBe('google-code');
    expect(tokenBody.get('client_id')).toBe('google-client-id');
    expect(tokenBody.get('client_secret')).toBe('google-client-secret');
    expect(tokenBody.get('redirect_uri')).toBe(
      'http://localhost:3001/api/auth/oauth/google/callback',
    );
    expect(tokenBody.get('grant_type')).toBe('authorization_code');
    const profileCall = calls.find(
      (call) => call.url === 'https://openidconnect.googleapis.com/v1/userinfo',
    );
    expect((profileCall?.init.headers as Record<string, string>).Authorization).toBe(
      'Bearer google-access-token',
    );
  });

  it('completes the GitHub callback using the verified primary email', async () => {
    const oauthFetch = makeFetch((url) => {
      if (url === 'https://github.com/login/oauth/access_token') {
        return jsonResponse({ access_token: 'gh-token' });
      }
      if (url === 'https://api.github.com/user') {
        return jsonResponse({ id: 583231, login: 'octocat', name: 'Octo Cat', email: null });
      }
      if (url === 'https://api.github.com/user/emails') {
        return jsonResponse([
          { email: 'old@example.com', primary: false, verified: true },
          { email: 'octo@example.com', primary: true, verified: true },
        ]);
      }
      throw new Error(`Unexpected fetch: ${url}`);
    });
    ctx = createTestContext({ auth: authConfig, oauth: oauthConfig, oauthFetch });

    const state = await startProvider(ctx, 'github');
    const callback = await request(ctx.app)
      .get('/api/auth/oauth/github/callback')
      .query({ code: 'gh-code', state })
      .redirects(0);

    expect(callback.status).toBe(302);
    expect(subjectOf(tokenFromRedirect(callback))).toBe('octocat');

    const user = ctx.db
      .prepare('SELECT username, email, provider, provider_subject FROM users')
      .get() as {
      username: string;
      email: string | null;
      provider: string;
      provider_subject: string;
    };
    expect(user).toEqual({
      username: 'octocat',
      email: 'octo@example.com',
      provider: 'github',
      provider_subject: '583231',
    });
  });

  it('falls back to the GitHub login when no verified email is available', async () => {
    const oauthFetch = makeFetch((url) => {
      if (url === 'https://github.com/login/oauth/access_token') {
        return jsonResponse({ access_token: 'gh-token' });
      }
      if (url === 'https://api.github.com/user') {
        return jsonResponse({ login: 'octocat', name: null, email: null });
      }
      if (url === 'https://api.github.com/user/emails') {
        return jsonResponse([{ email: 'private@example.com', primary: true, verified: false }]);
      }
      throw new Error(`Unexpected fetch: ${url}`);
    });
    ctx = createTestContext({ auth: authConfig, oauth: oauthConfig, oauthFetch });

    const state = await startProvider(ctx, 'github');
    const callback = await request(ctx.app)
      .get('/api/auth/oauth/github/callback')
      .query({ code: 'gh-code', state })
      .redirects(0);

    expect(subjectOf(tokenFromRedirect(callback))).toBe('octocat');

    const user = ctx.db
      .prepare('SELECT username, email, provider, provider_subject FROM users')
      .get() as {
      username: string;
      email: string | null;
      provider: string;
      provider_subject: string;
    };
    expect(user).toEqual({
      username: 'octocat',
      email: null,
      provider: 'github',
      provider_subject: 'octocat',
    });
  });

  it('reuses the same account when the same provider identity signs in again', async () => {
    let profileCalls = 0;
    const oauthFetch = makeFetch((url) => {
      if (url === 'https://oauth2.googleapis.com/token') {
        return jsonResponse({ access_token: 'google-access-token' });
      }
      if (url === 'https://openidconnect.googleapis.com/v1/userinfo') {
        profileCalls += 1;
        return jsonResponse({ sub: 'g-7', email: 'repeat@example.com', name: 'Repeat User' });
      }
      throw new Error(`Unexpected fetch: ${url}`);
    });
    ctx = createTestContext({ auth: authConfig, oauth: oauthConfig, oauthFetch });

    const firstState = await startProvider(ctx, 'google');
    const first = await request(ctx.app)
      .get('/api/auth/oauth/google/callback')
      .query({ code: 'google-code', state: firstState })
      .redirects(0);
    const secondState = await startProvider(ctx, 'google');
    const second = await request(ctx.app)
      .get('/api/auth/oauth/google/callback')
      .query({ code: 'google-code', state: secondState })
      .redirects(0);

    expect(profileCalls).toBe(2);
    const firstSubject = subjectOf(tokenFromRedirect(first));
    expect(firstSubject).toBe('repeat');
    expect(subjectOf(tokenFromRedirect(second))).toBe('repeat');
    const count = ctx.db.prepare('SELECT COUNT(*) AS count FROM users').get() as { count: number };
    expect(count.count).toBe(1);
  });

  it('links a provider to an existing account with the same verified email', async () => {
    const oauthFetch = makeFetch((url) => {
      if (url === 'https://oauth2.googleapis.com/token') {
        return jsonResponse({ access_token: 'google-access-token' });
      }
      if (url === 'https://openidconnect.googleapis.com/v1/userinfo') {
        return jsonResponse({ sub: 'g-9', email: 'jane@example.com', name: 'Jane' });
      }
      throw new Error(`Unexpected fetch: ${url}`);
    });
    ctx = createTestContext({ auth: authConfig, oauth: oauthConfig, oauthFetch });

    const registered = await request(ctx.app).post('/api/auth/register').send({
      username: 'jane.doe',
      email: 'jane@example.com',
      password: 'strong-pass-123',
    });
    expect(registered.status).toBe(201);

    const state = await startProvider(ctx, 'google');
    const callback = await request(ctx.app)
      .get('/api/auth/oauth/google/callback')
      .query({ code: 'google-code', state })
      .redirects(0);

    expect(callback.status).toBe(302);
    expect(subjectOf(tokenFromRedirect(callback))).toBe('jane.doe');

    const users = ctx.db
      .prepare('SELECT username, provider, provider_subject FROM users')
      .all() as Array<{
      username: string;
      provider: string | null;
      provider_subject: string | null;
    }>;
    expect(users).toEqual([{ username: 'jane.doe', provider: 'google', provider_subject: 'g-9' }]);

    const login = await request(ctx.app)
      .post('/api/auth/login')
      .send({ username: 'jane.doe', password: 'strong-pass-123' });
    expect(login.status).toBe(200);
  });

  it('derives a unique username when the provider username is already taken', async () => {
    const oauthFetch = makeFetch((url) => {
      if (url === 'https://github.com/login/oauth/access_token') {
        return jsonResponse({ access_token: 'gh-token' });
      }
      if (url === 'https://api.github.com/user') {
        return jsonResponse({ id: 42, login: 'octocat', email: 'octo@example.com' });
      }
      throw new Error(`Unexpected fetch: ${url}`);
    });
    ctx = createTestContext({ auth: authConfig, oauth: oauthConfig, oauthFetch });

    await request(ctx.app).post('/api/auth/register').send({
      username: 'octocat',
      email: 'local@example.com',
      password: 'strong-pass-123',
    });

    const state = await startProvider(ctx, 'github');
    const callback = await request(ctx.app)
      .get('/api/auth/oauth/github/callback')
      .query({ code: 'gh-code', state })
      .redirects(0);

    expect(callback.status).toBe(302);
    expect(subjectOf(tokenFromRedirect(callback))).toBe('octocat_2');
    const names = ctx.db.prepare('SELECT username FROM users ORDER BY id').all() as Array<{
      username: string;
    }>;
    expect(names.map((row) => row.username)).toEqual(['octocat', 'octocat_2']);
  });

  it('generates a provider-based username when Google returns no email', async () => {
    const oauthFetch = makeFetch((url) => {
      if (url === 'https://oauth2.googleapis.com/token') {
        return jsonResponse({ access_token: 'google-access-token' });
      }
      if (url === 'https://openidconnect.googleapis.com/v1/userinfo') {
        return jsonResponse({ sub: 'g-42', name: 'No Mail' });
      }
      throw new Error(`Unexpected fetch: ${url}`);
    });
    ctx = createTestContext({ auth: authConfig, oauth: oauthConfig, oauthFetch });

    const state = await startProvider(ctx, 'google');
    const callback = await request(ctx.app)
      .get('/api/auth/oauth/google/callback')
      .query({ code: 'google-code', state })
      .redirects(0);

    expect(callback.status).toBe(302);
    expect(subjectOf(tokenFromRedirect(callback))).toBe('google_g-42');
  });

  it('rejects a callback with a missing or invalid state', async () => {
    ctx = createTestContext({ auth: authConfig, oauth: oauthConfig });

    const missing = await request(ctx.app)
      .get('/api/auth/oauth/google/callback')
      .query({ code: 'google-code' })
      .redirects(0);
    expect(missing.status).toBe(302);
    expect(errorFromRedirect(missing)).toBe('state_mismatch');

    const invalid = await request(ctx.app)
      .get('/api/auth/oauth/google/callback')
      .query({ code: 'google-code', state: 'not-a-valid-state' })
      .redirects(0);
    expect(errorFromRedirect(invalid)).toBe('state_mismatch');
  });

  it('rejects a state issued for a different provider', async () => {
    ctx = createTestContext({ auth: authConfig, oauth: oauthConfig });
    const googleState = await startProvider(ctx, 'google');

    const response = await request(ctx.app)
      .get('/api/auth/oauth/github/callback')
      .query({ code: 'gh-code', state: googleState })
      .redirects(0);

    expect(response.status).toBe(302);
    expect(errorFromRedirect(response)).toBe('state_mismatch');
  });

  it('redirects with access_denied when the provider reports a cancellation', async () => {
    ctx = createTestContext({ auth: authConfig, oauth: oauthConfig });

    const response = await request(ctx.app)
      .get('/api/auth/oauth/google/callback')
      .query({ error: 'access_denied' })
      .redirects(0);

    expect(response.status).toBe(302);
    expect(errorFromRedirect(response)).toBe('access_denied');
  });

  it('redirects with token_exchange_failed when the token endpoint fails', async () => {
    const oauthFetch = makeFetch(() => jsonResponse({ error: 'server_error' }, 500));
    ctx = createTestContext({ auth: authConfig, oauth: oauthConfig, oauthFetch });

    const state = await startProvider(ctx, 'google');
    const response = await request(ctx.app)
      .get('/api/auth/oauth/google/callback')
      .query({ code: 'google-code', state })
      .redirects(0);

    expect(response.status).toBe(302);
    expect(errorFromRedirect(response)).toBe('token_exchange_failed');
  });

  it('redirects with profile_failed when the profile endpoint fails', async () => {
    const oauthFetch = makeFetch((url) => {
      if (url === 'https://oauth2.googleapis.com/token') {
        return jsonResponse({ access_token: 'google-access-token' });
      }
      return jsonResponse({ error: 'unavailable' }, 503);
    });
    ctx = createTestContext({ auth: authConfig, oauth: oauthConfig, oauthFetch });

    const state = await startProvider(ctx, 'google');
    const response = await request(ctx.app)
      .get('/api/auth/oauth/google/callback')
      .query({ code: 'google-code', state })
      .redirects(0);

    expect(response.status).toBe(302);
    expect(errorFromRedirect(response)).toBe('profile_failed');
  });

  it('redirects with provider_unreachable when the provider cannot be reached', async () => {
    const oauthFetch = makeFetch(() => {
      throw new Error('network down');
    });
    ctx = createTestContext({ auth: authConfig, oauth: oauthConfig, oauthFetch });

    const state = await startProvider(ctx, 'google');
    const response = await request(ctx.app)
      .get('/api/auth/oauth/google/callback')
      .query({ code: 'google-code', state })
      .redirects(0);

    expect(response.status).toBe(302);
    expect(errorFromRedirect(response)).toBe('provider_unreachable');
  });

  it('redirects with <provider>_unavailable when a provider is not configured', async () => {
    ctx = createTestContext({
      auth: authConfig,
      oauth: { ...oauthConfig, github: null },
    });

    const response = await request(ctx.app).get('/api/auth/oauth/github').redirects(0);

    expect(response.status).toBe(302);
    expect(errorFromRedirect(response)).toBe('github_unavailable');
  });

  it('returns 404 NOT_FOUND for an unknown provider', async () => {
    ctx = createTestContext({ auth: authConfig, oauth: oauthConfig });

    const response = await request(ctx.app).get('/api/auth/oauth/myspace');

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('NOT_FOUND');
  });
});
