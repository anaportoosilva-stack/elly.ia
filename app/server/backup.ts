import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { BACKUPS_DIR } from './db';
import { saveCharacterSafe, saveGeneralFileSafe, saveStorySafe, withTransaction } from './storageSafety';
import {
  BackupEntry,
  Character,
  CharacterEvolutionChangeSource,
  CharacterEvolutionEntry,
  CharacterEvolutionHistoryEntry,
  GeneralFileItem,
  NarrativeMemoryItem,
  ScenePanelState,
  Story,
} from '../src/types/elly';
import {
  buildEvolutionCanonicalKey,
  normalizeEvolutionDimension,
} from '../src/utils/evolutionTimeline';

function sanitizeLabel(label: string): string {
  return (label || 'manual')
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32) || 'manual';
}

export function resolveSafeBackupFilePath(fileName: string, backupsDir = BACKUPS_DIR): string {
  const baseName = path.basename(fileName);
  const resolved = path.resolve(backupsDir, baseName);
  if (!resolved.startsWith(backupsDir + path.sep)) {
    throw new Error('Caminho de backup inválido.');
  }
  return resolved;
}

export function createVerifiedSqliteBackup(
  database: DatabaseSync,
  userId: string,
  kind: string = 'manual',
  backupsDir: string = BACKUPS_DIR,
): BackupEntry {
  fs.mkdirSync(backupsDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const safeKind = sanitizeLabel(kind);
  const fileName = `elly-${safeKind}-${stamp}-${crypto.randomUUID().slice(0, 6)}.sqlite`;
  const targetPath = resolveSafeBackupFilePath(fileName, backupsDir);

  const escapedPath = targetPath.replace(/'/g, "''");
  database.exec(`VACUUM INTO '${escapedPath}';`);

  // Verify SQLite integrity independently
  let verified = false;
  const checkDb = new DatabaseSync(targetPath, { readOnly: true });
  try {
    const checkRow = checkDb.prepare('PRAGMA integrity_check;').get() as
      | { integrity_check?: string }
      | undefined;
    verified = checkRow?.integrity_check === 'ok';
  } finally {
    checkDb.close();
  }

  if (!verified) {
    try {
      fs.unlinkSync(targetPath);
    } catch {
      // ignore
    }
    throw new Error('Falha na verificação de integridade do backup SQLite.');
  }

  const stat = fs.statSync(targetPath);
  const id = `bkp-${crypto.randomUUID()}`;
  const now = Date.now();

  database
    .prepare(
      `INSERT INTO backups_log (id, user_id, kind, file_path, verified, size_bytes, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(id, userId, safeKind, fileName, 1, stat.size, now);

  // Prune old backups beyond 15 entries while preserving pre-migration initial baseline
  const logs = database
    .prepare(
      `SELECT id, file_path FROM backups_log
       WHERE user_id = ? AND kind != 'pre-migration'
       ORDER BY created_at DESC`,
    )
    .all(userId) as Array<{ id: string; file_path: string | null }>;

  if (logs.length > 15) {
    for (const stale of logs.slice(15)) {
      if (stale.file_path) {
        try {
          const p = resolveSafeBackupFilePath(stale.file_path, backupsDir);
          if (fs.existsSync(p)) fs.unlinkSync(p);
        } catch {
          // ignore
        }
      }
      database.prepare('DELETE FROM backups_log WHERE id = ? AND user_id = ?').run(stale.id, userId);
    }
  }

  return {
    id,
    kind: safeKind,
    fileName,
    verified: true,
    sizeBytes: stat.size,
    createdAt: now,
  };
}

export function listBackups(
  database: DatabaseSync,
  userId: string,
  backupsDir: string = BACKUPS_DIR,
): BackupEntry[] {
  const rows = database
    .prepare(
      `SELECT id, kind, file_path, verified, size_bytes, created_at
       FROM backups_log
       WHERE user_id = ?
       ORDER BY created_at DESC
       LIMIT 30`,
    )
    .all(userId) as Array<{
    id: string;
    kind: string;
    file_path: string | null;
    verified: number;
    size_bytes: number;
    created_at: number;
  }>;

  return rows.map((r) => {
    let exists = false;
    if (r.file_path) {
      try {
        exists = fs.existsSync(resolveSafeBackupFilePath(r.file_path, backupsDir));
      } catch {
        exists = false;
      }
    }
    return {
      id: r.id,
      kind: r.kind,
      fileName: r.file_path || 'backup.sqlite',
      verified: r.verified === 1 && exists,
      sizeBytes: r.size_bytes,
      createdAt: r.created_at,
    };
  });
}

export interface FullWorkspaceBackupBundle {
  exportedAt: string;
  app: 'ELLY.ia';
  schemaVersion: number;
  account?: { email?: string; name?: string; profile?: Record<string, unknown> };
  stories: Story[];
  characters: Character[];
  globalMemories: Array<{ id: string; content: string; createdAt: number }>;
  generalFiles: GeneralFileItem[];
  narrativeMemories?: NarrativeMemoryItem[];
  scenePanels?: Array<{ storyId: string; state: ScenePanelState; updatedAt: number }>;
  characterEvolutions?: CharacterEvolutionEntry[];
}

export function exportUserWorkspaceJson(
  database: DatabaseSync,
  userId: string,
  accountMeta?: { email: string; name: string; profile: Record<string, unknown> },
): FullWorkspaceBackupBundle {
  const stories = database
    .prepare('SELECT data_json FROM stories WHERE user_id = ? AND deleted_at IS NULL ORDER BY updated_at DESC')
    .all(userId)
    .map((r) => JSON.parse((r as { data_json: string }).data_json) as Story);

  const characters = database
    .prepare('SELECT data_json FROM characters WHERE user_id = ? AND deleted_at IS NULL ORDER BY updated_at DESC')
    .all(userId)
    .map((r) => JSON.parse((r as { data_json: string }).data_json) as Character);

  const globalMemories = database
    .prepare(
      'SELECT id, content, created_at as createdAt FROM global_memories WHERE user_id = ? AND deleted_at IS NULL ORDER BY created_at DESC',
    )
    .all(userId) as Array<{ id: string; content: string; createdAt: number }>;

  const generalFiles = database
    .prepare('SELECT data_json FROM general_files WHERE user_id = ? AND deleted_at IS NULL ORDER BY updated_at DESC')
    .all(userId)
    .map((r) => JSON.parse((r as { data_json: string }).data_json) as GeneralFileItem);

  const narrativeMemories = database
    .prepare(
      `SELECT id, story_id, branch_id, dimension, memory_category, character_name, target_character_name,
              witnesses_json, excluded_characters_json, knowledge_polarity, knowledge_state,
              unresolved, emotional_impact,
              importance, status, pinned, in_story_date, source_message_id, content,
              tags_json, contradictions_json, version, created_at, updated_at
       FROM narrative_memories
       WHERE user_id = ? AND deleted_at IS NULL`,
    )
    .all(userId)
    .map((r) => {
      const row = r as Record<string, unknown>;
      const polarityRaw = row.knowledge_polarity ? String(row.knowledge_polarity) : undefined;
      return {
        id: String(row.id),
        storyId: String(row.story_id),
        branchId: row.branch_id ? String(row.branch_id) : undefined,
        dimension: String(row.dimension) as NarrativeMemoryItem['dimension'],
        memoryCategory: row.memory_category
          ? (String(row.memory_category) as NarrativeMemoryItem['memoryCategory'])
          : undefined,
        characterName: row.character_name ? String(row.character_name) : undefined,
        targetCharacterName: row.target_character_name ? String(row.target_character_name) : undefined,
        witnesses: row.witnesses_json ? (JSON.parse(String(row.witnesses_json)) as string[]) : undefined,
        excludedCharacters: row.excluded_characters_json
          ? (JSON.parse(String(row.excluded_characters_json)) as string[])
          : undefined,
        knowledgePolarity:
          polarityRaw === 'sabe' || polarityRaw === 'nao_sabe' || polarityRaw === 'segredo'
            ? (polarityRaw as NarrativeMemoryItem['knowledgePolarity'])
            : undefined,
        knowledgeState: row.knowledge_state
          ? (String(row.knowledge_state) as NarrativeMemoryItem['knowledgeState'])
          : undefined,
        unresolved:
          row.unresolved !== null && row.unresolved !== undefined
            ? Number(row.unresolved) === 1
            : undefined,
        emotionalImpact:
          row.emotional_impact !== null && row.emotional_impact !== undefined
            ? Number(row.emotional_impact)
            : undefined,
        importance: (row.importance as NarrativeMemoryItem['importance']) || 'media',
        status: (row.status as NarrativeMemoryItem['status']) || 'confirmada',
        pinned: Number(row.pinned || 0) === 1,
        inStoryDate: row.in_story_date ? String(row.in_story_date) : undefined,
        sourceMessageId: row.source_message_id ? String(row.source_message_id) : undefined,
        content: String(row.content || ''),
        tags: row.tags_json ? (JSON.parse(String(row.tags_json)) as string[]) : [],
        contradictions: row.contradictions_json ? (JSON.parse(String(row.contradictions_json)) as string[]) : [],
        version: Number(row.version || 1),
        createdAt: Number(row.created_at || Date.now()),
        updatedAt: Number(row.updated_at || Date.now()),
      };
    });

  const scenePanels = database
    .prepare('SELECT story_id, data_json, updated_at FROM scene_panels WHERE user_id = ?')
    .all(userId)
    .map((r) => {
      const row = r as { story_id: string; data_json: string; updated_at: number };
      return {
        storyId: row.story_id,
        state: JSON.parse(row.data_json) as ScenePanelState,
        updatedAt: row.updated_at,
      };
    });

  const historyByEvoId = new Map<string, CharacterEvolutionHistoryEntry[]>();
  const historyRows = database
    .prepare(
      `SELECT id, evolution_id, previous_value, new_value, previous_state, new_state,
              trigger_reason, trigger_event, scene_reference, in_story_date, message_id,
              source, status, created_at
       FROM character_evolution_history
       WHERE user_id = ?
       ORDER BY created_at ASC, rowid ASC`,
    )
    .all(userId) as Array<Record<string, unknown>>;

  for (const h of historyRows) {
    const evoId = String(h.evolution_id);
    const rawSource = String(h.source || 'manual');
    const source: CharacterEvolutionChangeSource =
      rawSource === 'ai' || rawSource === 'manual_correction' || rawSource === 'migration'
        ? rawSource
        : 'manual';
    const item: CharacterEvolutionHistoryEntry = {
      id: String(h.id),
      evolutionId: evoId,
      previousValue:
        h.previous_value !== null && h.previous_value !== undefined
          ? Number(h.previous_value)
          : undefined,
      newValue: h.new_value !== null && h.new_value !== undefined ? Number(h.new_value) : undefined,
      previousState: h.previous_state ? String(h.previous_state) : undefined,
      newState: String(h.new_state || ''),
      triggerReason: h.trigger_reason ? String(h.trigger_reason) : undefined,
      triggerEvent: h.trigger_event ? String(h.trigger_event) : undefined,
      sceneReference: h.scene_reference ? String(h.scene_reference) : undefined,
      inStoryDate: h.in_story_date ? String(h.in_story_date) : undefined,
      messageId: h.message_id ? String(h.message_id) : undefined,
      source,
      status: (h.status as CharacterEvolutionEntry['status']) || 'confirmada',
      createdAt: Number(h.created_at || Date.now()),
    };
    const list = historyByEvoId.get(evoId);
    if (list) list.push(item);
    else historyByEvoId.set(evoId, [item]);
  }

  const characterEvolutions = database
    .prepare(
      `SELECT id, story_id, branch_id, character_id, character_name, target_character_name, message_id,
              dimension, aspect_label, previous_state, new_state, trigger_reason, trigger_event,
              scene_reference, trust_score, status, in_story_date, created_at, updated_at
       FROM character_evolutions
       WHERE user_id = ? AND deleted_at IS NULL
       ORDER BY COALESCE(updated_at, created_at) DESC`,
    )
    .all(userId)
    .map((r) => {
      const row = r as Record<string, unknown>;
      const id = String(row.id);
      return {
        id,
        storyId: String(row.story_id),
        branchId: row.branch_id ? String(row.branch_id) : undefined,
        characterId: row.character_id ? String(row.character_id) : undefined,
        characterName: String(row.character_name),
        targetCharacterName: row.target_character_name ? String(row.target_character_name) : undefined,
        messageId: row.message_id ? String(row.message_id) : undefined,
        dimension: normalizeEvolutionDimension(String(row.dimension || 'emocional')),
        aspectLabel: row.aspect_label ? String(row.aspect_label) : undefined,
        previousState: row.previous_state ? String(row.previous_state) : undefined,
        newState: String(row.new_state),
        triggerReason: row.trigger_reason ? String(row.trigger_reason) : undefined,
        triggerEvent: row.trigger_event ? String(row.trigger_event) : undefined,
        sceneReference: row.scene_reference ? String(row.scene_reference) : undefined,
        trustScore: row.trust_score !== null && row.trust_score !== undefined ? Number(row.trust_score) : undefined,
        status: (row.status as CharacterEvolutionEntry['status']) || 'confirmada',
        inStoryDate: row.in_story_date ? String(row.in_story_date) : undefined,
        createdAt: Number(row.created_at || Date.now()),
        updatedAt: Number(row.updated_at || row.created_at || Date.now()),
        history: historyByEvoId.get(id) || [],
      };
    });

  return {
    exportedAt: new Date().toISOString(),
    app: 'ELLY.ia',
    schemaVersion: 3,
    account: accountMeta,
    stories,
    characters,
    globalMemories,
    generalFiles,
    narrativeMemories,
    scenePanels,
    characterEvolutions,
  };
}

export function restoreUserWorkspaceJson(
  database: DatabaseSync,
  userId: string,
  bundle: Partial<FullWorkspaceBackupBundle>,
  options: { conflictStrategy?: 'keep_existing' | 'merge_with_snapshot'; backupsDir?: string } = {},
): {
  storiesRestored: number;
  charactersRestored: number;
  memoriesRestored: number;
  evolutionsRestored: number;
  scenePanelsRestored: number;
  profileRestored: boolean;
  filesRestored: number;
  safetyBackup: BackupEntry;
} {
  // Always create a verified pre-restore SQLite snapshot first
  const safetyBackup = createVerifiedSqliteBackup(
    database,
    userId,
    'pre-restore',
    options.backupsDir || BACKUPS_DIR,
  );

  const strategy = options.conflictStrategy || 'keep_existing';
  let storiesRestored = 0;
  let charactersRestored = 0;
  let memoriesRestored = 0;
  let evolutionsRestored = 0;
  let scenePanelsRestored = 0;
  let profileRestored = false;
  let filesRestored = 0;

  const incomingStories = Array.isArray(bundle.stories) ? bundle.stories : [];
  for (const st of incomingStories) {
    if (!st || !st.id || !st.title) continue;
    const existingRow = database
      .prepare('SELECT id, data_json, version, updated_at FROM stories WHERE id = ? AND user_id = ?')
      .get(st.id, userId) as
      | { id: string; data_json: string; version: number | null; updated_at: number | null }
      | undefined;
    let storyToSave = st;
    if (existingRow) {
      const existingStory = JSON.parse(existingRow.data_json) as Story;
      const existingUpdated = Number(existingRow.updated_at || existingStory.updatedAt || 0);
      const incomingUpdated = Number(st.updatedAt || 0);
      // Never blindly overwrite a newer story with an older snapshot; merge messages & memories safely
      const msgMap = new Map<string, Story['messages'][number]>();
      for (const m of st.messages || []) msgMap.set(m.id, m);
      for (const m of existingStory.messages || []) {
        if (!msgMap.has(m.id) || existingUpdated >= incomingUpdated) msgMap.set(m.id, m);
      }
      const mergedMessages = Array.from(msgMap.values()).sort(
        (a, b) => (a.createdAt || 0) - (b.createdAt || 0),
      );
      const memMap = new Map<string, Story['memories'][number]>();
      for (const m of st.memories || []) memMap.set(m.id, m);
      for (const m of existingStory.memories || []) memMap.set(m.id, m);

      storyToSave =
        strategy === 'keep_existing' || existingUpdated > incomingUpdated
          ? {
              ...st,
              ...existingStory,
              messages: mergedMessages,
              memories: Array.from(memMap.values()),
              updatedAt: Math.max(existingUpdated, incomingUpdated, Date.now()),
            }
          : {
              ...existingStory,
              ...st,
              messages: mergedMessages,
              memories: Array.from(memMap.values()),
              updatedAt: Math.max(existingUpdated, incomingUpdated, Date.now()),
            };
    }

    const res = saveStorySafe(database, userId, storyToSave, {
      expectedVersion: existingRow ? Number(existingRow.version || 1) : undefined,
      archiveRemovedMessages: false,
      snapshotLabel: existingRow ? 'Snapshot pré-restauração de backup' : undefined,
    });
    if (res.ok) storiesRestored += 1;
  }

  const incomingChars = Array.isArray(bundle.characters) ? bundle.characters : [];
  for (const ch of incomingChars) {
    if (!ch || !ch.id || !ch.name) continue;
    const existingRow = database
      .prepare('SELECT id, data_json, version, updated_at FROM characters WHERE id = ? AND user_id = ?')
      .get(ch.id, userId) as
      | { id: string; data_json: string; version: number | null; updated_at: number | null }
      | undefined;
    let charToSave = ch;
    if (existingRow) {
      const existingChar = JSON.parse(existingRow.data_json) as Character;
      const existingUpdated = Number(existingRow.updated_at || existingChar.updatedAt || 0);
      const incomingUpdated = Number(ch.updatedAt || 0);
      charToSave =
        strategy === 'keep_existing' || existingUpdated > incomingUpdated
          ? { ...ch, ...existingChar, updatedAt: Math.max(existingUpdated, incomingUpdated) }
          : { ...existingChar, ...ch, updatedAt: Math.max(existingUpdated, incomingUpdated) };
    }

    const res = saveCharacterSafe(database, userId, charToSave, {
      expectedVersion: existingRow ? Number(existingRow.version || 1) : undefined,
      snapshotLabel: existingRow ? 'Snapshot pré-restauração de backup' : undefined,
    });
    if (res.ok) charactersRestored += 1;
  }

  const incomingFiles = Array.isArray(bundle.generalFiles) ? bundle.generalFiles : [];
  for (const gf of incomingFiles) {
    if (!gf || !gf.id || !gf.name) continue;
    const exists = database
      .prepare('SELECT id FROM general_files WHERE id = ? AND user_id = ?')
      .get(gf.id, userId);
    if (exists && strategy === 'keep_existing') continue;
    const res = saveGeneralFileSafe(database, userId, gf);
    if (res.ok) filesRestored += 1;
  }

  withTransaction(database, () => {
    // Restore account profile safely if present in backup bundle
    if (bundle.account?.profile && typeof bundle.account.profile === 'object') {
      const userRow = database
        .prepare('SELECT profile_json FROM users WHERE id = ?')
        .get(userId) as { profile_json: string | null } | undefined;
      if (userRow) {
        const currentProfile = userRow.profile_json
          ? (JSON.parse(userRow.profile_json) as Record<string, unknown>)
          : {};
        const incomingProfile = bundle.account.profile as Record<string, unknown>;
        const mergedProfile: Record<string, unknown> =
          strategy === 'merge_with_snapshot'
            ? { ...currentProfile, ...incomingProfile }
            : { ...incomingProfile, ...currentProfile };
        database
          .prepare('UPDATE users SET profile_json = ? WHERE id = ?')
          .run(JSON.stringify(mergedProfile), userId);
        profileRestored = true;
      }
    }

    const incomingGlobal = Array.isArray(bundle.globalMemories) ? bundle.globalMemories : [];
    for (const gm of incomingGlobal) {
      if (!gm || !gm.content) continue;
      const gmId = gm.id || `gmem-${crypto.randomUUID()}`;
      const exists = database
        .prepare('SELECT id FROM global_memories WHERE id = ? AND user_id = ?')
        .get(gmId, userId);
      if (!exists) {
        database
          .prepare('INSERT INTO global_memories (id, user_id, content, created_at) VALUES (?, ?, ?, ?)')
          .run(gmId, userId, gm.content, gm.createdAt || Date.now());
        memoriesRestored += 1;
      }
    }

    const incomingNarr = Array.isArray(bundle.narrativeMemories) ? bundle.narrativeMemories : [];
    for (const nm of incomingNarr) {
      if (!nm || !nm.id || !nm.storyId || !nm.content) continue;
      const existing = database
        .prepare('SELECT id, updated_at, version FROM narrative_memories WHERE id = ? AND user_id = ?')
        .get(nm.id, userId) as { id: string; updated_at: number | null; version: number | null } | undefined;
      if (!existing) {
        database
          .prepare(
            `INSERT INTO narrative_memories (
              id, story_id, branch_id, user_id, dimension, memory_category, character_name, target_character_name,
              witnesses_json, excluded_characters_json, knowledge_polarity, knowledge_state,
              unresolved, emotional_impact,
              importance, status, pinned, in_story_date, source_message_id, content, tags_json,
              contradictions_json, version, deleted_at, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)`,
          )
          .run(
            nm.id,
            nm.storyId,
            nm.branchId || null,
            userId,
            nm.dimension || 'geral',
            nm.memoryCategory || null,
            nm.characterName || null,
            nm.targetCharacterName || null,
            nm.witnesses && nm.witnesses.length > 0 ? JSON.stringify(nm.witnesses) : null,
            nm.excludedCharacters && nm.excludedCharacters.length > 0
              ? JSON.stringify(nm.excludedCharacters)
              : null,
            nm.knowledgePolarity || null,
            nm.knowledgeState || null,
            nm.unresolved ? 1 : 0,
            nm.emotionalImpact ?? null,
            nm.importance || 'media',
            nm.status || 'confirmada',
            nm.pinned ? 1 : 0,
            nm.inStoryDate || null,
            nm.sourceMessageId || null,
            nm.content,
            JSON.stringify(nm.tags || []),
            JSON.stringify(nm.contradictions || []),
            nm.version || 1,
            nm.createdAt || Date.now(),
            nm.updatedAt || Date.now(),
          );
        memoriesRestored += 1;
      } else if (
        strategy === 'merge_with_snapshot' &&
        Number(nm.updatedAt || 0) >= Number(existing.updated_at || 0)
      ) {
        database
          .prepare(
            `UPDATE narrative_memories
             SET dimension = ?, memory_category = ?, character_name = ?, target_character_name = ?,
                 witnesses_json = ?, excluded_characters_json = ?, knowledge_polarity = ?, knowledge_state = ?,
                 unresolved = ?, emotional_impact = ?,
                 importance = ?, status = ?, pinned = ?, in_story_date = ?, source_message_id = ?,
                 content = ?, tags_json = ?, contradictions_json = ?, version = ?, deleted_at = NULL, updated_at = ?
             WHERE id = ? AND user_id = ?`,
          )
          .run(
            nm.dimension || 'geral',
            nm.memoryCategory || null,
            nm.characterName || null,
            nm.targetCharacterName || null,
            nm.witnesses && nm.witnesses.length > 0 ? JSON.stringify(nm.witnesses) : null,
            nm.excludedCharacters && nm.excludedCharacters.length > 0
              ? JSON.stringify(nm.excludedCharacters)
              : null,
            nm.knowledgePolarity || null,
            nm.knowledgeState || null,
            nm.unresolved ? 1 : 0,
            nm.emotionalImpact ?? null,
            nm.importance || 'media',
            nm.status || 'confirmada',
            nm.pinned ? 1 : 0,
            nm.inStoryDate || null,
            nm.sourceMessageId || null,
            nm.content,
            JSON.stringify(nm.tags || []),
            JSON.stringify(nm.contradictions || []),
            Math.max(Number(existing.version || 1), Number(nm.version || 1)) + 1,
            Math.max(Number(existing.updated_at || 0), Number(nm.updatedAt || Date.now())),
            nm.id,
            userId,
          );
        memoriesRestored += 1;
      }
    }

    const incomingScenes = Array.isArray(bundle.scenePanels) ? bundle.scenePanels : [];
    for (const sp of incomingScenes) {
      if (!sp || !sp.storyId || !sp.state) continue;
      const existing = database
        .prepare('SELECT story_id, updated_at FROM scene_panels WHERE story_id = ? AND user_id = ?')
        .get(sp.storyId, userId) as { story_id: string; updated_at: number | null } | undefined;
      if (!existing) {
        database
          .prepare('INSERT INTO scene_panels (story_id, user_id, data_json, updated_at) VALUES (?, ?, ?, ?)')
          .run(sp.storyId, userId, JSON.stringify(sp.state), sp.updatedAt || Date.now());
        scenePanelsRestored += 1;
      } else if (
        strategy === 'merge_with_snapshot' &&
        Number(sp.updatedAt || 0) >= Number(existing.updated_at || 0)
      ) {
        database
          .prepare('UPDATE scene_panels SET data_json = ?, updated_at = ? WHERE story_id = ? AND user_id = ?')
          .run(JSON.stringify(sp.state), sp.updatedAt || Date.now(), sp.storyId, userId);
        scenePanelsRestored += 1;
      }
    }

    const incomingEvos = Array.isArray(bundle.characterEvolutions) ? bundle.characterEvolutions : [];
    for (const ev of incomingEvos) {
      if (!ev || !ev.id || !ev.storyId || !ev.characterName || !ev.newState) continue;
      const normDim = normalizeEvolutionDimension(ev.dimension || 'emocional');
      const canonicalKey = buildEvolutionCanonicalKey(
        ev.characterName,
        normDim,
        ev.targetCharacterName,
        ev.aspectLabel,
      );
      const existing = database
        .prepare(
          `SELECT id, created_at FROM character_evolutions
           WHERE user_id = ? AND (id = ? OR (story_id = ? AND canonical_key = ? AND deleted_at IS NULL))
           LIMIT 1`,
        )
        .get(userId, ev.id, ev.storyId, canonicalKey) as
        | { id: string; created_at: number | null }
        | undefined;

      const targetEvoId = existing?.id || ev.id;
      const evoUpdatedAt = ev.updatedAt || ev.createdAt || Date.now();

      if (!existing) {
        database
          .prepare(
            `INSERT INTO character_evolutions (
              id, story_id, branch_id, user_id, character_id, character_name, target_character_name,
              message_id, dimension, aspect_label, previous_state, new_state, trigger_reason,
              trigger_event, scene_reference, trust_score, status, in_story_date,
              canonical_key, deleted_at, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)`,
          )
          .run(
            ev.id,
            ev.storyId,
            ev.branchId || null,
            userId,
            ev.characterId || null,
            ev.characterName,
            ev.targetCharacterName || null,
            ev.messageId || null,
            normDim,
            ev.aspectLabel || null,
            ev.previousState || null,
            ev.newState,
            ev.triggerReason || null,
            ev.triggerEvent || null,
            ev.sceneReference || null,
            typeof ev.trustScore === 'number' ? ev.trustScore : null,
            ev.status || 'confirmada',
            ev.inStoryDate || null,
            canonicalKey,
            ev.createdAt || Date.now(),
            evoUpdatedAt,
          );
        evolutionsRestored += 1;
      } else if (strategy === 'merge_with_snapshot') {
        database
          .prepare(
            `UPDATE character_evolutions
             SET target_character_name = ?, dimension = ?, aspect_label = ?, previous_state = ?,
                 new_state = ?, trigger_reason = ?, trigger_event = ?, scene_reference = ?,
                 trust_score = ?, status = ?, in_story_date = ?, canonical_key = ?, updated_at = ?
             WHERE id = ? AND user_id = ?`,
          )
          .run(
            ev.targetCharacterName || null,
            normDim,
            ev.aspectLabel || null,
            ev.previousState || null,
            ev.newState,
            ev.triggerReason || null,
            ev.triggerEvent || null,
            ev.sceneReference || null,
            typeof ev.trustScore === 'number' ? ev.trustScore : null,
            ev.status || 'confirmada',
            ev.inStoryDate || null,
            canonicalKey,
            evoUpdatedAt,
            targetEvoId,
            userId,
          );
        evolutionsRestored += 1;
      }

      // Restore chronological history entries non-destructively (INSERT OR IGNORE)
      const histEntries =
        Array.isArray(ev.history) && ev.history.length > 0
          ? ev.history
          : !existing
            ? [
                {
                  id: `ceh-rst-${crypto.randomUUID()}`,
                  evolutionId: targetEvoId,
                  previousValue: undefined,
                  newValue: typeof ev.trustScore === 'number' ? ev.trustScore : undefined,
                  previousState: ev.previousState,
                  newState: ev.newState,
                  triggerReason: ev.triggerReason,
                  triggerEvent: ev.triggerEvent,
                  sceneReference: ev.sceneReference,
                  inStoryDate: ev.inStoryDate,
                  messageId: ev.messageId,
                  source: 'migration' as const,
                  status: ev.status || 'confirmada',
                  createdAt: ev.createdAt || Date.now(),
                },
              ]
            : [];

      for (const h of histEntries) {
        if (!h || !h.newState) continue;
        database
          .prepare(
            `INSERT OR IGNORE INTO character_evolution_history (
              id, evolution_id, story_id, user_id, previous_value, new_value,
              previous_state, new_state, trigger_reason, trigger_event, scene_reference,
              in_story_date, message_id, source, status, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          )
          .run(
            h.id || `ceh-rst-${crypto.randomUUID()}`,
            targetEvoId,
            ev.storyId,
            userId,
            typeof h.previousValue === 'number' ? h.previousValue : null,
            typeof h.newValue === 'number' ? h.newValue : null,
            h.previousState || null,
            h.newState,
            h.triggerReason || null,
            h.triggerEvent || null,
            h.sceneReference || null,
            h.inStoryDate || null,
            h.messageId || null,
            h.source || 'migration',
            h.status || 'confirmada',
            h.createdAt || ev.createdAt || Date.now(),
          );
      }
    }
  });

  return {
    storiesRestored,
    charactersRestored,
    memoriesRestored,
    evolutionsRestored,
    scenePanelsRestored,
    profileRestored,
    filesRestored,
    safetyBackup,
  };
}
