import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { ensureGlobalSearchSchema } from './globalSearch';
import { migrateSchema } from './db';
import {
  permanentlyDeleteStory,
  permanentlyEmptyStoryTrash,
} from './storageSafety';

function setupDb() {
  const database = new DatabaseSync(':memory:');
  migrateSchema(database);
  ensureGlobalSearchSchema(database);
  database
    .prepare(
      'INSERT INTO users (id, email, name, password_hash, profile_json, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    )
    .run('u1', 'owner@test.com', 'Ana', 'hash', '{}', Date.now());
  database
    .prepare(
      'INSERT INTO users (id, email, name, password_hash, profile_json, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    )
    .run('u2', 'other@test.com', 'Outro', 'hash', '{}', Date.now());
  return database;
}

function insertStory(
  database: DatabaseSync,
  id: string,
  userId: string,
  deletedAt: number | null,
  title = id,
): void {
  database
    .prepare(
      `INSERT INTO stories (id, user_id, kind, data_json, archived, version, deleted_at, updated_at)
       VALUES (?, ?, 'story', ?, 0, 1, ?, ?)`,
    )
    .run(id, userId, JSON.stringify({ id, kind: 'story', title, messages: [] }), deletedAt, Date.now());
}

function insertStoryScopedData(database: DatabaseSync, storyId: string, userId = 'u1'): void {
  const now = Date.now();
  database
    .prepare(
      `INSERT INTO story_versions (id, story_id, user_id, version, label, data_json, created_at)
       VALUES (?, ?, ?, 1, 'snapshot', '{}', ?)`,
    )
    .run(`version-${storyId}`, storyId, userId, now);
  database
    .prepare(
      `INSERT INTO deleted_messages (id, story_id, user_id, message_id, message_index, message_json, deleted_at)
       VALUES (?, ?, ?, 'message-1', 0, ?, ?)`,
    )
    .run(`deleted-message-${storyId}`, storyId, userId, '{}', now);
  database
    .prepare(
      `INSERT INTO narrative_memories (
        id, story_id, user_id, dimension, importance, status, pinned, content, version, deleted_at, created_at, updated_at
      ) VALUES (?, ?, ?, 'episodica', 'media', 'confirmada', 0, 'memória', 1, NULL, ?, ?)`,
    )
    .run(`memory-${storyId}`, storyId, userId, now, now);
  database
    .prepare(
      `INSERT INTO narrative_memory_versions (
        id, memory_id, user_id, version, content, dimension, status, created_at
      ) VALUES (?, ?, ?, 1, 'memória anterior', 'episodica', 'confirmada', ?)`,
    )
    .run(`memory-version-${storyId}`, `memory-${storyId}`, userId, now);
  database
    .prepare(
      'INSERT INTO scene_panels (story_id, user_id, data_json, updated_at) VALUES (?, ?, ?, ?)',
    )
    .run(storyId, userId, '{}', now);
  database
    .prepare(
      `INSERT INTO narrative_memory_jobs (
        id, user_id, story_id, event_id, job_type, fingerprint, status, available_at, created_at, updated_at
      ) VALUES (?, ?, ?, ?, 'extract', ?, 'queued', ?, ?, ?)`,
    )
    .run(`job-${storyId}`, userId, storyId, `event-${storyId}`, `fingerprint-${storyId}`, now, now, now);
  database
    .prepare(
      `INSERT INTO error_recovery_log (
        id, user_id, story_id, scope, error_message, status, created_at
      ) VALUES (?, ?, ?, 'memory', 'erro de teste', 'open', ?)`,
    )
    .run(`error-${storyId}`, userId, storyId, now);
  database
    .prepare(
      `INSERT INTO narrative_world_facts (
        id, user_id, story_id, statement, category, created_at
      ) VALUES (?, ?, ?, 'um fato', 'EVENT', ?)`,
    )
    .run(`fact-${storyId}`, userId, storyId, now);
  database
    .prepare(
      `INSERT INTO narrative_character_beliefs (
        id, user_id, story_id, character_id, fact_id, statement, epistemic_status, created_at
      ) VALUES (?, ?, ?, 'character-1', ?, 'uma crença', 'acredita', ?)`,
    )
    .run(`belief-${storyId}`, userId, storyId, `fact-${storyId}`, now);
  database
    .prepare(
      `INSERT INTO narrative_relationship_states (
        id, user_id, story_id, source_character_id, target_character_id, created_at
      ) VALUES (?, ?, ?, 'character-1', 'character-2', ?)`,
    )
    .run(`relationship-${storyId}`, userId, storyId, now);
  database
    .prepare(
      `INSERT INTO character_evolutions (
        id, story_id, user_id, character_name, dimension, new_state, created_at
      ) VALUES (?, ?, ?, 'Personagem', 'emocional', 'mudou', ?)`,
    )
    .run(`evolution-${storyId}`, storyId, userId, now);
  database
    .prepare(
      `INSERT INTO character_evolution_history (
        id, evolution_id, story_id, user_id, new_state, created_at
      ) VALUES (?, ?, ?, ?, 'histórico', ?)`,
    )
    .run(`evolution-history-${storyId}`, `evolution-${storyId}`, storyId, userId, now);
  database
    .prepare(
      `INSERT INTO character_evolutions_legacy_archive (
        id, story_id, user_id, canonical_evolution_id, raw_json, archived_at
      ) VALUES (?, ?, ?, ?, '{}', ?)`,
    )
    .run(`legacy-${storyId}`, storyId, userId, `evolution-${storyId}`, now);

  database
    .prepare(
      `INSERT INTO search_items (
        doc_key, user_id, entity_type, title, subtitle, body, story_id, updated_at
      ) VALUES (?, ?, 'story', 'História', '', '', ?, ?)`,
    )
    .run(`story:${storyId}:main`, userId, storyId, now);
  database
    .prepare(
      `INSERT INTO search_fts (doc_key, user_id, entity_type, title, subtitle, body)
       VALUES (?, ?, 'story', 'História', '', '')`,
    )
    .run(`story:${storyId}:main`, userId);
  database
    .prepare(
      `INSERT INTO search_items (
        doc_key, user_id, entity_type, title, subtitle, body, story_id, updated_at
      ) VALUES (?, ?, 'memory', 'Memória', '', '', ?, ?)`,
    )
    .run(`narr:${storyId}:mem:memory-${storyId}`, userId, storyId, now);
  database
    .prepare(
      `INSERT INTO search_fts (doc_key, user_id, entity_type, title, subtitle, body)
       VALUES (?, ?, 'memory', 'Memória', '', '')`,
    )
    .run(`narr:${storyId}:mem:memory-${storyId}`, userId);
}

function insertGlobalData(database: DatabaseSync, userId = 'u1'): void {
  const now = Date.now();
  database
    .prepare(
      `INSERT INTO characters (id, user_id, data_json, version, deleted_at, updated_at)
       VALUES ('global-character', ?, ?, 1, NULL, ?)`,
    )
    .run(userId, JSON.stringify({ id: 'global-character', name: 'Global' }), now);
  database
    .prepare(
      `INSERT INTO general_files (id, user_id, data_json, version, deleted_at, updated_at)
       VALUES ('global-file', ?, ?, 1, NULL, ?)`,
    )
    .run(userId, JSON.stringify({ id: 'global-file', name: 'Arquivo global' }), now);
  database
    .prepare(
      `INSERT INTO global_memories (id, user_id, content, version, deleted_at, created_at)
       VALUES ('global-memory', ?, 'memória global', 1, NULL, ?)`,
    )
    .run(userId, now);
}

function count(database: DatabaseSync, table: string, where: string, ...params: string[]): number {
  const row = database.prepare(`SELECT COUNT(*) AS count FROM ${table} WHERE ${where}`).get(...params) as {
    count: number;
  };
  return Number(row.count);
}

test('exclusão definitiva individual remove todos os registros da história e preserva globais e outras histórias', () => {
  const database = setupDb();
  insertStory(database, 'story-trash', 'u1', Date.now(), 'Lixeira');
  insertStoryScopedData(database, 'story-trash');
  insertStory(database, 'story-other', 'u1', Date.now(), 'Outra');
  insertStoryScopedData(database, 'story-other');
  insertStory(database, 'story-foreign', 'u2', Date.now(), 'Outro usuário');
  insertGlobalData(database);

  const result = permanentlyDeleteStory(database, 'u1', 'story-trash');
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.summary.storyId, 'story-trash');
  assert.equal(result.summary.deletedRows.stories, 1);
  assert.equal(count(database, 'stories', 'id = ?', 'story-trash'), 0);
  for (const table of [
    'story_versions',
    'deleted_messages',
    'narrative_memories',
    'scene_panels',
    'narrative_memory_jobs',
    'error_recovery_log',
    'narrative_world_facts',
    'narrative_character_beliefs',
    'narrative_relationship_states',
    'character_evolutions',
    'character_evolution_history',
    'character_evolutions_legacy_archive',
  ]) {
    assert.equal(count(database, table, 'story_id = ?', 'story-trash'), 0, `${table} ficou órfã`);
  }
  assert.equal(count(database, 'narrative_memory_versions', 'memory_id = ?', 'memory-story-trash'), 0);
  assert.equal(count(database, 'search_items', 'story_id = ?', 'story-trash'), 0);
  assert.equal(count(database, 'search_fts', 'doc_key LIKE ?', 'story:story-trash:%'), 0);
  assert.equal(count(database, 'search_fts', 'doc_key LIKE ?', 'narr:story-trash:%'), 0);

  assert.equal(count(database, 'stories', 'id = ?', 'story-other'), 1);
  assert.equal(count(database, 'narrative_memories', 'story_id = ?', 'story-other'), 1);
  assert.equal(count(database, 'stories', 'id = ?', 'story-foreign'), 1);
  assert.equal(count(database, 'characters', 'id = ?', 'global-character'), 1);
  assert.equal(count(database, 'general_files', 'id = ?', 'global-file'), 1);
  assert.equal(count(database, 'global_memories', 'id = ?', 'global-memory'), 1);
});

test('exclusão definitiva exige que a história esteja na Lixeira e respeita ownership', () => {
  const database = setupDb();
  insertStory(database, 'story-active', 'u1', null);
  insertStory(database, 'story-foreign-trash', 'u2', Date.now());

  assert.deepEqual(permanentlyDeleteStory(database, 'u1', 'story-active'), {
    ok: false,
    reason: 'not_in_trash',
  });
  assert.deepEqual(permanentlyDeleteStory(database, 'u1', 'story-foreign-trash'), {
    ok: false,
    reason: 'not_found',
  });
  assert.equal(count(database, 'stories', 'id = ?', 'story-active'), 1);
  assert.equal(count(database, 'stories', 'id = ?', 'story-foreign-trash'), 1);
});

test('rollback integral restaura filhos quando a remoção do registro da história falha', () => {
  const database = setupDb();
  insertStory(database, 'story-rollback', 'u1', Date.now());
  insertStoryScopedData(database, 'story-rollback');
  database.exec(`
    CREATE TRIGGER force_story_delete_failure
    BEFORE DELETE ON stories
    BEGIN
      SELECT RAISE(ABORT, 'falha de teste');
    END;
  `);

  assert.throws(() => permanentlyDeleteStory(database, 'u1', 'story-rollback'), /falha de teste/);
  assert.equal(count(database, 'stories', 'id = ?', 'story-rollback'), 1);
  assert.equal(count(database, 'narrative_memories', 'story_id = ?', 'story-rollback'), 1);
  assert.equal(count(database, 'narrative_memory_jobs', 'story_id = ?', 'story-rollback'), 1);
  assert.equal(count(database, 'search_items', 'story_id = ?', 'story-rollback'), 2);
  database.exec('DROP TRIGGER force_story_delete_failure');
});

test('esvaziar a Lixeira remove apenas histórias soft-deleted do usuário em uma única transação', () => {
  const database = setupDb();
  insertStory(database, 'trash-one', 'u1', Date.now());
  insertStoryScopedData(database, 'trash-one');
  insertStory(database, 'trash-two', 'u1', Date.now());
  insertStory(database, 'active-story', 'u1', null);
  insertStory(database, 'foreign-trash', 'u2', Date.now());

  const summary = permanentlyEmptyStoryTrash(database, 'u1');
  assert.equal(summary.storyCount, 2);
  assert.equal(summary.deletedRows.stories, 2);
  assert.equal(count(database, 'stories', 'user_id = ? AND deleted_at IS NOT NULL', 'u1'), 0);
  assert.equal(count(database, 'stories', 'id = ?', 'active-story'), 1);
  assert.equal(count(database, 'stories', 'id = ?', 'foreign-trash'), 1);
  assert.equal(count(database, 'narrative_memories', 'story_id = ?', 'trash-one'), 0);
});
