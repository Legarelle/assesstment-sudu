import type { LoginResponse } from '../types/order';
import { apiRequest, apiUrl } from './client';

export type OAuthProvider = 'google' | 'github';

export type OAuthProviders = Record<OAuthProvider, boolean>;

export interface RegisterInput {
  username: string;
  email: string;
  password: string;
}

export type RegisterResult = LoginResponse['data'] & {
  user: { username: string; email: string | null };
};

export async function loginRequest(
  username: string,
  password: string,
): Promise<LoginResponse['data']> {
  const response = await apiRequest<LoginResponse>('/api/auth/login', {
    method: 'POST',
    body: { username, password },
  });
  return response.data;
}

export async function registerRequest(input: RegisterInput): Promise<RegisterResult> {
  const response = await apiRequest<{ data: RegisterResult }>('/api/auth/register', {
    method: 'POST',
    body: input,
  });
  return response.data;
}

export async function fetchOAuthProviders(): Promise<OAuthProviders> {
  const response = await apiRequest<{ data: OAuthProviders }>('/api/auth/oauth/providers');
  return response.data;
}

/** Starts the server-driven OAuth redirect flow for the chosen provider. */
export function beginOAuth(provider: OAuthProvider): void {
  window.location.assign(apiUrl(`/api/auth/oauth/${provider}`));
}
