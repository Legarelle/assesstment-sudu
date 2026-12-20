import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import type { OAuthConfig, OAuthProviderConfig } from '../../config.js';

export type OAuthProviderId = 'google' | 'github';

export function isOAuthProviderId(value: string): value is OAuthProviderId {
  return value === 'google' || value === 'github';
}

export type OAuthFetch = (url: string, init: RequestInit) => Promise<Response>;

export class OAuthFlowError extends Error {
  constructor(readonly code: string) {
    super(code);
    this.name = 'OAuthFlowError';
  }
}

export interface OAuthProfile {
  provider: OAuthProviderId;
  providerSubject: string;
  usernameHint: string;
  subject: string;
  displayName: string;
  email: string | null;
}

export interface OAuthCallbackParams {
  code: string | null;
  state: string | null;
  error: string | null;
}

export interface OAuthService {
  isConfigured(provider: OAuthProviderId): boolean;
  status(): Record<OAuthProviderId, boolean>;
  buildAuthorizeUrl(provider: OAuthProviderId): string;
  completeCallback(provider: OAuthProviderId, params: OAuthCallbackParams): Promise<OAuthProfile>;
}

const STATE_ISSUER = 'sudu-orders-api';
const STATE_AUDIENCE = 'sudu-oauth-state';
const STATE_TTL_SECONDS = 600;
const PROVIDER_TIMEOUT_MS = 10_000;

const GOOGLE_ENDPOINTS = {
  authorizeUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
  tokenUrl: 'https://oauth2.googleapis.com/token',
  userInfoUrl: 'https://openidconnect.googleapis.com/v1/userinfo',
};

const GITHUB_ENDPOINTS = {
  authorizeUrl: 'https://github.com/login/oauth/authorize',
  tokenUrl: 'https://github.com/login/oauth/access_token',
  userUrl: 'https://api.github.com/user',
  emailsUrl: 'https://api.github.com/user/emails',
};

interface GoogleUserInfo {
  sub?: unknown;
  email?: unknown;
  name?: unknown;
}

interface GitHubUser {
  id?: unknown;
  login?: unknown;
  name?: unknown;
  email?: unknown;
}

interface GitHubEmail {
  email?: unknown;
  primary?: unknown;
  verified?: unknown;
}

function readString(value: unknown): string | null {
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : null;
}

export function createOAuthService(dependencies: {
  config: OAuthConfig;
  jwtSecret: string | null;
  fetchImpl?: OAuthFetch;
}): OAuthService {
  const { config, jwtSecret } = dependencies;
  const fetchImpl: OAuthFetch = dependencies.fetchImpl ?? ((url, init) => fetch(url, init));

  function isConfigured(provider: OAuthProviderId): boolean {
    return jwtSecret !== null && config[provider] !== null;
  }

  function requireProvider(provider: OAuthProviderId): OAuthProviderConfig {
    const providerConfig = config[provider];
    if (!jwtSecret || !providerConfig) throw new OAuthFlowError(`${provider}_unavailable`);
    return providerConfig;
  }

  function redirectUri(provider: OAuthProviderId): string {
    return `${config.callbackBaseUrl}/api/auth/oauth/${provider}/callback`;
  }

  function signState(provider: OAuthProviderId): string {
    if (!jwtSecret) throw new OAuthFlowError(`${provider}_unavailable`);
    return jwt.sign(
      { type: 'oauth_state', provider, nonce: crypto.randomBytes(16).toString('hex') },
      jwtSecret,
      { expiresIn: STATE_TTL_SECONDS, issuer: STATE_ISSUER, audience: STATE_AUDIENCE },
    );
  }

  function verifyState(provider: OAuthProviderId, state: string | null): void {
    if (!jwtSecret) throw new OAuthFlowError(`${provider}_unavailable`);
    if (!state) throw new OAuthFlowError('state_mismatch');
    try {
      const decoded = jwt.verify(state, jwtSecret, {
        issuer: STATE_ISSUER,
        audience: STATE_AUDIENCE,
      });
      if (
        typeof decoded === 'string' ||
        decoded.type !== 'oauth_state' ||
        decoded.provider !== provider
      ) {
        throw new Error('Unexpected state payload.');
      }
    } catch {
      throw new OAuthFlowError('state_mismatch');
    }
  }

  async function fetchJson(url: string, init: RequestInit, failureCode: string): Promise<unknown> {
    let response: Response;
    try {
      response = await fetchImpl(url, {
        ...init,
        signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
      });
    } catch {
      throw new OAuthFlowError('provider_unreachable');
    }
    if (!response.ok) throw new OAuthFlowError(failureCode);
    try {
      return (await response.json()) as unknown;
    } catch {
      throw new OAuthFlowError('invalid_provider_response');
    }
  }

  async function exchangeGoogle(
    providerConfig: OAuthProviderConfig,
    code: string,
  ): Promise<OAuthProfile> {
    const tokenBody = new URLSearchParams({
      code,
      client_id: providerConfig.clientId,
      client_secret: providerConfig.clientSecret,
      redirect_uri: redirectUri('google'),
      grant_type: 'authorization_code',
    });
    const tokenJson = await fetchJson(
      GOOGLE_ENDPOINTS.tokenUrl,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          Accept: 'application/json',
        },
        body: tokenBody.toString(),
      },
      'token_exchange_failed',
    );
    const accessToken = readString((tokenJson as { access_token?: unknown }).access_token);
    if (!accessToken) throw new OAuthFlowError('token_exchange_failed');

    const profileJson = await fetchJson(
      GOOGLE_ENDPOINTS.userInfoUrl,
      { headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' } },
      'profile_failed',
    );
    const info = profileJson as GoogleUserInfo;
    const id = readString(info.sub);
    if (!id) throw new OAuthFlowError('profile_failed');
    const email = readString(info.email);
    const displayName = readString(info.name) ?? email ?? 'Google user';
    const usernameHint = email ? (email.split('@')[0] ?? `google_${id}`) : `google_${id}`;
    return {
      provider: 'google',
      providerSubject: id,
      usernameHint,
      subject: email ?? `google:${id}`,
      displayName,
      email,
    };
  }

  async function fetchGitHubEmail(headers: Record<string, string>): Promise<string | null> {
    let emailsJson: unknown;
    try {
      emailsJson = await fetchJson(GITHUB_ENDPOINTS.emailsUrl, { headers }, 'profile_failed');
    } catch {
      return null;
    }
    if (!Array.isArray(emailsJson)) return null;
    const emails = emailsJson as GitHubEmail[];
    const primaryVerified = emails.find(
      (entry) => entry.primary === true && entry.verified === true && readString(entry.email),
    );
    const verified = emails.find((entry) => entry.verified === true && readString(entry.email));
    return readString((primaryVerified ?? verified)?.email);
  }

  async function exchangeGitHub(
    providerConfig: OAuthProviderConfig,
    code: string,
  ): Promise<OAuthProfile> {
    const tokenBody = new URLSearchParams({
      code,
      client_id: providerConfig.clientId,
      client_secret: providerConfig.clientSecret,
      redirect_uri: redirectUri('github'),
    });
    const tokenJson = await fetchJson(
      GITHUB_ENDPOINTS.tokenUrl,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          Accept: 'application/json',
        },
        body: tokenBody.toString(),
      },
      'token_exchange_failed',
    );
    const accessToken = readString((tokenJson as { access_token?: unknown }).access_token);
    if (!accessToken) throw new OAuthFlowError('token_exchange_failed');

    const headers = {
      Authorization: `Bearer ${accessToken}`,
      Accept: 'application/vnd.github+json',
      'User-Agent': 'sudu-orders-api',
    };
    const userJson = await fetchJson(GITHUB_ENDPOINTS.userUrl, { headers }, 'profile_failed');
    const user = userJson as GitHubUser;
    const login = readString(user.login);
    if (!login) throw new OAuthFlowError('profile_failed');

    let email = readString(user.email);
    if (!email) email = await fetchGitHubEmail(headers);
    const displayName = readString(user.name) ?? login;
    const providerSubject =
      typeof user.id === 'number' || typeof user.id === 'string' ? String(user.id) : login;
    return {
      provider: 'github',
      providerSubject,
      usernameHint: login,
      subject: email ?? `github:${login}`,
      displayName,
      email,
    };
  }

  function buildAuthorizeUrl(provider: OAuthProviderId): string {
    const providerConfig = requireProvider(provider);
    const state = signState(provider);
    const params = new URLSearchParams({
      client_id: providerConfig.clientId,
      redirect_uri: redirectUri(provider),
      response_type: 'code',
      state,
    });
    if (provider === 'google') {
      params.set('scope', 'openid email profile');
      params.set('access_type', 'online');
      params.set('prompt', 'select_account');
      return `${GOOGLE_ENDPOINTS.authorizeUrl}?${params.toString()}`;
    }
    params.set('scope', 'read:user user:email');
    params.set('allow_signup', 'true');
    return `${GITHUB_ENDPOINTS.authorizeUrl}?${params.toString()}`;
  }

  async function completeCallback(
    provider: OAuthProviderId,
    params: OAuthCallbackParams,
  ): Promise<OAuthProfile> {
    const providerConfig = requireProvider(provider);
    if (params.error) {
      throw new OAuthFlowError(params.error === 'access_denied' ? 'access_denied' : 'oauth_denied');
    }
    verifyState(provider, params.state);
    if (!params.code) throw new OAuthFlowError('missing_code');
    if (provider === 'google') return exchangeGoogle(providerConfig, params.code);
    return exchangeGitHub(providerConfig, params.code);
  }

  return {
    isConfigured,
    status: () => ({ google: isConfigured('google'), github: isConfigured('github') }),
    buildAuthorizeUrl,
    completeCallback,
  };
}
