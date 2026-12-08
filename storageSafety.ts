import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import {
  Character,
  DeletedMessageEntry,
  GeneralFileItem,
  Message,
  NarrativeMemoryDimension,
  Story,
  StoryVersionEntry,
  TrashBundle,
  TrashItemKind,
} from '../src/types/elly';

export function withTransaction<T>(database: DatabaseSync, fn: () => T): T {
  database.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    database.exec('COMMIT');
    return result;
  } catch (err) {
    try {
      database.exec('ROLLBACK');
    } catch {
      // Ignore rollback errors if transaction already aborted
    }
    throw err;
  }
}

export type SafeSaveResult<T> =
  | { ok: true; record: T; version: number }
  | { ok: false; reason: 'forbidden' }
  | { ok: false; reason: 'stale'; currentVersion: number; currentRecord: T };

export interface PermanentStoryDeletionCounts {
  storyVersions: number;
  deletedMessages: number;
  narrativeMemories: number;
  narrativeMemoryVersions: number;
  scenePanels: number;
  narrativeMemoryJobs: number;
  errorRecoveryLogs: number;
  narrativeWorldFacts: number;
  narrativeCharacterBeliefs: number;
  narrativeRelationshipStates: number;
  characterEvolutions: number;
  characterEvolutionHistory: number;
  characterEvolutionLegacyArchives: number;
  searchDocuments: number;
  stories: number;
}

export interface PermanentStoryDeletionSummary {
  storyId: string;
  deletedRows: PermanentStoryDeletionCounts;
  durationMs: number;
}

export interface PermanentTrashDeletionSummary {
  storyCount: number;
  deletedRows: PermanentStoryDeletionCounts;
  durationMs: number;
}

export type PermanentStoryDeletionResult =
  | { ok: true; summary: PermanentStoryDeletionSummary }
  | { ok: false; reason: 'not_found' | 'not_in_trash' };

const emptyPermanentDeletionCounts = (): PermanentStoryDeletionCounts => ({
  storyVersions: 0,
  deletedMessages: 0,
  narrativeMemories: 0,
  narrativeMemoryVersions: 0,
  scenePanels: 0,
  narrativeMemoryJobs: 0,
  errorRecoveryLogs: 0,
  narrativeWorldFacts: 0,
  narrativeCharacterBeliefs: 0,
  narrativeRelationshipStates: 0,
  characterEvolutions: 0,
  characterEvolutionHistory: 0,
  characterEvolutionLegacyArchives: 0,
  searchDocuments: 0,
  stories: 0,
});

function addPermanentDeletionCounts(
  target: PermanentStoryDeletionCounts,
  source: PermanentStoryDeletionCounts,
): void {
  (Object.keys(target) as Array<keyof PermanentStoryDeletionCounts>).forEach((key) => {
    target[key] += source[key];
  });
}

function deleteStorySearchDocuments(
  database: DatabaseSync,
  userId: string,
  storyId: string,
): number {
  const hasSearchItems = database
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'search_items'")
    .get();
  const hasSearchFts = database
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'search_fts'")
    .get();
  if (!hasSearchItems && !hasSearchFts) return 0;

  const prefixes = [`story:${storyId}:`, `narr:${storyId}:`];
  let removed = 0;
  for (const prefix of prefixes) {
    const likePattern = `${prefix}%`;
    if (hasSearchFts) {
      database
        .prepare('DELETE FROM search_fts WHERE user_id = ? AND doc_key LIKE ?')
        .run(userId, likePattern);
    }
    if (hasSearchItems) {
      const result = database
        .prepare('DELETE FROM search_items WHERE user_id = ? AND doc_key LIKE ?')
        .run(userId, likePattern);
      removed += Number(result.changes || 0);
    }
  }
  return removed;
}

function permanentlyDeleteStoryWithinTransaction(
  database: DatabaseSync,
  userId: string,
  storyId: string,
): PermanentStoryDeletionCounts {
  const storyRow = database
    .prepare('SELECT id, user_id, deleted_at FROM stories WHERE id = ?')
    .get(storyId) as { id: string; user_id: string; deleted_at: number | null } | undefined;
  if (!storyRow || storyRow.user_id !== userId) {
    throw new Error('História não encontrada para exclusão definitiva.');
  }
  if (storyRow.deleted_at === null || storyRow.deleted_at === undefined) {
    throw new Error('A história precisa estar na lixeira para exclusão definitiva.');
  }

  const counts = emptyPermanentDeletionCounts();
  const deleteRows = (
    key: keyof PermanentStoryDeletionCounts,
    sql: string,
    ...params: Array<string | number>
  ): void => {
    const result = database.prepare(sql).run(...params);
    counts[key] = Number(result.changes || 0);
  };

  // Capture child IDs before removing their parent rows. The user_id predicate
  // is repeated on every delete to prevent cross-account cleanup.
  const memoryRows = database
    .prepare('SELECT id FROM narrative_memories WHERE user_id = ? AND story_id = ?')
    .all(userId, storyId) as Array<{ id: string }>;

  if (memoryRows.length > 0) {
    const memoryIds = memoryRows.map((row) => row.id);
    const placeholders = memoryIds.map(() => '?').join(', ');
    deleteRows(
      'narrativeMemoryVersions',
      `DELETE FROM narrative_memory_versions
       WHERE user_id = ? AND memory_id IN (${placeholders})`,
      userId,
      ...memoryIds,
    );
  }

  // Remove children before the story and preserve global characters/files.
  deleteRows(
    'storyVersions',
    'DELETE FROM story_versions WHERE user_id = ? AND story_id = ?',
    userId,
    storyId,
  );
  deleteRows(
    'deletedMessages',
    'DELETE FROM deleted_messages WHERE user_id = ? AND story_id = ?',
    userId,
    storyId,
  );
  deleteRows(
    'narrativeMemories',
    'DELETE FROM narrative_memories WHERE user_id = ? AND story_id = ?',
    userId,
    storyId,
  );
  deleteRows(
    'scenePanels',
    'DELETE FROM scene_panels WHERE user_id = ? AND story_id = ?',
    userId,
    storyId,
  );
  deleteRows(
    'narrativeMemoryJobs',
    'DELETE FROM narrative_memory_jobs WHERE user_id = ? AND story_id = ?',
    userId,
    storyId,
  );
  deleteRows(
    'errorRecoveryLogs',
    'DELETE FROM error_recovery_log WHERE user_id = ? AND story_id = ?',
    userId,
    storyId,
  );
  deleteRows(
    'narrativeWorldFacts',
    'DELETE FROM narrative_world_facts WHERE user_id = ? AND story_id = ?',
    userId,
    storyId,
  );
  deleteRows(
    'narrativeCharacterBeliefs',
    'DELETE FROM narrative_character_beliefs WHERE user_id = ? AND story_id = ?',
    userId,
    storyId,
  );
  deleteRows(
    'narrativeRelationshipStates',
    'DELETE FROM narrative_relationship_states WHERE user_id = ? AND story_id = ?',
    userId,
    storyId,
  );
  deleteRows(
    'characterEvolutionHistory',
    'DELETE FROM character_evolution_history WHERE user_id = ? AND story_id = ?',
    userId,
    storyId,
  );
  deleteRows(
    'characterEvolutionLegacyArchives',
    'DELETE FROM character_evolutions_legacy_archive WHERE user_id = ? AND story_id = ?',
    userId,
    storyId,
  );
  deleteRows(
    'characterEvolutions',
    'DELETE FROM character_evolutions WHERE user_id = ? AND story_id = ?',
    userId,
    storyId,
  );

  counts.searchDocuments = deleteStorySearchDocuments(database, userId, storyId);
  deleteRows('stories', 'DELETE FROM stories WHERE user_id = ? AND id = ?', userId, storyId);
  return counts;
}

export function permanentlyDeleteStory(
  database: DatabaseSync,
  userId: string,
  storyId: string,
): PermanentStoryDeletionResult {
  const row = database
    .prepare('SELECT user_id, deleted_at FROM stories WHERE id = ?')
    .get(storyId) as { user_id: string; deleted_at: number | null } | undefined;
  if (!row || row.user_id !== userId) return { ok: false, reason: 'not_found' };
  if (row.deleted_at === null || row.deleted_at === undefined) {
    return { ok: false, reason: 'not_in_trash' };
  }

  const startedAt = Date.now();
  try {
    const deletedRows = withTransaction(database, () =>
      permanentlyDeleteStoryWithinTransaction(database, userId, storyId),
    );
    const summary = { storyId, deletedRows, durationMs: Date.now() - startedAt };
    console.info('[story-trash] permanent deletion committed', {
      storyCount: 1,
      durationMs: summary.durationMs,
      deletedRows,
    });
    return { ok: true, summary };
  } catch (error) {
    console.error('[story-trash] permanent deletion rolled back', {
      durationMs: Date.now() - startedAt,
      error: error instanceof Error ? error.message : 'unknown error',
    });
    throw error;
  }
}

export function permanentlyEmptyStoryTrash(
  database: DatabaseSync,
  userId: string,
): PermanentTrashDeletionSummary {
  const startedAt = Date.now();
  try {
    const result = withTransaction(database, () => {
      const rows = database
        .prepare(
          'SELECT id FROM stories WHERE user_id = ? AND deleted_at IS NOT NULL ORDER BY deleted_at ASC',
        )
        .all(userId) as Array<{ id: string }>;
      const deletedRows = emptyPermanentDeletionCounts();
      for (const row of rows) {
        const storyRows = permanentlyDeleteStoryWithinTransaction(database, userId, row.id);
        addPermanentDeletionCounts(deletedRows, storyRows);
      }
      return { storyCount: rows.length, deletedRows };
    });
    const summary = { ...result, durationMs: Date.now() - startedAt };
    console.info('[story-trash] permanent empty committed', {
      storyCount: summary.storyCount,
      durationMs: summary.durationMs,
      deletedRows: summary.deletedRows,
    });
    return summary;
  } catch (error) {
    console.error('[story-trash] permanent empty rolled back', {
      durationMs: Date.now() - startedAt,
      error: error instanceof Error ? error.message : 'unknown error',
    });
    throw error;
  }
}

function pruneVersions(
  database: DatabaseSync,
  table: 'story_versions' | 'character_versions',
  entityColumn: 'story_id' | 'character_id',
  userId: string,
  entityId: string,
  keepCount = 40,
): void {
  database
    .prepare(
      `DELETE FROM ${table}
       WHERE user_id = ? AND ${entityColumn} = ? AND id NOT IN (
         SELECT id FROM ${table}
         WHERE user_id = ? AND ${entityColumn} = ?
         ORDER BY created_at DESC
         LIMIT ?
       )`,
    )
    .run(userId, entityId, userId, entityId, keepCount);
}

export function saveStorySafe(
  database: DatabaseSync,
  userId: string,
  incomingStory: Story,
  options: {
    expectedVersion?: number;
    snapshotLabel?: string;
    forceOverwrite?: boolean;
    archiveRemovedMessages?: boolean;
  } = {},
): SafeSaveResult<Story> {
  const existingRow = database
    .prepare(
      'SELECT id, user_id, version, deleted_at, data_json, updated_at FROM stories WHERE id = ?',
    )
    .get(incomingStory.id) as
    | {
        id: string;
        user_id: string;
        version: number;
        deleted_at: number | null;
        data_json: string;
        updated_at: number;
      }
    | undefined;

  if (existingRow && existingRow.user_id !== userId) {
    return { ok: false, reason: 'forbidden' };
  }

  const existingStory = existingRow
    ? (JSON.parse(existingRow.data_json) as Story)
    : undefined;
  const currentVersion = existingRow ? Number(existingRow.version || 1) : 0;

  if (
    existingRow &&
    !options.forceOverwrite &&
    options.expectedVersion !== undefined &&
    options.expectedVersion !== currentVersion
  ) {
    return {
      ok: false,
      reason: 'stale',
      currentVersion,
      currentRecord: { ...existingStory!, version: currentVersion },
    };
  }

  const now = Date.now();
  const nextVersion = existingRow ? currentVersion + 1 : 1;

  const saved: Story = {
    ...incomingStory,
    version: nextVersion,
    updatedAt: now,
  };

  return withTransaction(database, () => {
    if (existingRow && existingStory) {
      // Auto-archive any removed messages so nothing is silently lost
      if (options.archiveRemovedMessages !== false) {
        const nextIds = new Set((incomingStory.messages || []).map((m) => m.id));
        (existingStory.messages || []).forEach((oldMsg, idx) => {
          if (!nextIds.has(oldMsg.id)) {
            database
              .prepare(
                `INSERT INTO deleted_messages (id, story_id, user_id, message_id, message_index, message_json, deleted_at)
                 VALUES (?, ?, ?, ?, ?, ?, ?)`,
              )
              .run(
                `dmsg-${crypto.randomUUID()}`,
                existingStory.id,
                userId,
                oldMsg.id,
                idx,
                JSON.stringify(oldMsg),
                now,
              );
          }
        });
      }

      // Create snapshot when requested, when message count changed, or every ~3 minutes of edits
      const lastSnap = database
        .prepare(
          'SELECT created_at FROM story_versions WHERE user_id = ? AND story_id = ? ORDER BY created_at DESC LIMIT 1',
        )
        .get(userId, existingStory.id) as { created_at: number } | undefined;
      const msgsChanged =
        (existingStory.messages?.length || 0) !== (incomingStory.messages?.length || 0);
      const shouldSnapshot =
        Boolean(options.snapshotLabel) ||
        msgsChanged ||
        !lastSnap ||
        now - Number(lastSnap.created_at) >= 180_000;

      if (shouldSnapshot) {
        database
          .prepare(
            `INSERT INTO story_versions (id, story_id, user_id, version, label, data_json, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?)`,
          )
          .run(
            `sver-${crypto.randomUUID()}`,
            existingStory.id,
            userId,
            currentVersion,
            options.snapshotLabel || (msgsChanged ? 'Snapshot automático da cena' : 'Edição salva'),
            JSON.stringify({ ...existingStory, version: currentVersion }),
            now,
          );
        pruneVersions(database, 'story_versions', 'story_id', userId, existingStory.id, 40);
      }
    }

    database
      .prepare(
        `INSERT INTO stories (id, user_id, kind, data_json, archived, version, deleted_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, NULL, ?)
         ON CONFLICT(id) DO UPDATE SET
           kind = excluded.kind,
           data_json = excluded.data_json,
           archived = excluded.archived,
           version = excluded.version,
           deleted_at = NULL,
           updated_at = excluded.updated_at
         WHERE stories.user_id = excluded.user_id`,
      )
      .run(
        saved.id,
        userId,
        saved.kind,
        JSON.stringify(saved),
        saved.archived ? 1 : 0,
        nextVersion,
        now,
      );

    return { ok: true, record: saved, version: nextVersion };
  });
}

export function saveCharacterSafe(
  database: DatabaseSync,
  userId: string,
  incomingChar: Character,
  options: {
    expectedVersion?: number;
    snapshotLabel?: string;
    forceOverwrite?: boolean;
  } = {},
): SafeSaveResult<Character> {
  const existingRow = database
    .prepare('SELECT id, user_id, version, data_json FROM characters WHERE id = ?')
    .get(incomingChar.id) as
    | { id: string; user_id: string; version: number; data_json: string }
    | undefined;

  if (existingRow && existingRow.user_id !== userId) {
    return { ok: false, reason: 'forbidden' };
  }

  const existingChar = existingRow
    ? (JSON.parse(existingRow.data_json) as Character)
    : undefined;
  const currentVersion = existingRow ? Number(existingRow.version || 1) : 0;

  if (
    existingRow &&
    !options.forceOverwrite &&
    options.expectedVersion !== undefined &&
    options.expectedVersion !== currentVersion
  ) {
    return {
      ok: false,
      reason: 'stale',
      currentVersion,
      currentRecord: { ...existingChar!, version: currentVersion },
    };
  }

  const now = Date.now();
  const nextVersion = existingRow ? currentVersion + 1 : 1;
  const saved: Character = {
    ...incomingChar,
    version: nextVersion,
    updatedAt: now,
  };

  return withTransaction(database, () => {
    if (existingRow && existingChar) {
      database
        .prepare(
          `INSERT INTO character_versions (id, character_id, user_id, version, label, data_json, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          `cver-${crypto.randomUUID()}`,
          existingChar.id,
          userId,
          currentVersion,
          options.snapshotLabel || 'Edição de ficha',
          JSON.stringify({ ...existingChar, version: currentVersion }),
          now,
        );
      pruneVersions(database, 'character_versions', 'character_id', userId, existingChar.id, 40);
    }

    database
      .prepare(
        `INSERT INTO characters (id, user_id, data_json, version, deleted_at, updated_at)
         VALUES (?, ?, ?, ?, NULL, ?)
         ON CONFLICT(id) DO UPDATE SET
           data_json = excluded.data_json,
           version = excluded.version,
           deleted_at = NULL,
           updated_at = excluded.updated_at
         WHERE characters.user_id = excluded.user_id`,
      )
      .run(saved.id, userId, JSON.stringify(saved), nextVersion, now);

    return { ok: true, record: saved, version: nextVersion };
  });
}

export function saveGeneralFileSafe(
  database: DatabaseSync,
  userId: string,
  incomingFile: GeneralFileItem,
): SafeSaveResult<GeneralFileItem> {
  const existingRow = database
    .prepare('SELECT id, user_id, version FROM general_files WHERE id = ?')
    .get(incomingFile.id) as { id: string; user_id: string; version: number } | undefined;

  if (existingRow && existingRow.user_id !== userId) {
    return { ok: false, reason: 'forbidden' };
  }

  const nextVersion = existingRow ? Number(existingRow.version || 1) + 1 : 1;
  const now = Date.now();
  const saved: GeneralFileItem = {
    ...incomingFile,
    name: String(incomingFile.name),
    createdAt: incomingFile.createdAt || now,
  };

  database
    .prepare(
      `INSERT INTO general_files (id, user_id, data_json, version, deleted_at, updated_at)
       VALUES (?, ?, ?, ?, NULL, ?)
       ON CONFLICT(id) DO UPDATE SET
         data_json = excluded.data_json,
         version = excluded.version,
         deleted_at = NULL,
         updated_at = excluded.updated_at
       WHERE general_files.user_id = excluded.user_id`,
    )
    .run(saved.id, userId, JSON.stringify(saved), nextVersion, now);

  return { ok: true, record: saved, version: nextVersion };
}

export function softDeleteStory(
  database: DatabaseSync,
  userId: string,
  storyId: string,
): boolean {
  const existing = database
    .prepare('SELECT id, user_id, version, data_json FROM stories WHERE id = ? AND deleted_at IS NULL')
    .get(storyId) as
    | { id: string; user_id: string; version: number; data_json: string }
    | undefined;
  if (!existing || existing.user_id !== userId) return false;

  const now = Date.now();
  return withTransaction(database, () => {
    database
      .prepare(
        `INSERT INTO story_versions (id, story_id, user_id, version, label, data_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        `sver-${crypto.randomUUID()}`,
        storyId,
        userId,
        Number(existing.version || 1),
        'Snapshot antes da exclusão',
        existing.data_json,
        now,
      );
    database
      .prepare('UPDATE stories SET deleted_at = ?, updated_at = ? WHERE id = ? AND user_id = ?')
      .run(now, now, storyId, userId);
    return true;
  });
}

export function softDeleteCharacter(
  database: DatabaseSync,
  userId: string,
  characterId: string,
): boolean {
  const existing = database
    .prepare('SELECT id, user_id, version, data_json FROM characters WHERE id = ? AND deleted_at IS NULL')
    .get(characterId) as
    | { id: string; user_id: string; version: number; data_json: string }
    | undefined;
  if (!existing || existing.user_id !== userId) return false;

  const now = Date.now();
  return withTransaction(database, () => {
    database
      .prepare(
        `INSERT INTO character_versions (id, character_id, user_id, version, label, data_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        `cver-${crypto.randomUUID()}`,
        characterId,
        userId,
        Number(existing.version || 1),
        'Snapshot antes da exclusão',
        existing.data_json,
        now,
      );
    database
      .prepare('UPDATE characters SET deleted_at = ?, updated_at = ? WHERE id = ? AND user_id = ?')
      .run(now, now, characterId, userId);
    return true;
  });
}

export function softDeleteMessage(
  database: DatabaseSync,
  userId: string,
  storyId: string,
  messageId: string,
): { ok: boolean; story?: Story } {
  const row = database
    .prepare('SELECT data_json, version FROM stories WHERE id = ? AND user_id = ? AND deleted_at IS NULL')
    .get(storyId, userId) as { data_json: string; version: number } | undefined;
  if (!row) return { ok: false };

  const story = JSON.parse(row.data_json) as Story;
  const idx = (story.messages || []).findIndex((m) => m.id === messageId);
  if (idx === -1) return { ok: false };

  const target = story.messages[idx];
  const nextStory: Story = {
    ...story,
    messages: story.messages.filter((m) => m.id !== messageId),
  };

  const saveRes = saveStorySafe(database, userId, nextStory, {
    expectedVersion: Number(row.version || 1),
    snapshotLabel: 'Antes de remover mensagem',
    archiveRemovedMessages: true,
  });

  if (!saveRes.ok) return { ok: false };
  // Ensure explicit entry exists in case archiveRemovedMessages found it
  const hasEntry = database
    .prepare('SELECT id FROM deleted_messages WHERE user_id = ? AND story_id = ? AND message_id = ? AND restored_at IS NULL')
    .get(userId, storyId, target.id);
  if (!hasEntry) {
    database
      .prepare(
        `INSERT INTO deleted_messages (id, story_id, user_id, message_id, message_index, message_json, deleted_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(`dmsg-${crypto.randomUUID()}`, storyId, userId, target.id, idx, JSON.stringify(target), Date.now());
  }

  return { ok: true, story: saveRes.record };
}

export function listStoryVersions(
  database: DatabaseSync,
  userId: string,
  storyId: string,
): StoryVersionEntry[] {
  const rows = database
    .prepare(
      `SELECT id, story_id, version, label, data_json, created_at
       FROM story_versions
       WHERE user_id = ? AND story_id = ?
       ORDER BY created_at DESC
       LIMIT 40`,
    )
    .all(userId, storyId) as Array<{
    id: string;
    story_id: string;
    version: number;
    label: string;
    data_json: string;
    created_at: number;
  }>;

  return rows.map((r) => {
    let messageCount = 0;
    let title = '';
    try {
      const parsed = JSON.parse(r.data_json) as Story;
      messageCount = parsed.messages?.length || 0;
      title = parsed.title || '';
    } catch {
      // ignore
    }
    return {
      id: r.id,
      storyId: r.story_id,
      version: r.version,
      label: r.label,
      title,
      messageCount,
      createdAt: r.created_at,
    };
  });
}

export function restoreStoryVersion(
  database: DatabaseSync,
  userId: string,
  storyId: string,
  versionId: string,
): Story | null {
  const verRow = database
    .prepare(
      'SELECT data_json, version, label FROM story_versions WHERE id = ? AND story_id = ? AND user_id = ?',
    )
    .get(versionId, storyId, userId) as
    | { data_json: string; version: number; label: string }
    | undefined;
  if (!verRow) return null;

  const currentRow = database
    .prepare('SELECT version FROM stories WHERE id = ? AND user_id = ?')
    .get(storyId, userId) as { version: number } | undefined;

  const targetStory = JSON.parse(verRow.data_json) as Story;
  const saved = saveStorySafe(database, userId, targetStory, {
    expectedVersion: currentRow ? Number(currentRow.version || 1) : undefined,
    archiveRemovedMessages: false,
    snapshotLabel: `Backup automático antes de restaurar v${verRow.version}`,
  });

  if (saved.ok && targetStory.scenePanel) {
    const now = Date.now();
    const restoredScene = {
      ...targetStory.scenePanel,
      updatedAt: now,
    };
    database
      .prepare(
        `INSERT INTO scene_panels (story_id, user_id, data_json, updated_at)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(story_id) DO UPDATE SET
           data_json = excluded.data_json,
           updated_at = excluded.updated_at
         WHERE scene_panels.user_id = excluded.user_id`,
      )
      .run(storyId, userId, JSON.stringify(restoredScene), now);
  }

  return saved.ok ? saved.record : null;
}

export function listCharacterVersions(
  database: DatabaseSync,
  userId: string,
  characterId: string,
) {
  const rows = database
    .prepare(
      `SELECT id, character_id, version, label, data_json, created_at
       FROM character_versions
       WHERE user_id = ? AND character_id = ?
       ORDER BY created_at DESC
       LIMIT 40`,
    )
    .all(userId, characterId) as Array<{
    id: string;
    character_id: string;
    version: number;
    label: string;
    data_json: string;
    created_at: number;
  }>;

  return rows.map((r) => {
    let name = '';
    try {
      name = (JSON.parse(r.data_json) as Character).name || '';
    } catch {
      // ignore
    }
    return {
      id: r.id,
      characterId: r.character_id,
      version: r.version,
      label: r.label,
      name,
      createdAt: r.created_at,
    };
  });
}

export function restoreCharacterVersion(
  database: DatabaseSync,
  userId: string,
  characterId: string,
  versionId: string,
): Character | null {
  const verRow = database
    .prepare(
      'SELECT data_json, version FROM character_versions WHERE id = ? AND character_id = ? AND user_id = ?',
    )
    .get(versionId, characterId, userId) as
    | { data_json: string; version: number }
    | undefined;
  if (!verRow) return null;

  const currentRow = database
    .prepare('SELECT version FROM characters WHERE id = ? AND user_id = ?')
    .get(characterId, userId) as { version: number } | undefined;

  const targetChar = JSON.parse(verRow.data_json) as Character;
  const saved = saveCharacterSafe(database, userId, targetChar, {
    expectedVersion: currentRow ? Number(currentRow.version || 1) : undefined,
    snapshotLabel: `Backup automático antes de restaurar v${verRow.version}`,
  });

  return saved.ok ? saved.record : null;
}

export function softDeleteGlobalMemory(
  database: DatabaseSync,
  userId: string,
  memoryId: string,
): boolean {
  const res = database
    .prepare(
      'UPDATE global_memories SET deleted_at = ? WHERE id = ? AND user_id = ? AND deleted_at IS NULL',
    )
    .run(Date.now(), memoryId, userId);
  return Number(res.changes || 0) > 0;
}

export function softDeleteAllGlobalMemories(database: DatabaseSync, userId: string): number {
  const res = database
    .prepare(
      'UPDATE global_memories SET deleted_at = ? WHERE user_id = ? AND deleted_at IS NULL',
    )
    .run(Date.now(), userId);
  return Number(res.changes || 0);
}

export function softDeleteGeneralFile(
  database: DatabaseSync,
  userId: string,
  fileId: string,
): boolean {
  const now = Date.now();
  const res = database
    .prepare(
      'UPDATE general_files SET deleted_at = ?, updated_at = ? WHERE id = ? AND user_id = ? AND deleted_at IS NULL',
    )
    .run(now, now, fileId, userId);
  return Number(res.changes || 0) > 0;
}

export function listTrash(database: DatabaseSync, userId: string): TrashBundle {
  const storyRows = database
    .prepare(
      'SELECT id, data_json, deleted_at FROM stories WHERE user_id = ? AND deleted_at IS NOT NULL ORDER BY deleted_at DESC',
    )
    .all(userId) as Array<{ id: string; data_json: string; deleted_at: number }>;

  const charRows = database
    .prepare(
      'SELECT id, data_json, deleted_at FROM characters WHERE user_id = ? AND deleted_at IS NOT NULL ORDER BY deleted_at DESC',
    )
    .all(userId) as Array<{ id: string; data_json: string; deleted_at: number }>;

  const msgRows = database
    .prepare(
      `SELECT dm.id, dm.story_id, dm.message_id, dm.message_index, dm.message_json, dm.deleted_at, s.data_json AS story_json
       FROM deleted_messages dm
       LEFT JOIN stories s ON s.id = dm.story_id AND s.user_id = dm.user_id
       WHERE dm.user_id = ? AND dm.restored_at IS NULL
       ORDER BY dm.deleted_at DESC
       LIMIT 60`,
    )
    .all(userId) as Array<{
    id: string;
    story_id: string;
    message_id: string;
    message_index: number;
    message_json: string;
    deleted_at: number;
    story_json: string | null;
  }>;

  const nmemRows = database
    .prepare(
      `SELECT nm.id, nm.story_id, nm.dimension, nm.character_name, nm.content, nm.deleted_at, s.data_json AS story_json
       FROM narrative_memories nm
       LEFT JOIN stories s ON s.id = nm.story_id AND s.user_id = nm.user_id
       WHERE nm.user_id = ? AND nm.deleted_at IS NOT NULL
       ORDER BY nm.deleted_at DESC
       LIMIT 80`,
    )
    .all(userId) as Array<{
    id: string;
    story_id: string;
    dimension: NarrativeMemoryDimension;
    character_name: string | null;
    content: string;
    deleted_at: number;
    story_json: string | null;
  }>;

  const gmemRows = database
    .prepare(
      `SELECT id, content, deleted_at
       FROM global_memories
       WHERE user_id = ? AND deleted_at IS NOT NULL
       ORDER BY deleted_at DESC
       LIMIT 80`,
    )
    .all(userId) as Array<{ id: string; content: string; deleted_at: number }>;

  const fileRows = database
    .prepare(
      `SELECT id, data_json, deleted_at
       FROM general_files
       WHERE user_id = ? AND deleted_at IS NOT NULL
       ORDER BY deleted_at DESC
       LIMIT 60`,
    )
    .all(userId) as Array<{ id: string; data_json: string; deleted_at: number }>;

  return {
    stories: storyRows.map((r) => {
      const st = JSON.parse(r.data_json) as Story;
      return {
        id: r.id,
        title: st.title,
        kind: st.kind,
        messageCount: st.messages?.length || 0,
        deletedAt: r.deleted_at,
      };
    }),
    characters: charRows.map((r) => {
      const ch = JSON.parse(r.data_json) as Character;
      return {
        id: r.id,
        name: ch.name,
        universe: ch.universe,
        deletedAt: r.deleted_at,
      };
    }),
    messages: msgRows.map((r): DeletedMessageEntry => {
      const msg = JSON.parse(r.message_json) as Message;
      let storyTitle = 'História';
      if (r.story_json) {
        try {
          storyTitle = (JSON.parse(r.story_json) as Story).title || storyTitle;
        } catch {
          // ignore
        }
      }
      return {
        id: r.id,
        storyId: r.story_id,
        storyTitle,
        messageId: r.message_id,
        messageIndex: r.message_index,
        role: msg.role,
        content: msg.content,
        deletedAt: r.deleted_at,
      };
    }),
    narrativeMemories: nmemRows.map((r) => {
      let storyTitle = 'História';
      if (r.story_json) {
        try {
          storyTitle = (JSON.parse(r.story_json) as Story).title || storyTitle;
        } catch {
          // ignore
        }
      }
      return {
        id: r.id,
        storyId: r.story_id,
        storyTitle,
        dimension: r.dimension,
        characterName: r.character_name || undefined,
        content: r.content,
        deletedAt: r.deleted_at,
      };
    }),
    globalMemories: gmemRows.map((r) => ({
      id: r.id,
      content: r.content,
      deletedAt: r.deleted_at,
    })),
    generalFiles: fileRows.map((r) => {
      let name = 'Arquivo';
      let mimeType: string | undefined;
      try {
        const f = JSON.parse(r.data_json) as GeneralFileItem;
        name = f.name || name;
        mimeType = f.mimeType;
      } catch {
        // ignore
      }
      return {
        id: r.id,
        name,
        mimeType,
        deletedAt: r.deleted_at,
      };
    }),
  };
}

export function restoreTrashItem(
  database: DatabaseSync,
  userId: string,
  params: { kind: TrashItemKind; id: string },
): { ok: boolean; story?: Story; character?: Character; restoredStoryId?: string } {
  const now = Date.now();
  if (params.kind === 'story') {
    const row = database
      .prepare('SELECT data_json, version FROM stories WHERE id = ? AND user_id = ?')
      .get(params.id, userId) as { data_json: string; version: number } | undefined;
    if (!row) return { ok: false };
    const nextVersion = Number(row.version || 1) + 1;
    const story: Story = {
      ...(JSON.parse(row.data_json) as Story),
      version: nextVersion,
      updatedAt: now,
    };
    database
      .prepare(
        'UPDATE stories SET deleted_at = NULL, data_json = ?, version = ?, updated_at = ? WHERE id = ? AND user_id = ?',
      )
      .run(JSON.stringify(story), nextVersion, now, params.id, userId);
    return { ok: true, story };
  }

  if (params.kind === 'character') {
    const row = database
      .prepare('SELECT data_json, version FROM characters WHERE id = ? AND user_id = ?')
      .get(params.id, userId) as { data_json: string; version: number } | undefined;
    if (!row) return { ok: false };
    const nextVersion = Number(row.version || 1) + 1;
    const character: Character = {
      ...(JSON.parse(row.data_json) as Character),
      version: nextVersion,
      updatedAt: now,
    };
    database
      .prepare(
        'UPDATE characters SET deleted_at = NULL, data_json = ?, version = ?, updated_at = ? WHERE id = ? AND user_id = ?',
      )
      .run(JSON.stringify(character), nextVersion, now, params.id, userId);
    return { ok: true, character };
  }

  if (params.kind === 'narrative_memory') {
    const row = database
      .prepare(
        'SELECT id, story_id FROM narrative_memories WHERE id = ? AND user_id = ? AND deleted_at IS NOT NULL',
      )
      .get(params.id, userId) as { id: string; story_id: string } | undefined;
    if (!row) return { ok: false };
    database
      .prepare(
        'UPDATE narrative_memories SET deleted_at = NULL, updated_at = ? WHERE id = ? AND user_id = ?',
      )
      .run(now, params.id, userId);
    return { ok: true, restoredStoryId: row.story_id };
  }

  if (params.kind === 'global_memory') {
    const res = database
      .prepare(
        'UPDATE global_memories SET deleted_at = NULL WHERE id = ? AND user_id = ? AND deleted_at IS NOT NULL',
      )
      .run(params.id, userId);
    return { ok: Number(res.changes || 0) > 0 };
  }

  if (params.kind === 'general_file') {
    const res = database
      .prepare(
        'UPDATE general_files SET deleted_at = NULL, updated_at = ? WHERE id = ? AND user_id = ? AND deleted_at IS NOT NULL',
      )
      .run(now, params.id, userId);
    return { ok: Number(res.changes || 0) > 0 };
  }

  // Restore deleted message back into its story non-destructively
  const dmsg = database
    .prepare(
      'SELECT id, story_id, message_index, message_json FROM deleted_messages WHERE id = ? AND user_id = ? AND restored_at IS NULL',
    )
    .get(params.id, userId) as
    | { id: string; story_id: string; message_index: number; message_json: string }
    | undefined;
  if (!dmsg) return { ok: false };

  const storyRow = database
    .prepare('SELECT data_json, version FROM stories WHERE id = ? AND user_id = ?')
    .get(dmsg.story_id, userId) as { data_json: string; version: number } | undefined;
  if (!storyRow) return { ok: false };

  const story = JSON.parse(storyRow.data_json) as Story;
  const restoredMsg = JSON.parse(dmsg.message_json) as Message;
  const msgs = [...(story.messages || [])];
  if (!msgs.some((m) => m.id === restoredMsg.id)) {
    const insertAt = Math.max(0, Math.min(dmsg.message_index, msgs.length));
    msgs.splice(insertAt, 0, restoredMsg);
  }

  const saved = saveStorySafe(
    database,
    userId,
    { ...story, messages: msgs },
    {
      expectedVersion: Number(storyRow.version || 1),
      archiveRemovedMessages: false,
      snapshotLabel: 'Restauração de mensagem da lixeira',
    },
  );
  if (!saved.ok) return { ok: false };

  database
    .prepare('UPDATE deleted_messages SET restored_at = ? WHERE id = ? AND user_id = ?')
    .run(now, dmsg.id, userId);

  return { ok: true, story: saved.record };
}
