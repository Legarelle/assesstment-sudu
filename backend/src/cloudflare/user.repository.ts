import type {
  CreateUserRecord,
  StoredUser,
  UserRepository,
} from '../modules/auth/user.repository.js';
import type { D1Database } from './d1.types.js';

interface UserRow {
  id: number;
  username: string;
  email: string | null;
  password_hash: string | null;
  provider: string | null;
  provider_subject: string | null;
  created_at: string;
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

export function createD1UserRepository(db: D1Database): UserRepository {
  return {
    async findByUsername(username) {
      const row = await db
        .prepare(`SELECT ${USER_COLUMNS} FROM users WHERE username = ?`)
        .bind(username)
        .first<UserRow>();
      return row ? toUser(row) : undefined;
    },

    async findByEmail(email) {
      const row = await db
        .prepare(`SELECT ${USER_COLUMNS} FROM users WHERE email = ?`)
        .bind(email)
        .first<UserRow>();
      return row ? toUser(row) : undefined;
    },

    async findByProvider(provider, providerSubject) {
      const row = await db
        .prepare(`SELECT ${USER_COLUMNS} FROM users WHERE provider = ? AND provider_subject = ?`)
        .bind(provider, providerSubject)
        .first<UserRow>();
      return row ? toUser(row) : undefined;
    },

    async create(record: CreateUserRecord) {
      const result = await db
        .prepare(
          `INSERT OR IGNORE INTO users (username, email, password_hash, provider, provider_subject, created_at)
           VALUES (?, ?, ?, ?, ?, ?)`,
        )
        .bind(
          record.username,
          record.email,
          record.passwordHash,
          record.provider ?? null,
          record.providerSubject ?? null,
          record.createdAt,
        )
        .run();
      if (!result.success) throw new Error(result.error ?? 'Could not create D1 user.');
      if (result.meta.changes !== 1 || result.meta.last_row_id === undefined) return null;

      const row = await db
        .prepare(`SELECT ${USER_COLUMNS} FROM users WHERE id = ?`)
        .bind(result.meta.last_row_id)
        .first<UserRow>();
      return row ? toUser(row) : null;
    },

    async linkProvider(id, provider, providerSubject) {
      const result = await db
        .prepare(
          `UPDATE OR IGNORE users SET provider = ?, provider_subject = ? WHERE id = ? AND provider IS NULL`,
        )
        .bind(provider, providerSubject, id)
        .run();
      if (!result.success) throw new Error(result.error ?? 'Could not link D1 user provider.');
    },
  };
}
