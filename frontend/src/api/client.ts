import type { ApiErrorBody, ErrorDetail } from '../types/order';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details: ErrorDetail[] = [],
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/+$/, '');

export function apiUrl(path: string): string {
  return `${API_BASE_URL}${path}`;
}

const AUTH_TOKEN_STORAGE_KEY = 'sudu.auth.token';

function readStoredAuthToken(): string | null {
  try {
    return window.sessionStorage.getItem(AUTH_TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

function persistAuthToken(token: string | null): void {
  try {
    if (token) window.sessionStorage.setItem(AUTH_TOKEN_STORAGE_KEY, token);
    else window.sessionStorage.removeItem(AUTH_TOKEN_STORAGE_KEY);
  } catch {
    // Session storage can be unavailable in restricted or private browser contexts.
  }
}

let authToken: string | null = readStoredAuthToken();

export function setAuthToken(token: string | null): void {
  authToken = token;
  persistAuthToken(token);
}

export function getAuthToken(): string | null {
  return authToken;
}

function isErrorBody(value: unknown): value is ApiErrorBody {
  if (typeof value !== 'object' || value === null) return false;
  const error = (value as { error?: unknown }).error;
  if (typeof error !== 'object' || error === null) return false;
  return typeof (error as { message?: unknown }).message === 'string';
}

async function parseErrorResponse(response: Response): Promise<ApiError> {
  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    // Non-JSON error body; fall through to a generic message.
  }
  if (isErrorBody(body)) {
    const details = Array.isArray(body.error.details) ? body.error.details : [];
    return new ApiError(
      response.status,
      typeof body.error.code === 'string' ? body.error.code : 'UNKNOWN_ERROR',
      body.error.message,
      details,
    );
  }
  const fallback =
    response.status >= 500
      ? 'The server encountered an error. Please try again.'
      : `Request failed with status ${response.status}.`;
  return new ApiError(response.status, 'UNKNOWN_ERROR', fallback);
}

async function sendRequest(path: string, init: RequestInit): Promise<Response> {
  const headers = new Headers(init.headers);
  if (!headers.has('Accept')) headers.set('Accept', 'application/json');
  if (authToken) headers.set('Authorization', `Bearer ${authToken}`);

  let response: Response;
  try {
    response = await fetch(apiUrl(path), { ...init, headers });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error;
    throw new ApiError(
      0,
      'NETWORK_ERROR',
      'Unable to reach the server. Check that the API is running, then try again.',
    );
  }

  if (!response.ok) {
    throw await parseErrorResponse(response);
  }
  return response;
}

async function readJson<T>(response: Response): Promise<T> {
  try {
    return (await response.json()) as T;
  } catch {
    throw new ApiError(
      response.status,
      'INVALID_RESPONSE',
      'The server returned a response that could not be read.',
    );
  }
}

export async function apiRequest<T>(
  path: string,
  options: {
    method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
    body?: unknown;
    signal?: AbortSignal;
  } = {},
): Promise<T> {
  const headers: Record<string, string> = {};
  let body: string | undefined;
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(options.body);
  }

  const response = await sendRequest(path, {
    method: options.method ?? 'GET',
    headers,
    body,
    signal: options.signal,
  });
  return readJson<T>(response);
}

export async function apiUpload<T>(
  path: string,
  file: Blob,
  options: { signal?: AbortSignal } = {},
): Promise<T> {
  const headers: Record<string, string> = {};
  if (file.type) headers['Content-Type'] = file.type;

  const response = await sendRequest(path, {
    method: 'POST',
    headers,
    body: file,
    signal: options.signal,
  });
  return readJson<T>(response);
}

export async function apiFetchBlob(
  path: string,
  options: { signal?: AbortSignal } = {},
): Promise<Blob> {
  const response = await sendRequest(path, {
    method: 'GET',
    headers: { Accept: '*/*' },
    signal: options.signal,
  });
  try {
    return await response.blob();
  } catch {
    throw new ApiError(
      response.status,
      'INVALID_RESPONSE',
      'The server returned a response that could not be read.',
    );
  }
}
