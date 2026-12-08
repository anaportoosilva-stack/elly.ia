import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import {
  buildEvolutionCanonicalKey,
  clampEvolutionScore,
  normalizeEvolutionDimension,
} from '../src/utils/evolutionTimeline';

const configuredDataDir = process.env.ELLY_DATA_DIR?.trim();
export const DATA_DIR = configuredDataDir
  ? path.resolve(configuredDataDir)
  : path.resolve(process.cwd(), 'data');
export const BACKUPS_DIR = path.join(DATA_DIR, 'backups');
fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(BACKUPS_DIR, { recursive: true });
export const DB_PATH = path.join(DATA_DIR, 'elly.sqlite');

export const db = new DatabaseSync(DB_PATH);

export function initializeCoreTables(database: DatabaseSync): void {
  database.exec(`
    PRAGMA busy_timeout = 5000;
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = NORMAL;
    PRAGMA temp_store = MEMORY;
    PRAGMA cache_size = -16000;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS app_config (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      profile_json TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      expires_at INTEGER NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS provider_keys (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      provider TEXT NOT NULL,
      label TEXT NOT NULL,
      encrypted_key TEXT NOT NULL,
      masked_key TEXT NOT NULL,
      base_url TEXT,
      priority INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      failure_count INTEGER NOT NULL DEFAULT 0,
      cooldown_until INTEGER,
      last_error TEXT,
      last_used_at INTEGER,
      updated_at INTEGER NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS stories (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      kind TEXT NOT NULL,
      data_json TEXT NOT NULL,
      archived INTEGER NOT NULL DEFAULT 0,
      version INTEGER NOT NULL DEFAULT 1,
      deleted_at INTEGER,
      updated_at INTEGER NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS characters (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      data_json TEXT NOT NULL,
      version INTEGER NOT NULL DEFAULT 1,
      deleted_at INTEGER,
      updated_at INTEGER NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS global_memories (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      content TEXT NOT NULL,
      version INTEGER NOT NULL DEFAULT 1,
      deleted_at INTEGER,
      created_at INTEGER NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS general_files (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      data_json TEXT NOT NULL,
      version INTEGER NOT NULL DEFAULT 1,
      deleted_at INTEGER,
      updated_at INTEGER NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );
  `);
}

function hasColumn(database: DatabaseSync, tableName: string, columnName: string): boolean {
  const cols = database.prepare(`PRAGMA table_info(${tableName})`).all() as Array<{ name: string }>;
  return cols.some((c) => c.name === columnName);
}

export function migrateSchema(database: DatabaseSync = db): void {
  initializeCoreTables(database);

  // Safe additive columns on existing tables
  const additiveColumns: Array<[string, string, string]> = [
    ['stories', 'version', 'INTEGER NOT NULL DEFAULT 1'],
    ['stories', 'deleted_at', 'INTEGER'],
    ['characters', 'version', 'INTEGER NOT NULL DEFAULT 1'],
    ['characters', 'deleted_at', 'INTEGER'],
    ['general_files', 'version', 'INTEGER NOT NULL DEFAULT 1'],
    ['general_files', 'deleted_at', 'INTEGER'],
    ['global_memories', 'version', 'INTEGER NOT NULL DEFAULT 1'],
    ['global_memories', 'deleted_at', 'INTEGER'],
    ['provider_keys', 'failure_count', 'INTEGER NOT NULL DEFAULT 0'],
    ['provider_keys', 'cooldown_until', 'INTEGER'],
    ['provider_keys', 'last_error', 'TEXT'],
    ['provider_keys', 'last_used_at', 'INTEGER'],
  ];

  for (const [table, col, def] of additiveColumns) {
    if (!hasColumn(database, table, col)) {
      database.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${def};`);
    }
  }

  // Safe non-destructive migration for provider_keys to allow multiple keys per provider
  const pkSchemaRow = database
    .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'provider_keys'")
    .get() as { sql?: string } | undefined;
  const pkSql = pkSchemaRow?.sql || '';
  const needsPkMigration =
    pkSql.includes('UNIQUE(user_id, provider)') ||
    pkSql.includes('UNIQUE (user_id, provider)') ||
    !hasColumn(database, 'provider_keys', 'priority') ||
    !hasColumn(database, 'provider_keys', 'is_active');

  if (needsPkMigration) {
    database.exec('BEGIN IMMEDIATE');
    try {
      database.exec(`
        CREATE TABLE provider_keys_v2 (
          id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL,
          provider TEXT NOT NULL,
          label TEXT NOT NULL,
          encrypted_key TEXT NOT NULL,
          masked_key TEXT NOT NULL,
          base_url TEXT,
          priority INTEGER NOT NULL DEFAULT 0,
          is_active INTEGER NOT NULL DEFAULT 1,
          failure_count INTEGER NOT NULL DEFAULT 0,
          cooldown_until INTEGER,
          last_error TEXT,
          last_used_at INTEGER,
          updated_at INTEGER NOT NULL,
          FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        );
      `);
      const hasPriority = hasColumn(database, 'provider_keys', 'priority');
      const hasIsActive = hasColumn(database, 'provider_keys', 'is_active');
      database.exec(`
        INSERT INTO provider_keys_v2 (
          id, user_id, provider, label, encrypted_key, masked_key, base_url, priority, is_active, updated_at
        )
        SELECT
          id,
          user_id,
          provider,
          label,
          encrypted_key,
          masked_key,
          base_url,
          ${hasPriority ? 'COALESCE(priority, 0)' : '0'},
          ${hasIsActive ? 'COALESCE(is_active, 1)' : '1'},
          updated_at
        FROM provider_keys;
      `);
      database.exec('DROP TABLE provider_keys;');
      database.exec('ALTER TABLE provider_keys_v2 RENAME TO provider_keys;');
      database.exec('COMMIT');
    } catch (err) {
      database.exec('ROLLBACK');
      throw err;
    }
  }

  database.exec(`
    CREATE INDEX IF NOT EXISTS idx_provider_keys_user_prov
      ON provider_keys(user_id, provider, is_active DESC, priority DESC, updated_at DESC);

    CREATE INDEX IF NOT EXISTS idx_stories_user_deleted
      ON stories(user_id, deleted_at, updated_at DESC);

    CREATE INDEX IF NOT EXISTS idx_characters_user_deleted
      ON characters(user_id, deleted_at, updated_at DESC);

    CREATE TABLE IF NOT EXISTS story_versions (
      id TEXT PRIMARY KEY,
      story_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      version INTEGER NOT NULL,
      label TEXT NOT NULL,
      data_json TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_story_versions_lookup
      ON story_versions(user_id, story_id, created_at DESC);

    CREATE TABLE IF NOT EXISTS character_versions (
      id TEXT PRIMARY KEY,
      character_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      version INTEGER NOT NULL,
      label TEXT NOT NULL,
      data_json TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_character_versions_lookup
      ON character_versions(user_id, character_id, created_at DESC);

    CREATE TABLE IF NOT EXISTS deleted_messages (
      id TEXT PRIMARY KEY,
      story_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      message_id TEXT NOT NULL,
      message_index INTEGER NOT NULL,
      message_json TEXT NOT NULL,
      deleted_at INTEGER NOT NULL,
      restored_at INTEGER,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_deleted_messages_lookup
      ON deleted_messages(user_id, story_id, deleted_at DESC);

    CREATE TABLE IF NOT EXISTS narrative_memories (
      id TEXT PRIMARY KEY,
      story_id TEXT NOT NULL,
      branch_id TEXT,
      user_id TEXT NOT NULL,
      dimension TEXT NOT NULL,
      character_name TEXT,
      target_character_name TEXT,
      importance TEXT NOT NULL DEFAULT 'media',
      status TEXT NOT NULL DEFAULT 'confirmada',
      pinned INTEGER NOT NULL DEFAULT 0,
      in_story_date TEXT,
      source_message_id TEXT,
      content TEXT NOT NULL,
      tags_json TEXT,
      contradictions_json TEXT,
      version INTEGER NOT NULL DEFAULT 1,
      deleted_at INTEGER,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_narrative_memories_story
      ON narrative_memories(user_id, story_id, deleted_at, dimension, updated_at DESC);

    CREATE TABLE IF NOT EXISTS narrative_memory_versions (
      id TEXT PRIMARY KEY,
      memory_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      version INTEGER NOT NULL,
      content TEXT NOT NULL,
      dimension TEXT NOT NULL,
      status TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_narrative_memory_versions
      ON narrative_memory_versions(user_id, memory_id, created_at DESC);

    CREATE TABLE IF NOT EXISTS character_evolutions (
      id TEXT PRIMARY KEY,
      story_id TEXT NOT NULL,
      branch_id TEXT,
      user_id TEXT NOT NULL,
      character_id TEXT,
      character_name TEXT NOT NULL,
      message_id TEXT,
      dimension TEXT NOT NULL,
      previous_state TEXT,
      new_state TEXT NOT NULL,
      trigger_reason TEXT,
      trust_score INTEGER,
      status TEXT NOT NULL DEFAULT 'confirmada',
      in_story_date TEXT,
      created_at INTEGER NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_character_evolutions_story
      ON character_evolutions(user_id, story_id, character_name, created_at DESC);

    CREATE TABLE IF NOT EXISTS scene_panels (
      story_id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      data_json TEXT NOT NULL,
      updated_at INTEGER NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS backups_log (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      kind TEXT NOT NULL,
      file_path TEXT,
      verified INTEGER NOT NULL DEFAULT 1,
      size_bytes INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_sessions_user
      ON sessions(user_id);
    CREATE INDEX IF NOT EXISTS idx_sessions_expires
      ON sessions(expires_at);
    CREATE INDEX IF NOT EXISTS idx_global_memories_user_deleted
      ON global_memories(user_id, deleted_at, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_general_files_user_deleted
      ON general_files(user_id, deleted_at, updated_at DESC);
    CREATE INDEX IF NOT EXISTS idx_scene_panels_user_story
      ON scene_panels(user_id, story_id);
    CREATE INDEX IF NOT EXISTS idx_backups_log_user
      ON backups_log(user_id, created_at DESC);

    CREATE TABLE IF NOT EXISTS error_recovery_log (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      story_id TEXT,
      scope TEXT NOT NULL,
      error_message TEXT NOT NULL,
      payload_json TEXT,
      status TEXT NOT NULL DEFAULT 'open',
      retry_count INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL,
      resolved_at INTEGER,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_error_recovery_user_status
      ON error_recovery_log(user_id, status, created_at DESC);

    CREATE TABLE IF NOT EXISTS narrative_memory_jobs (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      story_id TEXT NOT NULL,
      event_id TEXT NOT NULL,
      job_type TEXT NOT NULL,
      fingerprint TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'queued',
      attempts INTEGER NOT NULL DEFAULT 0,
      last_error TEXT,
      payload_json TEXT,
      available_at INTEGER NOT NULL,
      locked_at INTEGER,
      completed_at INTEGER,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      UNIQUE(user_id, event_id, job_type),
      UNIQUE(user_id, fingerprint),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_narrative_memory_jobs_ready
      ON narrative_memory_jobs(user_id, status, available_at, created_at);

    CREATE TABLE IF NOT EXISTS narrative_world_facts (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      story_id TEXT NOT NULL,
      origin_message_id TEXT,
      statement TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'EVENT',
      created_at INTEGER NOT NULL,
      UNIQUE(user_id, story_id, statement),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_narrative_world_facts_story
      ON narrative_world_facts(user_id, story_id, created_at DESC);

    CREATE TABLE IF NOT EXISTS narrative_character_beliefs (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      story_id TEXT NOT NULL,
      character_id TEXT NOT NULL,
      fact_id TEXT,
      statement TEXT NOT NULL,
      epistemic_status TEXT NOT NULL,
      source_character_id TEXT,
      confidence REAL NOT NULL DEFAULT 0.5,
      is_fabricated INTEGER NOT NULL DEFAULT 0,
      acquired_turn INTEGER NOT NULL DEFAULT 0,
      active INTEGER NOT NULL DEFAULT 1,
      created_at INTEGER NOT NULL,
      UNIQUE(user_id, story_id, character_id, statement, epistemic_status),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_narrative_beliefs_context
      ON narrative_character_beliefs(user_id, story_id, character_id, active, acquired_turn DESC);

    CREATE TABLE IF NOT EXISTS narrative_relationship_states (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      story_id TEXT NOT NULL,
      source_character_id TEXT NOT NULL,
      target_character_id TEXT NOT NULL,
      affinity REAL NOT NULL DEFAULT 0,
      trust REAL NOT NULL DEFAULT 0.5,
      label TEXT,
      valid_from_turn INTEGER NOT NULL DEFAULT 0,
      valid_to_turn INTEGER,
      reason TEXT,
      created_at INTEGER NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_narrative_relationship_active
      ON narrative_relationship_states(user_id, story_id, source_character_id, target_character_id, valid_to_turn);
  `);

  // Safe additive columns on narrative tables (preserving 100% of existing rows)
  const narrativeAdditiveColumns: Array<[string, string, string]> = [
    ['narrative_memories', 'witnesses_json', 'TEXT'],
    ['narrative_memories', 'excluded_characters_json', 'TEXT'],
    ['narrative_memories', 'knowledge_polarity', 'TEXT'],
    ['narrative_memories', 'memory_category', 'TEXT'],
    ['narrative_memories', 'knowledge_state', 'TEXT'],
    ['narrative_memories', 'unresolved', 'INTEGER NOT NULL DEFAULT 0'],
    ['narrative_memories', 'emotional_impact', 'INTEGER'],
    ['narrative_memory_versions', 'memory_json', 'TEXT'],
    ['narrative_memories', 'character_id', 'TEXT'],
    ['narrative_memories', 'target_character_id', 'TEXT'],
    ['narrative_memories', 'witness_character_ids_json', 'TEXT'],
    ['narrative_memories', 'excluded_character_ids_json', 'TEXT'],
    ['character_evolutions', 'target_character_name', 'TEXT'],
    ['character_evolutions', 'aspect_label', 'TEXT'],
    ['character_evolutions', 'trigger_event', 'TEXT'],
    ['character_evolutions', 'scene_reference', 'TEXT'],
    ['character_evolutions', 'updated_at', 'INTEGER'],
    ['character_evolutions', 'canonical_key', 'TEXT'],
    ['character_evolutions', 'deleted_at', 'INTEGER'],
  ];
  for (const [table, col, def] of narrativeAdditiveColumns) {
    if (!hasColumn(database, table, col)) {
      database.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${def};`);
    }
  }

  database.exec(`
    CREATE TABLE IF NOT EXISTS character_evolution_history (
      id TEXT PRIMARY KEY,
      evolution_id TEXT NOT NULL,
      story_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      previous_value INTEGER,
      new_value INTEGER,
      previous_state TEXT,
      new_state TEXT NOT NULL,
      trigger_reason TEXT,
      trigger_event TEXT,
      scene_reference TEXT,
      in_story_date TEXT,
      message_id TEXT,
      source TEXT NOT NULL DEFAULT 'manual',
      status TEXT NOT NULL DEFAULT 'confirmada',
      created_at INTEGER NOT NULL,
      FOREIGN KEY (evolution_id) REFERENCES character_evolutions(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_character_evolution_history_evo
      ON character_evolution_history(user_id, evolution_id, created_at ASC);
    CREATE INDEX IF NOT EXISTS idx_character_evolution_history_story
      ON character_evolution_history(user_id, story_id, created_at ASC);

    CREATE TABLE IF NOT EXISTS character_evolutions_legacy_archive (
      id TEXT PRIMARY KEY,
      story_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      canonical_evolution_id TEXT NOT NULL,
      raw_json TEXT NOT NULL,
      archived_at INTEGER NOT NULL
    );
  `);

  migrateEvolutionTimeline(database);
}

export function checkpointDatabase(
  database: DatabaseSync = db,
  mode: 'PASSIVE' | 'TRUNCATE' = 'PASSIVE',
): void {
  try {
    database.exec(`PRAGMA wal_checkpoint(${mode});`);
  } catch {
    // Non-fatal if another connection momentarily holds a lock or DB is :memory:
  }
}

export function migrateEvolutionTimeline(database: DatabaseSync): void {
  const rows = database
    .prepare(
      `SELECT id, story_id, branch_id, user_id, character_id, character_name, target_character_name,
              message_id, dimension, aspect_label, previous_state, new_state, trigger_reason,
              trigger_event, scene_reference, trust_score, status, in_story_date, created_at,
              updated_at, canonical_key
       FROM character_evolutions
       WHERE deleted_at IS NULL
       ORDER BY created_at ASC, rowid ASC`,
    )
    .all() as Array<Record<string, unknown>>;

  const historyCounts = new Map<string, number>();
  const countRows = database
    .prepare(
      `SELECT evolution_id, COUNT(*) AS cnt FROM character_evolution_history GROUP BY evolution_id`,
    )
    .all() as Array<{ evolution_id: string; cnt: number }>;
  for (const cr of countRows) {
    historyCounts.set(String(cr.evolution_id), Number(cr.cnt || 0));
  }

  // Group active tracks by (user_id, story_id, canonical_key)
  const groups = new Map<string, { canonicalKey: string; items: Array<Record<string, unknown>> }>();
  let needsMigration = false;

  for (const row of rows) {
    const dim = normalizeEvolutionDimension(String(row.dimension || 'emocional'));
    const computedKey = buildEvolutionCanonicalKey(
      String(row.character_name || ''),
      dim,
      row.target_character_name ? String(row.target_character_name) : null,
      row.aspect_label ? String(row.aspect_label) : null,
    );
    const groupId = `${String(row.user_id)}::${String(row.story_id)}::${computedKey}`;
    const existingGroup = groups.get(groupId);
    if (existingGroup) {
      existingGroup.items.push(row);
      needsMigration = true;
    } else {
      groups.set(groupId, { canonicalKey: computedKey, items: [row] });
    }

    if (
      String(row.canonical_key || '') !== computedKey ||
      row.updated_at === null ||
      row.updated_at === undefined ||
      String(row.dimension || '') !== dim ||
      (historyCounts.get(String(row.id)) || 0) === 0
    ) {
      needsMigration = true;
    }
  }

  if (needsMigration) {
    const now = Date.now();
    database.exec('BEGIN IMMEDIATE');
    try {
      const archiveStmt = database.prepare(
        `INSERT OR IGNORE INTO character_evolutions_legacy_archive
           (id, story_id, user_id, canonical_evolution_id, raw_json, archived_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
      );
      const insertHistStmt = database.prepare(
        `INSERT INTO character_evolution_history (
          id, evolution_id, story_id, user_id, previous_value, new_value,
          previous_state, new_state, trigger_reason, trigger_event, scene_reference,
          in_story_date, message_id, source, status, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      );
      const updateMasterStmt = database.prepare(
        `UPDATE character_evolutions
         SET dimension = ?, aspect_label = ?, target_character_name = ?,
             previous_state = ?, new_state = ?, trigger_reason = ?,
             trigger_event = ?, scene_reference = ?, trust_score = ?,
             status = ?, in_story_date = ?, message_id = ?,
             canonical_key = ?, updated_at = ?
         WHERE id = ? AND user_id = ?`,
      );
      const repointHistStmt = database.prepare(
        `UPDATE character_evolution_history SET evolution_id = ? WHERE evolution_id = ? AND user_id = ?`,
      );
      const deleteDupStmt = database.prepare(
        `DELETE FROM character_evolutions WHERE id = ? AND user_id = ?`,
      );

      for (const { canonicalKey, items } of groups.values()) {
        const master = items[0];
        const masterId = String(master.id);
        const masterUserId = String(master.user_id);
        const masterStoryId = String(master.story_id);
        const normalizedDim = normalizeEvolutionDimension(String(master.dimension || 'emocional'));

        // Archive original raw rows non-destructively before any consolidation
        for (const item of items) {
          archiveStmt.run(
            String(item.id),
            masterStoryId,
            masterUserId,
            masterId,
            JSON.stringify(item),
            now,
          );
        }

        // Track chronological chain across consolidated rows
        let prevValue: number | null = null;
        let prevState: string | null = null;

        for (let idx = 0; idx < items.length; idx++) {
          const item = items[idx];
          const itemId = String(item.id);
          const itemCount = historyCounts.get(itemId) || 0;
          const itemTrust =
            item.trust_score !== null && item.trust_score !== undefined
              ? clampEvolutionScore(Number(item.trust_score)) ?? null
              : null;
          const itemState = String(item.new_state || '');
          const itemPrevState =
            item.previous_state && String(item.previous_state).trim()
              ? String(item.previous_state).trim()
              : prevState;

          if (itemId !== masterId && itemCount > 0) {
            repointHistStmt.run(masterId, itemId, masterUserId);
          } else if (itemCount === 0) {
            const source =
              String(item.status || 'confirmada') === 'inferida' ? 'ai' : 'migration';
            insertHistStmt.run(
              `ceh-mig-${crypto.randomUUID()}`,
              masterId,
              masterStoryId,
              masterUserId,
              prevValue,
              itemTrust,
              itemPrevState || null,
              itemState,
              item.trigger_reason ? String(item.trigger_reason) : null,
              item.trigger_event ? String(item.trigger_event) : null,
              item.scene_reference ? String(item.scene_reference) : null,
              item.in_story_date ? String(item.in_story_date) : null,
              item.message_id ? String(item.message_id) : null,
              source,
              String(item.status || 'confirmada'),
              Number(item.created_at || now) + idx,
            );
          }

          prevValue = itemTrust;
          prevState = itemState;
        }

        // Update canonical master row with the latest state/value in the group
        const latest = items[items.length - 1];
        const secondLatest = items.length >= 2 ? items[items.length - 2] : undefined;
        const resolvedPrevState =
          latest.previous_state && String(latest.previous_state).trim()
            ? String(latest.previous_state).trim()
            : secondLatest?.new_state
              ? String(secondLatest.new_state)
              : null;
        const resolvedUpdatedAt = Math.max(
          Number(latest.updated_at || 0),
          Number(latest.created_at || 0),
          Number(master.created_at || 0),
        );
        const resolvedTrust =
          latest.trust_score !== null && latest.trust_score !== undefined
            ? clampEvolutionScore(Number(latest.trust_score)) ?? null
            : null;
        const resolvedStatus = items.some((it) => String(it.status) === 'confirmada')
          ? 'confirmada'
          : String(latest.status || 'confirmada');

        updateMasterStmt.run(
          normalizedDim,
          latest.aspect_label ? String(latest.aspect_label) : master.aspect_label ? String(master.aspect_label) : null,
          latest.target_character_name
            ? String(latest.target_character_name)
            : master.target_character_name
              ? String(master.target_character_name)
              : null,
          resolvedPrevState,
          String(latest.new_state || master.new_state || ''),
          latest.trigger_reason ? String(latest.trigger_reason) : null,
          latest.trigger_event ? String(latest.trigger_event) : null,
          latest.scene_reference ? String(latest.scene_reference) : null,
          resolvedTrust,
          resolvedStatus,
          latest.in_story_date ? String(latest.in_story_date) : null,
          latest.message_id ? String(latest.message_id) : null,
          canonicalKey,
          resolvedUpdatedAt || now,
          masterId,
          masterUserId,
        );

        // Remove redundant duplicate rows only after history is preserved & archived
        for (let idx = 1; idx < items.length; idx++) {
          deleteDupStmt.run(String(items[idx].id), masterUserId);
        }
      }

      database.exec('COMMIT');
    } catch (err) {
      try {
        database.exec('ROLLBACK');
      } catch {
        // ignore
      }
      throw err;
    }
  }

  database.exec(`
    CREATE UNIQUE INDEX IF NOT EXISTS idx_character_evolutions_canonical
      ON character_evolutions(user_id, story_id, canonical_key)
      WHERE deleted_at IS NULL AND canonical_key IS NOT NULL;
  `);
}

migrateSchema(db);
checkpointDatabase(db, 'PASSIVE');

export function getOrCreateMasterKey(): string {
  const fromEnv = process.env.ENCRYPTION_SECRET || process.env.SESSION_SECRET;
  if (fromEnv && /^[0-9a-f]{64}$/i.test(fromEnv)) {
    return fromEnv;
  }
  const row = db.prepare('SELECT value FROM app_config WHERE key = ?').get('master_key') as
    | { value: string }
    | undefined;
  if (row?.value) {
    return row.value;
  }
  const generated = crypto.randomBytes(32).toString('hex');
  db.prepare('INSERT INTO app_config (key, value) VALUES (?, ?)').run('master_key', generated);
  return generated;
}
