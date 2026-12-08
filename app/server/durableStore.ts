import mysql, { Pool, RowDataPacket } from 'mysql2/promise';

export interface DurableUserRecord {
  id: string;
  email: string;
  name: string;
  passwordHash: string;
  profileJson: string;
  createdAt: number;
}

export interface DurableSessionRecord {
  tokenHash: string;
  userId: string;
  expiresAt: number;
}

export interface DurableProviderKeyRecord {
  id: string;
  userId: string;
  provider: string;
  label: string;
  encryptedKey: string;
  maskedKey: string;
  baseUrl: string | null;
  priority: number;
  isActive: number;
  failureCount: number;
  cooldownUntil: number | null;
  lastError: string | null;
  lastUsedAt: number | null;
  updatedAt: number;
}

interface UserRow extends RowDataPacket {
  id: string;
  email: string;
  name: string;
  password_hash: string;
  profile_json: string;
  created_at: number;
}

interface SessionRow extends RowDataPacket {
  token_hash: string;
  user_id: string;
  expires_at: number;
  email: string;
  name: string;
  profile_json: string;
}

interface ConfigRow extends RowDataPacket {
  value: string;
}

interface ProviderKeyRow extends RowDataPacket {
  id: string;
  user_id: string;
  provider: string;
  label: string;
  encrypted_key: string;
  masked_key: string;
  base_url: string | null;
  priority: number;
  is_active: number;
  failure_count: number;
  cooldown_until: number | null;
  last_error: string | null;
  last_used_at: number | null;
  updated_at: number;
}

const databaseUrl = process.env.DATABASE_URL?.trim() || '';
let pool: Pool | null = null;
let initialization: Promise<boolean> | null = null;

export function durableStoreConfigured(): boolean {
  return Boolean(databaseUrl);
}

function getPool(): Pool | null {
  if (!databaseUrl) return null;
  if (!pool) {
    pool = mysql.createPool({
      uri: databaseUrl,
      waitForConnections: true,
      connectionLimit: 4,
      maxIdle: 2,
      idleTimeout: 240_000,
      enableKeepAlive: true,
      queueLimit: 0,
    });
  }
  return pool;
}

export async function initializeDurableStore(): Promise<boolean> {
  if (!databaseUrl) return false;
  if (!initialization) {
    initialization = (async () => {
      const activePool = getPool();
      if (!activePool) return false;
      const connection = await activePool.getConnection();
      try {
        const statements = [
          `CREATE TABLE IF NOT EXISTS elly_users (
            id VARCHAR(191) NOT NULL PRIMARY KEY,
            email VARCHAR(320) NOT NULL UNIQUE,
            name VARCHAR(255) NOT NULL,
            password_hash TEXT NOT NULL,
            profile_json LONGTEXT NOT NULL,
            created_at BIGINT NOT NULL
          ) ENGINE=InnoDB`,

          `CREATE TABLE IF NOT EXISTS elly_sessions (
            token_hash CHAR(64) NOT NULL PRIMARY KEY,
            user_id VARCHAR(191) NOT NULL,
            expires_at BIGINT NOT NULL,
            INDEX idx_elly_sessions_user (user_id),
            INDEX idx_elly_sessions_expires (expires_at),
            CONSTRAINT fk_elly_sessions_user FOREIGN KEY (user_id)
              REFERENCES elly_users(id) ON DELETE CASCADE
          ) ENGINE=InnoDB`,

          `CREATE TABLE IF NOT EXISTS elly_provider_keys (
            id VARCHAR(191) NOT NULL PRIMARY KEY,
            user_id VARCHAR(191) NOT NULL,
            provider VARCHAR(64) NOT NULL,
            label VARCHAR(255) NOT NULL,
            encrypted_key LONGTEXT NOT NULL,
            masked_key VARCHAR(255) NOT NULL,
            base_url TEXT NULL,
            priority BIGINT NOT NULL DEFAULT 0,
            is_active TINYINT NOT NULL DEFAULT 1,
            failure_count INT NOT NULL DEFAULT 0,
            cooldown_until BIGINT NULL,
            last_error TEXT NULL,
            last_used_at BIGINT NULL,
            updated_at BIGINT NOT NULL,
            INDEX idx_elly_keys_user_provider (user_id, provider, is_active, priority),
            CONSTRAINT fk_elly_provider_keys_user FOREIGN KEY (user_id)
              REFERENCES elly_users(id) ON DELETE CASCADE
          ) ENGINE=InnoDB`,

          `CREATE TABLE IF NOT EXISTS elly_app_config (
            config_key VARCHAR(191) NOT NULL PRIMARY KEY,
            value LONGTEXT NOT NULL
          ) ENGINE=InnoDB`,
        ];
        for (const statement of statements) {
          await connection.query(statement);
        }
        return true;
      } finally {
        connection.release();
      }
    })().catch((error) => {
      initialization = null;
      console.error('Durable database initialization failed; SQLite fallback remains active.', error instanceof Error ? error.message : 'unknown error');
      return false;
    });
  }
  return initialization;
}

async function query<T extends RowDataPacket[]>(
  sql: string,
  values: Array<string | number | null> = [],
): Promise<T> {
  const activePool = getPool();
  if (!activePool) throw new Error('Durable database is not configured.');
  const [rows] = await activePool.execute<T>(sql, values);
  return rows;
}

export async function getDurableConfig(key: string): Promise<string | null> {
  const rows = await query<ConfigRow[]>('SELECT value FROM elly_app_config WHERE config_key = ?', [key]);
  return rows[0]?.value ?? null;
}

export async function setDurableConfig(key: string, value: string): Promise<void> {
  await query(
    `INSERT INTO elly_app_config (config_key, value) VALUES (?, ?)
     ON DUPLICATE KEY UPDATE value = VALUES(value)`,
    [key, value],
  );
}

export async function upsertDurableUser(user: DurableUserRecord): Promise<void> {
  await query(
    `INSERT INTO elly_users (id, email, name, password_hash, profile_json, created_at)
     VALUES (?, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE email = VALUES(email), name = VALUES(name),
       password_hash = VALUES(password_hash), profile_json = VALUES(profile_json)`,
    [user.id, user.email, user.name, user.passwordHash, user.profileJson, user.createdAt],
  );
}

export async function getDurableUserByEmail(email: string): Promise<DurableUserRecord | null> {
  const rows = await query<UserRow[]>(
    `SELECT id, email, name, password_hash, profile_json, created_at
     FROM elly_users WHERE email = ? LIMIT 1`,
    [email],
  );
  const row = rows[0];
  if (!row) return null;
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    passwordHash: row.password_hash,
    profileJson: row.profile_json,
    createdAt: Number(row.created_at),
  };
}

export async function deleteDurableUser(userId: string): Promise<void> {
  await query('DELETE FROM elly_users WHERE id = ?', [userId]);
}

export async function upsertDurableSession(session: DurableSessionRecord): Promise<void> {
  await query(
    `INSERT INTO elly_sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)
     ON DUPLICATE KEY UPDATE user_id = VALUES(user_id), expires_at = VALUES(expires_at)`,
    [session.tokenHash, session.userId, session.expiresAt],
  );
}

export async function getDurableSession(tokenHash: string): Promise<{
  session: DurableSessionRecord;
  user: DurableUserRecord;
} | null> {
  const rows = await query<SessionRow[]>(
    `SELECT s.token_hash, s.user_id, s.expires_at,
            u.id, u.email, u.name, u.password_hash, u.profile_json, u.created_at
     FROM elly_sessions s
     JOIN elly_users u ON u.id = s.user_id
     WHERE s.token_hash = ?
     LIMIT 1`,
    [tokenHash],
  );
  const row = rows[0];
  if (!row) return null;
  return {
    session: {
      tokenHash: row.token_hash,
      userId: row.user_id,
      expiresAt: Number(row.expires_at),
    },
    user: {
      id: row.id,
      email: row.email,
      name: row.name,
      passwordHash: row.password_hash,
      profileJson: row.profile_json,
      createdAt: Number(row.created_at),
    },
  };
}

export async function touchDurableSession(tokenHash: string, expiresAt: number): Promise<void> {
  await query('UPDATE elly_sessions SET expires_at = ? WHERE token_hash = ?', [expiresAt, tokenHash]);
}

export async function deleteDurableSession(tokenHash: string): Promise<void> {
  await query('DELETE FROM elly_sessions WHERE token_hash = ?', [tokenHash]);
}

function fromProviderRow(row: ProviderKeyRow): DurableProviderKeyRecord {
  return {
    id: row.id,
    userId: row.user_id,
    provider: row.provider,
    label: row.label,
    encryptedKey: row.encrypted_key,
    maskedKey: row.masked_key,
    baseUrl: row.base_url,
    priority: Number(row.priority || 0),
    isActive: Number(row.is_active ?? 1),
    failureCount: Number(row.failure_count || 0),
    cooldownUntil: row.cooldown_until === null ? null : Number(row.cooldown_until),
    lastError: row.last_error,
    lastUsedAt: row.last_used_at === null ? null : Number(row.last_used_at),
    updatedAt: Number(row.updated_at),
  };
}

export async function listDurableProviderKeys(userId: string): Promise<DurableProviderKeyRecord[]> {
  const rows = await query<ProviderKeyRow[]>(
    `SELECT id, user_id, provider, label, encrypted_key, masked_key, base_url,
            priority, is_active, failure_count, cooldown_until, last_error,
            last_used_at, updated_at
     FROM elly_provider_keys WHERE user_id = ?
     ORDER BY is_active DESC, priority DESC, updated_at DESC`,
    [userId],
  );
  return rows.map(fromProviderRow);
}

export async function upsertDurableProviderKey(key: DurableProviderKeyRecord): Promise<void> {
  await query(
    `INSERT INTO elly_provider_keys (
       id, user_id, provider, label, encrypted_key, masked_key, base_url,
       priority, is_active, failure_count, cooldown_until, last_error,
       last_used_at, updated_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE
       user_id = VALUES(user_id), provider = VALUES(provider), label = VALUES(label),
       encrypted_key = VALUES(encrypted_key), masked_key = VALUES(masked_key),
       base_url = VALUES(base_url), priority = VALUES(priority), is_active = VALUES(is_active),
       failure_count = VALUES(failure_count), cooldown_until = VALUES(cooldown_until),
       last_error = VALUES(last_error), last_used_at = VALUES(last_used_at),
       updated_at = VALUES(updated_at)`,
    [
      key.id,
      key.userId,
      key.provider,
      key.label,
      key.encryptedKey,
      key.maskedKey,
      key.baseUrl,
      key.priority,
      key.isActive,
      key.failureCount,
      key.cooldownUntil,
      key.lastError,
      key.lastUsedAt,
      key.updatedAt,
    ],
  );
}

export async function deleteDurableProviderKey(userId: string, keyId: string): Promise<void> {
  await query('DELETE FROM elly_provider_keys WHERE id = ? AND user_id = ?', [keyId, userId]);
}

export async function deleteDurableProviderKeysByProvider(userId: string, provider: string): Promise<void> {
  await query('DELETE FROM elly_provider_keys WHERE user_id = ? AND provider = ?', [userId, provider]);
}
