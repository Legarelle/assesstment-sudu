import { Buffer } from 'node:buffer';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import {
  AppError,
  BadRequestError,
  NotFoundError,
  RateLimitError,
  UnauthorizedError,
  ValidationError,
  errorBody,
} from '../errors.js';
import type {
  AuthConfig,
  DocumentExtractionConfig,
  OAuthConfig,
  OAuthProviderConfig,
} from '../config.js';
import { createAuthService, type AuthService } from '../modules/auth/auth.service.js';
import {
  loginSchema,
  mapLoginIssues,
  mapRegisterIssues,
  registerSchema,
} from '../modules/auth/auth.controller.js';
import {
  createOAuthService,
  isOAuthProviderId,
  OAuthFlowError,
} from '../modules/auth/oauth.service.js';
import { createDocumentExtractionService } from '../modules/orders/documentExtraction.service.js';
import {
  ACCEPTED_DOCUMENT_MIME_TYPES,
  type AcceptedDocumentMimeType,
} from '../modules/orders/documentTypes.js';
import {
  attachmentResponseHeaders,
  normalizeAttachmentFileName,
} from '../modules/orders/orderAttachment.http.js';
import {
  createOrderAttachmentService,
  type OrderAttachmentService,
} from '../modules/orders/orderAttachment.service.js';
import { createOrderService, type OrderService } from '../modules/orders/order.service.js';
import { createD1OrderAttachmentRepository } from './orderAttachment.repository.js';
import { createD1OrderRepository } from './order.repository.js';
import { createD1UserRepository } from './user.repository.js';
import type { D1Database } from './d1.types.js';

interface RateLimitBinding {
  limit(options: { key: string }): Promise<{ success: boolean }>;
}

export interface CloudflareBindings {
  DB: D1Database;
  API_RATE_LIMITER: RateLimitBinding;
  LOGIN_RATE_LIMITER: RateLimitBinding;
  REGISTER_RATE_LIMITER: RateLimitBinding;
  EXTRACT_RATE_LIMITER: RateLimitBinding;
  AUTH_USERNAME?: string;
  AUTH_PASSWORD_HASH?: string;
  JWT_SECRET?: string;
  JWT_TTL_SECONDS?: string;
  BCRYPT_ROUNDS?: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  GITHUB_CLIENT_ID?: string;
  GITHUB_CLIENT_SECRET?: string;
  OAUTH_CALLBACK_BASE_URL?: string;
  FRONTEND_URL?: string;
  CORS_ORIGIN?: string;
  GEMINI_API_KEY?: string;
  GEMINI_MODEL?: string;
  DOCUMENT_UPLOAD_MAX_BYTES?: string;
  JSON_BODY_LIMIT?: string;
}

interface WorkerServices {
  orders: OrderService;
  attachments: OrderAttachmentService;
  auth: AuthService | null;
  oauth: ReturnType<typeof createOAuthService>;
  extraction: ReturnType<typeof createDocumentExtractionService>;
  maxUploadBytes: number;
  jsonBodyLimit: number;
  frontendUrl: string;
}

type WorkerAppEnv = {
  Bindings: CloudflareBindings;
  Variables: {
    requestId: string;
    services: WorkerServices;
    actor: string;
  };
};

const DEFAULT_DOCUMENT_UPLOAD_MAX_BYTES = 10 * 1024 * 1024;
const DEFAULT_JSON_BODY_LIMIT = '16kb';

function positiveInteger(value: string | undefined, fallback: number, name: string): number {
  if (value === undefined || value.trim() === '') return fallback;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new Error(`${name} must be a positive integer.`);
  }
  return parsed;
}

function byteLimit(value: string | undefined, fallback: string): number {
  const raw = value?.trim() || fallback;
  const match = /^(\d+(?:\.\d+)?)\s*(b|kb|mb)?$/i.exec(raw);
  if (!match) throw new Error('JSON_BODY_LIMIT must be a number followed by b, kb, or mb.');
  const amount = Number(match[1]);
  const multiplier = { b: 1, kb: 1024, mb: 1024 * 1024 }[
    (match[2] ?? 'b').toLowerCase() as 'b' | 'kb' | 'mb'
  ];
  const bytes = Math.floor(amount * multiplier);
  if (!Number.isSafeInteger(bytes) || bytes <= 0) {
    throw new Error('JSON_BODY_LIMIT must be a positive byte limit.');
  }
  return bytes;
}

function authConfig(env: CloudflareBindings): AuthConfig | null {
  const username = env.AUTH_USERNAME?.trim() ?? '';
  const passwordHash = env.AUTH_PASSWORD_HASH?.trim() ?? '';
  const jwtSecret = env.JWT_SECRET?.trim() ?? '';
  const provided = [username, passwordHash, jwtSecret].filter(Boolean).length;
  if (provided === 0) return null;
  if (provided < 3) {
    throw new Error('Set AUTH_USERNAME, AUTH_PASSWORD_HASH, and JWT_SECRET together.');
  }
  if (jwtSecret.length < 32) throw new Error('JWT_SECRET must be at least 32 characters long.');
  const passwordSaltRounds = positiveInteger(env.BCRYPT_ROUNDS, 10, 'BCRYPT_ROUNDS');
  if (passwordSaltRounds < 4 || passwordSaltRounds > 15) {
    throw new Error('BCRYPT_ROUNDS must be between 4 and 15.');
  }
  return {
    username,
    passwordHash,
    jwtSecret,
    tokenTtlSeconds: positiveInteger(env.JWT_TTL_SECONDS, 3600, 'JWT_TTL_SECONDS'),
    passwordSaltRounds,
  };
}

function oauthProviderConfig(
  env: CloudflareBindings,
  provider: 'GOOGLE' | 'GITHUB',
): OAuthProviderConfig | null {
  const clientId = env[`${provider}_CLIENT_ID`]?.trim() ?? '';
  const clientSecret = env[`${provider}_CLIENT_SECRET`]?.trim() ?? '';
  if (!clientId && !clientSecret) return null;
  if (!clientId || !clientSecret) {
    throw new Error(`Set ${provider}_CLIENT_ID and ${provider}_CLIENT_SECRET together.`);
  }
  return { clientId, clientSecret };
}

function createServices(env: CloudflareBindings, origin: string): WorkerServices {
  const auth = authConfig(env);
  const hostname = new URL(origin).hostname;
  const isLocal = hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]';
  if (!auth && !isLocal) {
    throw new Error('Authentication must be configured before exposing the Cloudflare API.');
  }
  const frontendUrl = (env.FRONTEND_URL?.trim() || origin).replace(/\/+$/, '');
  const callbackBaseUrl = (env.OAUTH_CALLBACK_BASE_URL?.trim() || origin).replace(/\/+$/, '');
  const google = oauthProviderConfig(env, 'GOOGLE');
  const github = oauthProviderConfig(env, 'GITHUB');
  if ((google || github) && !auth) {
    throw new Error('Social sign-in requires authentication to be configured.');
  }

  const oauthConfig: OAuthConfig = { google, github, frontendUrl, callbackBaseUrl };
  const documentExtraction: DocumentExtractionConfig = {
    gemini: env.GEMINI_API_KEY?.trim()
      ? {
          apiKey: env.GEMINI_API_KEY.trim(),
          model: env.GEMINI_MODEL?.trim() || 'gemini-3.5-flash-lite',
        }
      : null,
    maxUploadBytes: positiveInteger(
      env.DOCUMENT_UPLOAD_MAX_BYTES,
      DEFAULT_DOCUMENT_UPLOAD_MAX_BYTES,
      'DOCUMENT_UPLOAD_MAX_BYTES',
    ),
  };
  const users = createD1UserRepository(env.DB);
  const clock = () => new Date();
  const orderRepository = createD1OrderRepository(env.DB);

  return {
    orders: createOrderService({
      repository: orderRepository,
      clock,
    }),
    attachments: createOrderAttachmentService({
      orders: orderRepository,
      attachments: createD1OrderAttachmentRepository(env.DB),
      clock,
    }),
    auth: auth ? createAuthService({ config: auth, users }) : null,
    oauth: createOAuthService({ config: oauthConfig, jwtSecret: auth?.jwtSecret ?? null }),
    extraction: createDocumentExtractionService({ config: documentExtraction }),
    maxUploadBytes: documentExtraction.maxUploadBytes,
    jsonBodyLimit: byteLimit(env.JSON_BODY_LIMIT, DEFAULT_JSON_BODY_LIMIT),
    frontendUrl,
  };
}

function clientKey(request: Request): string {
  return request.headers.get('cf-connecting-ip')?.trim() || 'unknown';
}

async function enforceRateLimit(binding: RateLimitBinding, key: string): Promise<void> {
  const result = await binding.limit({ key });
  if (!result.success) throw new RateLimitError();
}

async function readJsonBody(request: Request, maxBytes: number): Promise<unknown> {
  const contentType = request.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase();
  if (contentType !== 'application/json' && !contentType?.endsWith('+json')) return undefined;

  const bytes = new Uint8Array(await request.arrayBuffer());
  if (bytes.byteLength > maxBytes) throw new BadRequestError('Request body is too large.');
  if (bytes.byteLength === 0) return {};
  try {
    return JSON.parse(new TextDecoder().decode(bytes)) as unknown;
  } catch {
    throw new BadRequestError('Request body is malformed.');
  }
}

async function readUpload(request: Request, maxBytes: number): Promise<Buffer> {
  const contentLength = Number(request.headers.get('content-length'));
  if (Number.isFinite(contentLength) && contentLength > maxBytes) {
    throw new ValidationError([{ field: 'file', message: 'The uploaded file is too large.' }]);
  }
  if (!request.body) return Buffer.alloc(0);

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      throw new ValidationError([{ field: 'file', message: 'The uploaded file is too large.' }]);
    }
    chunks.push(value);
  }

  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return Buffer.from(bytes);
}

function requireOrderActor(request: Request, auth: AuthService | null): string {
  if (!auth) return 'local';
  const authorization = request.headers.get('authorization') ?? '';
  const match = /^Bearer\s+(.+)$/i.exec(authorization);
  if (!match?.[1]) throw new UnauthorizedError();
  return auth.verifyToken(match[1]);
}

function queryValue(url: URL, name: string): string | null {
  const value = url.searchParams.get(name);
  return value && value.length > 0 ? value : null;
}

function normalizedContentType(value: string | null): string {
  return (value ?? '').split(';')[0]?.trim().toLowerCase() ?? '';
}

const app = new Hono<WorkerAppEnv>();

app.use(
  '/api/*',
  cors({
    origin: (origin, context) => {
      const allowedOrigins = (context.env.CORS_ORIGIN ?? '')
        .split(',')
        .map((item: string) => item.trim())
        .filter(Boolean);
      return allowedOrigins.includes('*') || allowedOrigins.includes(origin) ? origin : '';
    },
    allowMethods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
    allowHeaders: ['Content-Type', 'Authorization'],
    maxAge: 600,
  }),
);

app.use('/api/*', async (context, next) => {
  const requestId = crypto.randomUUID();
  context.set('requestId', requestId);
  context.header('X-Request-Id', requestId);
  context.header('X-Content-Type-Options', 'nosniff');
  context.header('X-Frame-Options', 'DENY');
  context.header('Referrer-Policy', 'no-referrer');

  const startedAt = Date.now();
  try {
    await next();
  } finally {
    console.log(
      JSON.stringify({
        event: 'request.completed',
        requestId,
        method: context.req.method,
        path: context.req.path,
        status: context.res.status,
        durationMs: Date.now() - startedAt,
      }),
    );
  }
});

app.use('/api/*', async (context, next) => {
  const services = createServices(context.env, new URL(context.req.url).origin);
  context.set('services', services);
  await enforceRateLimit(context.env.API_RATE_LIMITER, clientKey(context.req.raw));
  await next();
});

app.use('/api/orders', async (context, next) => {
  context.set('actor', requireOrderActor(context.req.raw, context.get('services').auth));
  await next();
});

app.use('/api/orders/*', async (context, next) => {
  context.set('actor', requireOrderActor(context.req.raw, context.get('services').auth));
  await next();
});

app.get('/api/health', (context) => context.json({ status: 'ok' }));

app.get('/api/auth/oauth/providers', (context) =>
  context.json({ data: context.get('services').oauth.status() }),
);

app.get('/api/auth/oauth/:provider', (context) => {
  const provider = context.req.param('provider');
  const services = context.get('services');
  if (!isOAuthProviderId(provider)) throw new NotFoundError('Sign-in provider was not found.');
  if (!services.oauth.isConfigured(provider) || !services.auth) {
    return context.redirect(`${services.frontendUrl}/?oauth_error=${provider}_unavailable`, 302);
  }
  try {
    return context.redirect(services.oauth.buildAuthorizeUrl(provider), 302);
  } catch (error) {
    if (error instanceof OAuthFlowError) {
      return context.redirect(
        `${services.frontendUrl}/?oauth_error=${encodeURIComponent(error.code)}`,
        302,
      );
    }
    throw error;
  }
});

app.get('/api/auth/oauth/:provider/callback', async (context) => {
  const provider = context.req.param('provider');
  const services = context.get('services');
  if (!isOAuthProviderId(provider)) throw new NotFoundError('Sign-in provider was not found.');
  try {
    const profile = await services.oauth.completeCallback(provider, {
      code: queryValue(new URL(context.req.url), 'code'),
      state: queryValue(new URL(context.req.url), 'state'),
      error: queryValue(new URL(context.req.url), 'error'),
    });
    if (!services.auth) {
      return context.redirect(`${services.frontendUrl}/?oauth_error=not_configured`, 302);
    }
    const result = await services.auth.loginWithProvider({
      provider,
      providerSubject: profile.providerSubject,
      email: profile.email,
      usernameHint: profile.usernameHint,
    });
    return context.redirect(
      `${services.frontendUrl}/#oauth_token=${encodeURIComponent(result.token)}`,
      302,
    );
  } catch (error) {
    if (error instanceof OAuthFlowError) {
      return context.redirect(
        `${services.frontendUrl}/?oauth_error=${encodeURIComponent(error.code)}`,
        302,
      );
    }
    throw error;
  }
});

app.post('/api/auth/login', async (context) => {
  const services = context.get('services');
  if (!services.auth) throw new NotFoundError();
  await enforceRateLimit(context.env.LOGIN_RATE_LIMITER, clientKey(context.req.raw));
  const parsed = loginSchema.safeParse(await readJsonBody(context.req.raw, services.jsonBodyLimit));
  if (!parsed.success) throw new ValidationError(mapLoginIssues(parsed.error));
  return context.json({
    data: await services.auth.login(parsed.data.username, parsed.data.password),
  });
});

app.post('/api/auth/register', async (context) => {
  const services = context.get('services');
  if (!services.auth) throw new NotFoundError();
  await enforceRateLimit(context.env.REGISTER_RATE_LIMITER, clientKey(context.req.raw));
  const parsed = registerSchema.safeParse(
    await readJsonBody(context.req.raw, services.jsonBodyLimit),
  );
  if (!parsed.success) throw new ValidationError(mapRegisterIssues(parsed.error));
  if (new TextEncoder().encode(parsed.data.password).byteLength > 72) {
    throw new ValidationError([
      { field: 'password', message: 'Password must be 72 bytes or fewer.' },
    ]);
  }
  return context.json({ data: await services.auth.register(parsed.data) }, 201);
});

app.get('/api/orders', async (context) => {
  const orders = await context.get('services').orders.listOrders();
  return context.json({ data: orders, meta: { total: orders.length } });
});

app.get('/api/orders/history', async (context) => {
  const orders = await context.get('services').orders.listHistory();
  return context.json({ data: orders, meta: { total: orders.length } });
});

app.post('/api/orders/extract', async (context) => {
  const services = context.get('services');
  await enforceRateLimit(context.env.EXTRACT_RATE_LIMITER, clientKey(context.req.raw));
  const mimeType = normalizedContentType(context.req.header('content-type') ?? null);
  if (!ACCEPTED_DOCUMENT_MIME_TYPES.includes(mimeType as AcceptedDocumentMimeType)) {
    throw new AppError(415, 'UNSUPPORTED_MEDIA_TYPE', 'Upload a PDF, PNG, JPG, or WebP file.');
  }
  const bytes = await readUpload(context.req.raw, services.maxUploadBytes);
  if (bytes.length === 0) {
    throw new ValidationError([{ field: 'file', message: 'Upload a PDF or image file.' }]);
  }
  const orders = await services.extraction.extractDocument({
    bytes,
    mimeType: mimeType as AcceptedDocumentMimeType,
  });
  return context.json({ data: { orders } });
});

app.get('/api/orders/:id/attachment', async (context) => {
  const document = await context.get('services').attachments.getDocument(context.req.param('id'));
  const headers = attachmentResponseHeaders(
    document.fileName,
    document.mimeType,
    document.bytes.byteLength,
  );
  return new Response(new Uint8Array(document.bytes), { status: 200, headers });
});

app.post('/api/orders/:id/attachment', async (context) => {
  const services = context.get('services');
  const mimeType = normalizedContentType(context.req.header('content-type') ?? null);
  if (!ACCEPTED_DOCUMENT_MIME_TYPES.includes(mimeType as AcceptedDocumentMimeType)) {
    throw new AppError(415, 'UNSUPPORTED_MEDIA_TYPE', 'Upload a PDF, PNG, JPG, or WebP file.');
  }
  const bytes = await readUpload(context.req.raw, services.maxUploadBytes);
  if (bytes.length === 0) {
    throw new ValidationError([{ field: 'file', message: 'Upload a PDF or image file.' }]);
  }
  const fileName = normalizeAttachmentFileName(
    queryValue(new URL(context.req.url), 'fileName'),
    mimeType as AcceptedDocumentMimeType,
  );
  const order = await services.attachments.attachDocument(context.req.param('id'), {
    bytes,
    mimeType: mimeType as AcceptedDocumentMimeType,
    fileName,
  });
  return context.json({ data: order });
});

app.delete('/api/orders/:id/attachment', async (context) => {
  const order = await context.get('services').attachments.removeDocument(context.req.param('id'));
  return context.json({ data: order });
});

app.post('/api/orders', async (context) => {
  const services = context.get('services');
  const order = await services.orders.createOrder(
    await readJsonBody(context.req.raw, services.jsonBodyLimit),
    context.get('actor'),
  );
  context.header('Location', `/api/orders/${order.id}`);
  return context.json({ data: order }, 201);
});

app.post('/api/orders/:id/progress', async (context) => {
  const services = context.get('services');
  const order = await services.orders.addOrderProgress(
    context.req.param('id'),
    await readJsonBody(context.req.raw, services.jsonBodyLimit),
    context.get('actor'),
  );
  return context.json({ data: order });
});

app.patch('/api/orders/:id', async (context) => {
  const services = context.get('services');
  const order = await services.orders.updateOrderStatus(
    context.req.param('id'),
    await readJsonBody(context.req.raw, services.jsonBodyLimit),
    context.get('actor'),
  );
  return context.json({ data: order });
});

app.post('/api/orders/:id/drop', async (context) => {
  const order = await context
    .get('services')
    .orders.dropOrder(context.req.param('id'), context.get('actor'));
  return context.json({ data: order });
});

function describeError(error: unknown): { name: string; message: string; stack?: string } {
  if (error instanceof Error) {
    return {
      name: error.name,
      message: error.message,
      ...(error.stack ? { stack: error.stack } : {}),
    };
  }
  if (typeof error === 'object' && error !== null && 'message' in error) {
    const message = error.message;
    if (typeof message === 'string') {
      const name = 'name' in error && typeof error.name === 'string' ? error.name : 'Error';
      return { name, message };
    }
  }
  return {
    name: 'NonErrorThrown',
    message: typeof error === 'string' ? error : 'A non-Error value was thrown.',
  };
}

app.onError((error, context) => {
  const requestId = context.get('requestId') ?? 'unknown';
  const appError =
    error instanceof AppError
      ? error
      : new AppError(500, 'INTERNAL_ERROR', 'An unexpected error occurred.');
  const log = {
    requestId,
    method: context.req.method,
    path: context.req.path,
    status: appError.status,
    code: appError.code,
  };
  if (appError.status >= 500) {
    console.error(JSON.stringify({ event: 'request.failed', ...log, error: describeError(error) }));
  } else {
    console.warn(JSON.stringify({ event: 'request.rejected', ...log }));
  }
  return new Response(JSON.stringify(errorBody(appError)), {
    status: appError.status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'X-Request-Id': requestId,
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Referrer-Policy': 'no-referrer',
    },
  });
});

app.notFound((_context) => {
  const error = new NotFoundError('Route was not found.');
  return new Response(JSON.stringify(errorBody(error)), {
    status: error.status,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
});

export default app;
