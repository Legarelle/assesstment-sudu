import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import type { AuthConfig } from '../../config.js';
import { EmailTakenError, UnauthorizedError, UsernameTakenError } from '../../errors.js';
import type { StoredUser, UserRepository } from './user.repository.js';

export interface LoginResult {
  token: string;
  tokenType: 'Bearer';
  expiresIn: number;
}

export interface AccountUser {
  username: string;
  email: string | null;
}

export interface RegisterInput {
  username: string;
  email: string;
  password: string;
}

export interface RegisterResult extends LoginResult {
  user: AccountUser;
}

export interface ProviderSignInInput {
  provider: 'google' | 'github';
  providerSubject: string;
  email: string | null;
  usernameHint: string;
}

export interface AuthService {
  login(identifier: string, password: string): Promise<LoginResult>;
  register(input: RegisterInput): Promise<RegisterResult>;
  loginWithProvider(input: ProviderSignInInput): Promise<RegisterResult>;
  verifyToken(token: string): string;
  issueToken(subject: string): string;
}

const JWT_ISSUER = 'sudu-orders-api';
const JWT_AUDIENCE = 'sudu-dashboard';
const USERNAME_MAX_LENGTH = 30;

function sanitizeUsername(raw: string, provider: string, subject: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '_')
    .replace(/^[._-]+|[._-]+$/g, '')
    .slice(0, USERNAME_MAX_LENGTH);
  if (cleaned.length >= 3) return cleaned;
  const safeSubject = subject.toLowerCase().replace(/[^a-z0-9._-]+/g, '');
  const fallback = `${provider}_${cleaned || safeSubject || 'user'}`.slice(0, USERNAME_MAX_LENGTH);
  return fallback.length >= 3 ? fallback : `${fallback}_user`;
}

function withSuffix(base: string, suffix: number): string {
  const tail = `_${suffix}`;
  return `${base.slice(0, USERNAME_MAX_LENGTH - tail.length)}${tail}`;
}

export function createAuthService(dependencies: {
  config: AuthConfig;
  users: UserRepository;
  clock?: () => Date;
}): AuthService {
  const { config, users } = dependencies;
  const clock = dependencies.clock ?? (() => new Date());
  const reservedUsername = config.username.toLowerCase();

  function signToken(subject: string): string {
    return jwt.sign({ sub: subject }, config.jwtSecret, {
      expiresIn: config.tokenTtlSeconds,
      issuer: JWT_ISSUER,
      audience: JWT_AUDIENCE,
    });
  }

  function loginResult(subject: string): LoginResult {
    return {
      token: signToken(subject),
      tokenType: 'Bearer',
      expiresIn: config.tokenTtlSeconds,
    };
  }

  function accountResult(user: StoredUser): RegisterResult {
    return {
      ...loginResult(user.username),
      user: { username: user.username, email: user.email },
    };
  }

  async function usernameIsTaken(username: string): Promise<boolean> {
    return (
      username.toLowerCase() === reservedUsername ||
      (await users.findByUsername(username)) !== undefined
    );
  }

  return {
    async login(identifier, password) {
      const normalized = identifier.trim();
      const envUsernameMatches = normalized === config.username;
      // Always run one bcrypt comparison to keep timing similar for unknown identifiers.
      const envPasswordMatches = await bcrypt.compare(password, config.passwordHash);
      if (envUsernameMatches && envPasswordMatches) {
        return loginResult(config.username);
      }

      const user =
        (await users.findByUsername(normalized)) ??
        (await users.findByEmail(normalized.toLowerCase())) ??
        null;
      if (user?.passwordHash && (await bcrypt.compare(password, user.passwordHash))) {
        return loginResult(user.username);
      }

      throw new UnauthorizedError('Invalid username or password.');
    },

    async register(input) {
      const username = input.username.trim();
      const email = input.email.trim().toLowerCase();
      if (await usernameIsTaken(username)) throw new UsernameTakenError();
      if (await users.findByEmail(email)) throw new EmailTakenError();

      const passwordHash = await bcrypt.hash(input.password, config.passwordSaltRounds);
      const created = await users.create({
        username,
        email,
        passwordHash,
        provider: null,
        providerSubject: null,
        createdAt: clock().toISOString(),
      });
      if (!created) {
        if (await usernameIsTaken(username)) throw new UsernameTakenError();
        throw new EmailTakenError();
      }

      return accountResult(created);
    },

    async loginWithProvider(input) {
      const existingByProvider = await users.findByProvider(input.provider, input.providerSubject);
      if (existingByProvider) return accountResult(existingByProvider);

      const email = input.email ? input.email.trim().toLowerCase() : null;
      if (email) {
        const existingByEmail = await users.findByEmail(email);
        if (existingByEmail) {
          await users.linkProvider(existingByEmail.id, input.provider, input.providerSubject);
          return accountResult(existingByEmail);
        }
      }

      const base = sanitizeUsername(input.usernameHint, input.provider, input.providerSubject);
      let candidate = base;
      let suffix = 2;
      for (let attempt = 0; attempt < 5; attempt += 1) {
        while (await usernameIsTaken(candidate)) {
          candidate = withSuffix(base, suffix);
          suffix += 1;
        }
        const created = await users.create({
          username: candidate,
          email,
          passwordHash: null,
          provider: input.provider,
          providerSubject: input.providerSubject,
          createdAt: clock().toISOString(),
        });
        if (created) return accountResult(created);
        const raced =
          (await users.findByProvider(input.provider, input.providerSubject)) ??
          (email ? await users.findByEmail(email) : undefined);
        if (raced) return accountResult(raced);
        candidate = withSuffix(base, suffix);
        suffix += 1;
      }

      throw new UsernameTakenError('Could not allocate a unique username for this account.');
    },

    issueToken(subject) {
      return signToken(subject);
    },

    verifyToken(token) {
      try {
        const decoded = jwt.verify(token, config.jwtSecret, {
          issuer: JWT_ISSUER,
          audience: JWT_AUDIENCE,
        });
        if (typeof decoded === 'string' || typeof decoded.sub !== 'string') {
          throw new Error('Unexpected token payload.');
        }
        return decoded.sub;
      } catch {
        throw new UnauthorizedError('Invalid or expired authentication token.');
      }
    },
  };
}
