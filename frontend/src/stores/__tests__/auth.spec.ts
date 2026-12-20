import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as authApi from '../../api/auth';
import { ApiError, getAuthToken, setAuthToken } from '../../api/client';
import { useAuthStore } from '../auth';

vi.mock('../../api/auth', () => ({
  loginRequest: vi.fn(),
  registerRequest: vi.fn(),
}));

function fakeToken(subject: string): string {
  const encode = (value: object) =>
    btoa(JSON.stringify(value)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({ sub: subject })}.signature`;
}

describe('auth store', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    setAuthToken(null);
    vi.mocked(authApi.loginRequest).mockReset();
    vi.mocked(authApi.registerRequest).mockReset();
  });

  it('registers an account and signs the new user in with their username', async () => {
    vi.mocked(authApi.registerRequest).mockResolvedValueOnce({
      token: fakeToken('jane@example.com'),
      tokenType: 'Bearer',
      expiresIn: 3600,
      user: { username: 'jane.doe', email: 'jane@example.com' },
    });
    const store = useAuthStore();
    store.requireLogin();

    const outcome = await store.register({
      username: 'jane.doe',
      email: 'jane@example.com',
      password: 'strong-pass-123',
    });

    expect(outcome).toEqual({ ok: true });
    expect(store.status).toBe('authenticated');
    expect(store.username).toBe('jane.doe');
    expect(getAuthToken()).toBe(fakeToken('jane@example.com'));
    expect(store.isRegistering).toBe(false);
  });

  it('returns field errors and keeps the user signed out when registration fails', async () => {
    vi.mocked(authApi.registerRequest).mockRejectedValueOnce(
      new ApiError(422, 'VALIDATION_ERROR', 'Request validation failed.', [
        { field: 'email', message: 'Enter a valid email address.' },
        { field: 'password', message: 'Password must be at least 8 characters.' },
      ]),
    );
    const store = useAuthStore();
    store.requireLogin();

    const outcome = await store.register({
      username: 'jane.doe',
      email: 'bad',
      password: 'short',
    });

    expect(outcome).toEqual({
      ok: false,
      message: '',
      fieldErrors: {
        email: 'Enter a valid email address.',
        password: 'Password must be at least 8 characters.',
      },
    });
    expect(store.status).toBe('login-required');
    expect(store.isRegistering).toBe(false);
    expect(getAuthToken()).toBeNull();
  });

  it('maps EMAIL_TAKEN onto the email field and surfaces other errors as messages', async () => {
    const store = useAuthStore();
    store.requireLogin();

    vi.mocked(authApi.registerRequest).mockRejectedValueOnce(
      new ApiError(409, 'EMAIL_TAKEN', 'An account with this email already exists.'),
    );
    const duplicate = await store.register({
      username: 'jane.doe',
      email: 'jane@example.com',
      password: 'strong-pass-123',
    });
    expect(duplicate).toEqual({
      ok: false,
      message: '',
      fieldErrors: { email: 'An account with this email already exists.' },
    });

    vi.mocked(authApi.registerRequest).mockRejectedValueOnce(
      new ApiError(0, 'NETWORK_ERROR', 'Unable to reach the server.'),
    );
    const network = await store.register({
      username: 'jane.doe',
      email: 'jane@example.com',
      password: 'strong-pass-123',
    });
    expect(network).toEqual({
      ok: false,
      message: 'Unable to reach the server.',
      fieldErrors: {},
    });
  });

  it('completes an OAuth sign-in by storing the token and decoding the subject for display', () => {
    const store = useAuthStore();

    store.completeOAuth(fakeToken('person@example.com'));

    expect(store.status).toBe('authenticated');
    expect(store.username).toBe('person@example.com');
    expect(store.error).toBeNull();
    expect(getAuthToken()).toBe(fakeToken('person@example.com'));
  });

  it('still completes an OAuth sign-in when the token payload cannot be decoded', () => {
    const store = useAuthStore();

    store.completeOAuth('not-a-jwt');

    expect(store.status).toBe('authenticated');
    expect(store.username).toBeNull();
  });

  it('clears the token and records a message when a session expires', () => {
    const store = useAuthStore();
    store.completeOAuth(fakeToken('person@example.com'));

    store.sessionExpired();

    expect(store.status).toBe('login-required');
    expect(store.username).toBeNull();
    expect(store.error).toMatch(/session has expired/i);
    expect(getAuthToken()).toBeNull();
  });

  it('persists the session token in sessionStorage and clears it on logout', () => {
    const store = useAuthStore();
    const token = fakeToken('person@example.com');

    store.completeOAuth(token);
    expect(sessionStorage.getItem('sudu.auth.token')).toBe(token);

    store.logout();
    expect(sessionStorage.getItem('sudu.auth.token')).toBeNull();
  });

  it('restores an authenticated session when a stored token is present at startup', () => {
    const token = fakeToken('person@example.com');
    setAuthToken(token);
    setActivePinia(createPinia());

    const store = useAuthStore();

    expect(store.status).toBe('authenticated');
    expect(store.username).toBe('person@example.com');
    expect(store.isAuthenticated).toBe(true);
  });

  it('hydrates the API client token from sessionStorage on load', async () => {
    const token = fakeToken('reloaded@example.com');
    sessionStorage.setItem('sudu.auth.token', token);
    vi.resetModules();

    const freshClient = await import('../../api/client');
    expect(freshClient.getAuthToken()).toBe(token);
    freshClient.setAuthToken(null);
  });

  it('surfaces the API error message on a failed password login', async () => {
    vi.mocked(authApi.loginRequest).mockRejectedValueOnce(
      new ApiError(401, 'UNAUTHORIZED', 'Invalid username or password.'),
    );
    const store = useAuthStore();
    store.requireLogin();

    const ok = await store.login('manager', 'wrong');

    expect(ok).toBe(false);
    expect(store.status).toBe('login-required');
    expect(store.error).toBe('Invalid username or password.');
    expect(store.isLoggingIn).toBe(false);
  });
});
