import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

export interface AuthConfig {
  username: string;
  passwordHash: string;
  jwtSecret: string;
  tokenTtlSeconds: number;
  passwordSaltRounds: number;
}

export interface RateLimitConfig {
  enabled: boolean;
  windowMs: number;
  max: number;
  loginMax: number;
  registerMax: number;
  extractMax: number;
}

export interface OAuthProviderConfig {
  clientId: string;
  clientSecret: string;
}

export interface OAuthConfig {
  google: OAuthProviderConfig | null;
  github: OAuthProviderConfig | null;
  callbackBaseUrl: string;
  frontendUrl: string;
}

export interface GeminiConfig {
  apiKey: string;
  model: string;
}

export interface DocumentExtractionConfig {
  gemini: GeminiConfig | null;
  maxUploadBytes: number;
}

export interface AppConfig {
  nodeEnv: string;
  host: string;
  port: number;
  databasePath: string;
  corsOrigins: string[];
  jsonBodyLimit: string;
  rateLimit: RateLimitConfig;
  auth: AuthConfig | null;
  oauth: OAuthConfig;
  documentExtraction: DocumentExtractionConfig;
}

function findRepoRoot(startDir: string): string {
  let dir = startDir;
  for (let depth = 0; depth < 6; depth += 1) {
    const pkgPath = path.join(dir, 'package.json');
    if (fs.existsSync(pkgPath)) {
      try {
        const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as { workspaces?: unknown };
        if (pkg.workspaces) return dir;
      } catch {
        // Ignore unreadable package.json files while walking up.
      }
    }
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return process.cwd();
}

export function getRepoRoot(): string {
  return findRepoRoot(path.dirname(fileURLToPath(import.meta.url)));
}

export function loadDotEnv(repoRoot: string = getRepoRoot()): void {
  const candidates = [path.join(repoRoot, '.env'), path.join(repoRoot, 'backend', '.env')];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) dotenv.config({ path: candidate, quiet: true });
  }
}

function parseInteger(value: string | undefined, fallback: number, name: string): number {
  if (value === undefined || value.trim() === '') return fallback;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new Error(`Environment variable ${name} must be a positive integer.`);
  }
  return parsed;
}

function parseAuth(env: NodeJS.ProcessEnv): AuthConfig | null {
  const username = env.AUTH_USERNAME?.trim() ?? '';
  const passwordHash = env.AUTH_PASSWORD_HASH?.trim() ?? '';
  const jwtSecret = env.JWT_SECRET?.trim() ?? '';
  const provided = [username, passwordHash, jwtSecret].filter((value) => value.length > 0).length;
  if (provided === 0) return null;
  if (provided < 3) {
    throw new Error(
      'Auth is partially configured. Set AUTH_USERNAME, AUTH_PASSWORD_HASH, and JWT_SECRET together, or leave all three unset.',
    );
  }
  if (jwtSecret.length < 32) {
    throw new Error('JWT_SECRET must be at least 32 characters long.');
  }
  const passwordSaltRounds = parseInteger(env.BCRYPT_ROUNDS, 10, 'BCRYPT_ROUNDS');
  if (passwordSaltRounds < 4 || passwordSaltRounds > 15) {
    throw new Error('BCRYPT_ROUNDS must be between 4 and 15.');
  }
  return {
    username,
    passwordHash,
    jwtSecret,
    tokenTtlSeconds: parseInteger(env.JWT_TTL_SECONDS, 3600, 'JWT_TTL_SECONDS'),
    passwordSaltRounds,
  };
}

function parseOAuthProvider(
  env: NodeJS.ProcessEnv,
  name: 'GOOGLE' | 'GITHUB',
): OAuthProviderConfig | null {
  const clientId = env[`${name}_CLIENT_ID`]?.trim() ?? '';
  const clientSecret = env[`${name}_CLIENT_SECRET`]?.trim() ?? '';
  if (!clientId && !clientSecret) return null;
  if (!clientId || !clientSecret) {
    throw new Error(
      `${name} OAuth is partially configured. Set ${name}_CLIENT_ID and ${name}_CLIENT_SECRET together, or leave both unset.`,
    );
  }
  return { clientId, clientSecret };
}

function parseOAuth(
  env: NodeJS.ProcessEnv,
  auth: AuthConfig | null,
  port: number,
  corsOrigins: string[],
): OAuthConfig {
  const google = parseOAuthProvider(env, 'GOOGLE');
  const github = parseOAuthProvider(env, 'GITHUB');
  if ((google || github) && !auth) {
    throw new Error(
      'Social sign-in requires AUTH_USERNAME, AUTH_PASSWORD_HASH, and JWT_SECRET to be configured.',
    );
  }
  const rawCallbackBase = env.OAUTH_CALLBACK_BASE_URL?.trim();
  const callbackBaseUrl = (rawCallbackBase || `http://localhost:${port}`).replace(/\/+$/, '');
  const rawFrontend = env.FRONTEND_URL?.trim();
  const corsFrontend =
    corsOrigins[0] && corsOrigins[0] !== '*' ? corsOrigins[0] : 'http://localhost:5173';
  const frontendUrl = (rawFrontend || corsFrontend).replace(/\/+$/, '');
  return { google, github, callbackBaseUrl, frontendUrl };
}

const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';
const DEFAULT_DOCUMENT_UPLOAD_MAX_BYTES = 10 * 1024 * 1024;

function parseDocumentExtraction(env: NodeJS.ProcessEnv): DocumentExtractionConfig {
  const apiKey = env.GEMINI_API_KEY?.trim() ?? '';
  const model = env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL;
  const maxUploadBytes = parseInteger(
    env.DOCUMENT_UPLOAD_MAX_BYTES,
    DEFAULT_DOCUMENT_UPLOAD_MAX_BYTES,
    'DOCUMENT_UPLOAD_MAX_BYTES',
  );
  return {
    gemini: apiKey ? { apiKey, model } : null,
    maxUploadBytes,
  };
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const repoRoot = getRepoRoot();
  const nodeEnv = env.NODE_ENV?.trim() || 'development';
  const rawDatabasePath = env.DATABASE_PATH?.trim();
  const databasePath = rawDatabasePath
    ? path.isAbsolute(rawDatabasePath)
      ? rawDatabasePath
      : path.resolve(repoRoot, rawDatabasePath)
    : path.join(repoRoot, 'data', 'orders.db');

  const corsOrigins = (env.CORS_ORIGIN?.trim() || 'http://localhost:5173')
    .split(',')
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0);
  const host = env.HOST?.trim() || '0.0.0.0';
  const port = parseInteger(env.PORT, 3001, 'PORT');
  const auth = parseAuth(env);
  const oauth = parseOAuth(env, auth, port, corsOrigins);
  const documentExtraction = parseDocumentExtraction(env);

  return {
    nodeEnv,
    host,
    port,
    databasePath,
    corsOrigins: corsOrigins.length > 0 ? corsOrigins : ['http://localhost:5173'],
    jsonBodyLimit: env.JSON_BODY_LIMIT?.trim() || '16kb',
    rateLimit: {
      enabled: env.RATE_LIMIT_DISABLED !== 'true' && nodeEnv !== 'test',
      windowMs: parseInteger(env.RATE_LIMIT_WINDOW_MS, 15 * 60 * 1000, 'RATE_LIMIT_WINDOW_MS'),
      max: parseInteger(env.RATE_LIMIT_MAX, 300, 'RATE_LIMIT_MAX'),
      loginMax: parseInteger(env.LOGIN_RATE_LIMIT_MAX, 10, 'LOGIN_RATE_LIMIT_MAX'),
      registerMax: parseInteger(env.REGISTER_RATE_LIMIT_MAX, 5, 'REGISTER_RATE_LIMIT_MAX'),
      extractMax: parseInteger(env.EXTRACT_RATE_LIMIT_MAX, 20, 'EXTRACT_RATE_LIMIT_MAX'),
    },
    auth,
    oauth,
    documentExtraction,
  };
}
