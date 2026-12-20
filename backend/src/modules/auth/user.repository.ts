import type Database from 'better-sqlite3';

interface UserRow {
  id: number;
  username: string;
  email: string | null;
  password_hash: string | null;
  provider: string | null;
  provider_subject: string | null;
  created_at: string;
}

export interface StoredUser {
  id: number;
  username: string;
  email: string | null;
  passwordHash: string | null;
  provider: string | null;
  providerSubject: string | null;
  createdAt: string;
}

export interface CreateUserRecord {
  username: string;
  email: string | null;
  passwordHash: string | null;
  provider?: string | null;
  providerSubject?: string | null;
  createdAt: string;
}

export type Awaitable<T> = T | Promise<T>;

export interface UserRepository {
  findByUsername(username: string): Awaitable<StoredUser | undefined>;
  findByEmail(email: string): Awaitable<StoredUser | undefined>;
  findByProvider(provider: string, providerSubject: string): Awaitable<StoredUser | undefined>;
  /** Inserts a user, or returns null if a unique constraint (username/email/provider) is hit. */
  create(record: CreateUserRecord): Awaitable<StoredUser | null>;
  linkProvider(id: number, provider: string, providerSubject: string): Awaitable<void>;
}

const USER_COLUMNS = 'id, username, email, password_hash, provider, provider_subject, created_at';

function toUser(row: UserRow): StoredUser {
  return {
    id: row.id,
    username: row.username,
    email: row.email,
    passwordHash: row.password_hash,
    provider: row.provider,
    providerSubject: row.provider_subject,
    createdAt: row.created_at,
  };
}

function isConstraintError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    typeof (error as { code?: unknown }).code === 'string' &&
    (error as { code: string }).code.startsWith('SQLITE_CONSTRAINT')
  );
}

export function createUserRepository(db: Database.Database): UserRepository {
  const findByUsernameStatement = db.prepare(
    `SELECT ${USER_COLUMNS} FROM users WHERE username = ?`,
  );
  const findByEmailStatement = db.prepare(`SELECT ${USER_COLUMNS} FROM users WHERE email = ?`);
  const findByProviderStatement = db.prepare(
    `SELECT ${USER_COLUMNS} FROM users WHERE provider = ? AND provider_subject = ?`,
  );
  const findByIdStatement = db.prepare(`SELECT ${USER_COLUMNS} FROM users WHERE id = ?`);
  const insertStatement = db.prepare(
    `INSERT INTO users (username, email, password_hash, provider, provider_subject, created_at)
     VALUES (@username, @email, @passwordHash, @provider, @providerSubject, @createdAt)`,
  );
  const linkProviderStatement = db.prepare(
    `UPDATE users SET provider = ?, provider_subject = ? WHERE id = ? AND provider IS NULL`,
  );

  return {
    findByUsername(username) {
      const row = findByUsernameStatement.get(username) as UserRow | undefined;
      return row ? toUser(row) : undefined;
    },

    findByEmail(email) {
      const row = findByEmailStatement.get(email) as UserRow | undefined;
      return row ? toUser(row) : undefined;
    },

    findByProvider(provider, providerSubject) {
      const row = findByProviderStatement.get(provider, providerSubject) as UserRow | undefined;
      return row ? toUser(row) : undefined;
    },

    create(record) {
      try {
        const info = insertStatement.run({
          username: record.username,
          email: record.email,
          passwordHash: record.passwordHash,
          provider: record.provider ?? null,
          providerSubject: record.providerSubject ?? null,
          createdAt: record.createdAt,
        });
        const row = findByIdStatement.get(Number(info.lastInsertRowid)) as UserRow | undefined;
        return row ? toUser(row) : null;
      } catch (error) {
        if (isConstraintError(error)) return null;
        throw error;
      }
    },

    linkProvider(id, provider, providerSubject) {
      try {
        linkProviderStatement.run(provider, providerSubject, id);
      } catch (error) {
        if (!isConstraintError(error)) throw error;
      }
    },
  };
}
