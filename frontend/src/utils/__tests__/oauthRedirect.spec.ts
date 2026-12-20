import { describe, expect, it } from 'vitest';
import { decodeJwtSubject } from '../jwt';
import { oauthErrorMessage, parseOAuthRedirect } from '../oauthRedirect';

function fakeToken(payload: object): string {
  const encode = (value: object) =>
    btoa(JSON.stringify(value)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode(payload)}.signature`;
}

describe('parseOAuthRedirect', () => {
  it('reads a token from the URL fragment', () => {
    const result = parseOAuthRedirect(new URL('http://localhost:5173/#oauth_token=abc.def.ghi'));
    expect(result).toEqual({ token: 'abc.def.ghi', error: null });
  });

  it('reads an error from the query string', () => {
    const result = parseOAuthRedirect(new URL('http://localhost:5173/?oauth_error=access_denied'));
    expect(result).toEqual({ token: null, error: 'access_denied' });
  });

  it('returns empty values for a normal app URL', () => {
    expect(parseOAuthRedirect(new URL('http://localhost:5173/'))).toEqual({
      token: null,
      error: null,
    });
  });
});

describe('oauthErrorMessage', () => {
  it('maps known error codes and provider availability', () => {
    expect(oauthErrorMessage('access_denied')).toBe('Sign-in was cancelled.');
    expect(oauthErrorMessage('state_mismatch')).toMatch(/session expired/i);
    expect(oauthErrorMessage('google_unavailable')).toBe(
      'Google sign-in is not available right now. Use your username and password instead.',
    );
    expect(oauthErrorMessage('github_unavailable')).toBe(
      'GitHub sign-in is not available right now. Use your username and password instead.',
    );
    expect(oauthErrorMessage('something_else')).toBe(
      'Sign-in could not be completed. Please try again.',
    );
    expect(oauthErrorMessage(null)).toBeNull();
  });
});

describe('decodeJwtSubject', () => {
  it('decodes the sub claim from a JWT payload', () => {
    expect(decodeJwtSubject(fakeToken({ sub: 'manager@example.com', exp: 123 }))).toBe(
      'manager@example.com',
    );
  });

  it('returns null for malformed tokens and missing subjects', () => {
    expect(decodeJwtSubject('not-a-jwt')).toBeNull();
    expect(decodeJwtSubject('a.b')).toBeNull();
    expect(decodeJwtSubject(fakeToken({ role: 'manager' }))).toBeNull();
    expect(decodeJwtSubject('a.!!!.c')).toBeNull();
  });
});
