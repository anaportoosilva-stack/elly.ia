import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import {
  CharacterEvolutionChangeSource,
  CharacterEvolutionDimension,
  CharacterEvolutionEntry,
  CharacterEvolutionHistoryEntry,
  EpistemicKnowledgeState,
  ErrorRecoveryEntry,
  KnowledgePolarity,
  NarrativeFactStatus,
  NarrativeMemoryCategory,
  NarrativeMemoryDimension,
  NarrativeMemoryImportance,
  NarrativeMemoryItem,
  NarrativeMemoryVersion,
  ScenePanelState,
  Story,
} from '../src/types/elly';
import {
  buildEvolutionCanonicalKey,
  clampEvolutionScore,
  formatEvolutionValueTrail,
  getEvolutionAspectLabel,
  normalizeEvolutionDimension,
} from '../src/utils/evolutionTimeline';
import {
  createDefaultScenePanel,
  detectMemoryContradictions,
  inferEpistemicState,
  inferMemoryCategory,
  inferUnresolvedStatus,
  normalizeTextForMatch,
  textSimilarityJaccard,
} from '../src/utils/narrativeEngine';
import { getActiveMessageContent } from '../src/utils/promptBuilder';
import { extractJsonObjectFromAiText } from '../src/utils/simplifiedStory';
import {
  executeAiWithFailover,
  formatAiError,
  isTransientUpstreamError,
  ProviderCredentialCandidate,
} from './aiProviders';

function safeParseStringArray(raw: unknown): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(String(raw));
    return Array.isArray(parsed)
      ? parsed.map((v) => String(v).trim()).filter(Boolean)
      : [];
  } catch {
    return [];
  }
}

function normalizeStringList(list?: string[]): string[] | undefined {
  if (!Array.isArray(list)) return undefined;
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of list) {
    const clean = String(item || '').trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(clean);
    }
  }
  return out;
}

function canonicalMemoryIdentity(
  input: Partial<NarrativeMemoryItem> & { storyId: string; content: string },
): string {
  const subject = input.characterId || input.characterName || '';
  const target = input.targetCharacterId || input.targetCharacterName || '';
  const semantic = normalizeTextForMatch(input.content)
    .split(' ')
    .filter(Boolean)
    .sort()
    .join(' ');
  return [input.storyId, input.dimension || 'geral', subject, target, input.memoryCategory || '', semantic]
    .join('|')
    .toLowerCase();
}

const VALID_MEMORY_CATEGORIES = new Set<NarrativeMemoryCategory>([
  'permanente',
  'acontecimento_importante',
  'emocional',
  'segredo_conhecimento',
  'promessa',
  'conflito_trauma',
  'mudanca_relacao',
  'recente',
  'temporaria_cena',
]);

const VALID_EPISTEMIC_STATES = new Set<EpistemicKnowledgeState>([
  'presenciou',
  'ouviu',
  'descobriu',
  'suspeita',
  'acredita_incorretamente',
  'desconhece',
]);

function normalizeMemoryCategory(raw: unknown): NarrativeMemoryCategory | undefined {
  if (typeof raw !== 'string') return undefined;
  const cleaned = raw.trim().toLowerCase() as NarrativeMemoryCategory;
  return VALID_MEMORY_CATEGORIES.has(cleaned) ? cleaned : undefined;
}

function normalizeEpistemicState(raw: unknown): EpistemicKnowledgeState | undefined {
  if (typeof raw !== 'string') return undefined;
  const cleaned = raw.trim().toLowerCase() as EpistemicKnowledgeState;
  return VALID_EPISTEMIC_STATES.has(cleaned) ? cleaned : undefined;
}

function normalizeEmotionalImpact(raw: unknown): number | undefined {
  if (typeof raw !== 'number' && typeof raw !== 'string') return undefined;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed)) return undefined;
  return Math.max(1, Math.min(5, Math.round(parsed)));
}

function withMemorySavepoint<T>(database: DatabaseSync, work: () => T): T {
  const savepoint = `memory_${crypto.randomUUID().replace(/-/g, '')}`;
  database.exec(`SAVEPOINT ${savepoint}`);
  try {
    const result = work();
    database.exec(`RELEASE SAVEPOINT ${savepoint}`);
    return result;
  } catch (error) {
    try {
      database.exec(`ROLLBACK TO SAVEPOINT ${savepoint}`);
      database.exec(`RELEASE SAVEPOINT ${savepoint}`);
    } catch {
      // Preserve the original error; the connection may already have rolled back.
    }
    throw error;
  }
}

function mapMemoryRow(row: Record<string, unknown>): NarrativeMemoryItem {
  const polarityRaw = row.knowledge_polarity ? String(row.knowledge_polarity) : undefined;
  const knowledgePolarity: KnowledgePolarity | undefined =
    polarityRaw === 'sabe' || polarityRaw === 'nao_sabe' || polarityRaw === 'segredo'
      ? polarityRaw
      : undefined;
  const witnesses = safeParseStringArray(row.witnesses_json);
  const excludedCharacters = safeParseStringArray(row.excluded_characters_json);
  const memoryCategory = normalizeMemoryCategory(row.memory_category);
  const knowledgeState = normalizeEpistemicState(row.knowledge_state);
  const emotionalImpact =
    row.emotional_impact !== null && row.emotional_impact !== undefined
      ? normalizeEmotionalImpact(row.emotional_impact)
      : undefined;
  const unresolved =
    row.unresolved !== null && row.unresolved !== undefined ? Number(row.unresolved) === 1 : undefined;

  return {
    id: String(row.id),
    storyId: String(row.story_id),
    branchId: row.branch_id ? String(row.branch_id) : undefined,
    dimension: (String(row.dimension || 'geral') as NarrativeMemoryDimension),
    memoryCategory,
    characterName: row.character_name ? String(row.character_name) : undefined,
    characterId: row.character_id ? String(row.character_id) : undefined,
    targetCharacterName: row.target_character_name ? String(row.target_character_name) : undefined,
    targetCharacterId: row.target_character_id ? String(row.target_character_id) : undefined,
    witnesses: witnesses.length > 0 ? witnesses : undefined,
    witnessCharacterIds: safeParseStringArray(row.witness_character_ids_json),
    excludedCharacters: excludedCharacters.length > 0 ? excludedCharacters : undefined,
    excludedCharacterIds: safeParseStringArray(row.excluded_character_ids_json),
    knowledgePolarity,
    knowledgeState,
    unresolved,
    emotionalImpact,
    importance: (String(row.importance || 'media') as NarrativeMemoryImportance),
    status: (String(row.status || 'confirmada') as NarrativeFactStatus),
    pinned: Number(row.pinned || 0) === 1,
    inStoryDate: row.in_story_date ? String(row.in_story_date) : undefined,
    sourceMessageId: row.source_message_id ? String(row.source_message_id) : undefined,
    content: String(row.content || ''),
    tags: safeParseStringArray(row.tags_json),
    contradictions: safeParseStringArray(row.contradictions_json),
    version: Number(row.version || 1),
    createdAt: Number(row.created_at || Date.now()),
    updatedAt: Number(row.updated_at || Date.now()),
  };
}

export function listNarrativeMemories(
  database: DatabaseSync,
  userId: string,
  storyId: string,
): NarrativeMemoryItem[] {
  const rows = database
    .prepare(
      `SELECT id, story_id, branch_id, dimension, memory_category, character_name, character_id,
              target_character_name, target_character_id, witnesses_json, witness_character_ids_json,
              excluded_characters_json, excluded_character_ids_json, knowledge_polarity, knowledge_state,
              unresolved, emotional_impact, importance, status, pinned, in_story_date, source_message_id, content,
              tags_json, contradictions_json, version, created_at, updated_at
       FROM narrative_memories
       WHERE user_id = ? AND story_id = ? AND deleted_at IS NULL
       ORDER BY pinned DESC, updated_at DESC`,
    )
    .all(userId, storyId) as Array<Record<string, unknown>>;

  return rows.map(mapMemoryRow);
}

function upsertNarrativeMemoryInternal(
  database: DatabaseSync,
  userId: string,
  input: Partial<NarrativeMemoryItem> & { storyId: string; content: string },
): { item: NarrativeMemoryItem; deduplicated: boolean } {
  const now = Date.now();
  const cleanContent = input.content.trim();
  const existingAll = listNarrativeMemories(database, userId, input.storyId);

  // If updating an explicit id
  const existingById = input.id
    ? existingAll.find((m) => m.id === input.id)
    : undefined;

  const dimension: NarrativeMemoryDimension =
    input.dimension || existingById?.dimension || 'geral';

  if (existingById) {
    const nextVersion = (existingById.version || 1) + 1;
    // Save prior snapshot before updating
    database
      .prepare(
        `INSERT INTO narrative_memory_versions (id, memory_id, user_id, version, content, dimension, status, memory_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        `nmver-${crypto.randomUUID()}`,
        existingById.id,
        userId,
        existingById.version || 1,
        existingById.content,
        existingById.dimension,
        existingById.status,
        JSON.stringify(existingById),
        now,
      );

    const others = existingAll.filter((m) => m.id !== existingById.id);
    const resolvedCharName =
      input.characterName !== undefined ? input.characterName : existingById.characterName;
    const resolvedTargetCharName =
      input.targetCharacterName !== undefined
        ? input.targetCharacterName
        : existingById.targetCharacterName;
    const contradictions =
      input.contradictions !== undefined
        ? input.contradictions
        : detectMemoryContradictions(others, cleanContent, resolvedCharName);

    const resolvedWitnesses =
      input.witnesses !== undefined ? normalizeStringList(input.witnesses) : existingById.witnesses;
    const resolvedExcluded =
      input.excludedCharacters !== undefined
        ? normalizeStringList(input.excludedCharacters)
        : existingById.excludedCharacters;
    const resolvedPolarity =
      input.knowledgePolarity !== undefined
        ? input.knowledgePolarity
        : existingById.knowledgePolarity;

    const draftUpdated: NarrativeMemoryItem = {
      ...existingById,
      ...input,
      content: cleanContent,
      dimension,
      characterName: resolvedCharName,
      characterId: input.characterId !== undefined ? input.characterId : existingById.characterId,
      targetCharacterName: resolvedTargetCharName,
      targetCharacterId:
        input.targetCharacterId !== undefined ? input.targetCharacterId : existingById.targetCharacterId,
      witnesses: resolvedWitnesses,
      witnessCharacterIds:
        input.witnessCharacterIds !== undefined
          ? normalizeStringList(input.witnessCharacterIds)
          : existingById.witnessCharacterIds,
      excludedCharacters: resolvedExcluded,
      excludedCharacterIds:
        input.excludedCharacterIds !== undefined
          ? normalizeStringList(input.excludedCharacterIds)
          : existingById.excludedCharacterIds,
      knowledgePolarity: resolvedPolarity,
      memoryCategory:
        input.memoryCategory !== undefined
          ? normalizeMemoryCategory(input.memoryCategory)
          : existingById.memoryCategory,
      knowledgeState:
        input.knowledgeState !== undefined
          ? normalizeEpistemicState(input.knowledgeState)
          : existingById.knowledgeState,
      unresolved:
        input.unresolved !== undefined ? Boolean(input.unresolved) : existingById.unresolved,
      emotionalImpact:
        input.emotionalImpact !== undefined
          ? normalizeEmotionalImpact(input.emotionalImpact)
          : existingById.emotionalImpact,
      inStoryDate:
        input.inStoryDate !== undefined ? input.inStoryDate : existingById.inStoryDate,
      sourceMessageId:
        input.sourceMessageId !== undefined
          ? input.sourceMessageId
          : existingById.sourceMessageId,
      tags: input.tags !== undefined ? input.tags : existingById.tags,
      importance: input.importance || existingById.importance,
      status: input.status || existingById.status,
      pinned: input.pinned ?? existingById.pinned,
      contradictions,
      version: nextVersion,
      updatedAt: now,
    };

    const updated: NarrativeMemoryItem = {
      ...draftUpdated,
      memoryCategory: draftUpdated.memoryCategory || inferMemoryCategory(draftUpdated),
      knowledgeState: draftUpdated.knowledgeState || inferEpistemicState(draftUpdated),
      unresolved:
        typeof draftUpdated.unresolved === 'boolean'
          ? draftUpdated.unresolved
          : inferUnresolvedStatus(draftUpdated),
    };

    database
      .prepare(
        `UPDATE narrative_memories
         SET dimension = ?, memory_category = ?, character_name = ?, character_id = ?,
             target_character_name = ?, target_character_id = ?, witnesses_json = ?, witness_character_ids_json = ?,
             excluded_characters_json = ?, excluded_character_ids_json = ?, knowledge_polarity = ?, knowledge_state = ?,
             unresolved = ?, emotional_impact = ?,
             importance = ?, status = ?, pinned = ?, in_story_date = ?, source_message_id = ?,
             content = ?, tags_json = ?, contradictions_json = ?, version = ?, updated_at = ?
         WHERE id = ? AND user_id = ?`,
      )
      .run(
        updated.dimension,
        updated.memoryCategory || null,
        updated.characterName || null,
        updated.characterId || null,
        updated.targetCharacterName || null,
        updated.targetCharacterId || null,
        updated.witnesses && updated.witnesses.length > 0 ? JSON.stringify(updated.witnesses) : null,
        updated.witnessCharacterIds && updated.witnessCharacterIds.length > 0
          ? JSON.stringify(updated.witnessCharacterIds)
          : null,
        updated.excludedCharacters && updated.excludedCharacters.length > 0
          ? JSON.stringify(updated.excludedCharacters)
          : null,
        updated.excludedCharacterIds && updated.excludedCharacterIds.length > 0
          ? JSON.stringify(updated.excludedCharacterIds)
          : null,
        updated.knowledgePolarity || null,
        updated.knowledgeState || null,
        updated.unresolved ? 1 : 0,
        updated.emotionalImpact ?? null,
        updated.importance,
        updated.status,
        updated.pinned ? 1 : 0,
        updated.inStoryDate || null,
        updated.sourceMessageId || null,
        updated.content,
        JSON.stringify(updated.tags || []),
        JSON.stringify(updated.contradictions || []),
        nextVersion,
        now,
        updated.id,
        userId,
      );

    return { item: updated, deduplicated: false };
  }

  const contradictions = detectMemoryContradictions(existingAll, cleanContent, input.characterName);

  // Identidade canônica cobre reordenação de palavras e IDs relacionais; similaridade
  // continua como fallback para pequenas variações de redação. Contradições permanecem.
  const duplicate = existingAll.find(
    (m) =>
      m.dimension === dimension &&
      !contradictions.includes(m.id) &&
      (canonicalMemoryIdentity({ ...input, content: m.content }) ===
        canonicalMemoryIdentity({ ...input, dimension, content: cleanContent }) ||
        ((m.characterId || m.characterName || '').toLowerCase() ===
          (input.characterId || input.characterName || '').toLowerCase() &&
          textSimilarityJaccard(m.content, cleanContent) >= 0.85)),
  );
  if (duplicate) {
    return { item: duplicate, deduplicated: true };
  }

  const normalizedWitnesses = normalizeStringList(input.witnesses);
  const normalizedExcluded = normalizeStringList(input.excludedCharacters);

  const draftCreated: NarrativeMemoryItem = {
    id: input.id || `nmem-${crypto.randomUUID()}`,
    storyId: input.storyId,
    branchId: input.branchId,
    dimension,
    memoryCategory: normalizeMemoryCategory(input.memoryCategory),
    characterName: input.characterName?.trim() || undefined,
    characterId: input.characterId,
    targetCharacterName: input.targetCharacterName?.trim() || undefined,
    targetCharacterId: input.targetCharacterId,
    witnesses: normalizedWitnesses && normalizedWitnesses.length > 0 ? normalizedWitnesses : undefined,
    witnessCharacterIds: normalizeStringList(input.witnessCharacterIds),
    excludedCharacters:
      normalizedExcluded && normalizedExcluded.length > 0 ? normalizedExcluded : undefined,
    excludedCharacterIds: normalizeStringList(input.excludedCharacterIds),
    knowledgePolarity: input.knowledgePolarity,
    knowledgeState: normalizeEpistemicState(input.knowledgeState),
    unresolved: typeof input.unresolved === 'boolean' ? input.unresolved : undefined,
    emotionalImpact: normalizeEmotionalImpact(input.emotionalImpact),
    importance: input.importance || 'media',
    status: input.status || 'confirmada',
    pinned: Boolean(input.pinned),
    inStoryDate: input.inStoryDate?.trim() || undefined,
    sourceMessageId: input.sourceMessageId,
    content: cleanContent,
    tags: input.tags || [],
    contradictions,
    version: 1,
    createdAt: now,
    updatedAt: now,
  };

  const created: NarrativeMemoryItem = {
    ...draftCreated,
    memoryCategory: draftCreated.memoryCategory || inferMemoryCategory(draftCreated),
    knowledgeState: draftCreated.knowledgeState || inferEpistemicState(draftCreated),
    unresolved:
      typeof draftCreated.unresolved === 'boolean'
        ? draftCreated.unresolved
        : inferUnresolvedStatus(draftCreated),
  };

  database
    .prepare(
      `INSERT INTO narrative_memories (
        id, story_id, branch_id, user_id, dimension, memory_category, character_name, character_id,
        target_character_name, target_character_id, witnesses_json, witness_character_ids_json,
        excluded_characters_json, excluded_character_ids_json, knowledge_polarity, knowledge_state,
        unresolved, emotional_impact,
        importance, status, pinned, in_story_date, source_message_id, content, tags_json,
        contradictions_json, version, deleted_at, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?,
                 ?, ?, ?, ?, ?, ?, ?, ?, ?, ?,
                 ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      created.id,
      created.storyId,
      created.branchId || null,
      userId,
      created.dimension,
      created.memoryCategory || null,
      created.characterName || null,
      created.characterId || null,
      created.targetCharacterName || null,
      created.targetCharacterId || null,
      created.witnesses ? JSON.stringify(created.witnesses) : null,
      created.witnessCharacterIds ? JSON.stringify(created.witnessCharacterIds) : null,
      created.excludedCharacters ? JSON.stringify(created.excludedCharacters) : null,
      created.excludedCharacterIds ? JSON.stringify(created.excludedCharacterIds) : null,
      created.knowledgePolarity || null,
      created.knowledgeState || null,
      created.unresolved ? 1 : 0,
      created.emotionalImpact ?? null,
      created.importance,
      created.status,
      created.pinned ? 1 : 0,
      created.inStoryDate || null,
      created.sourceMessageId || null,
      created.content,
      JSON.stringify(created.tags || []),
      JSON.stringify(created.contradictions || []),
      created.version || 1,
      null,
      created.createdAt,
      created.updatedAt,
    );

  return { item: created, deduplicated: false };
}

export function upsertNarrativeMemory(
  database: DatabaseSync,
  userId: string,
  input: Partial<NarrativeMemoryItem> & { storyId: string; content: string },
): { item: NarrativeMemoryItem; deduplicated: boolean } {
  return withMemorySavepoint(database, () => upsertNarrativeMemoryInternal(database, userId, input));
}

export function listNarrativeMemoryVersions(
  database: DatabaseSync,
  userId: string,
  memoryId: string,
): NarrativeMemoryVersion[] {
  const rows = database
    .prepare(
      `SELECT id, memory_id, version, content, dimension, status, created_at
       FROM narrative_memory_versions
       WHERE user_id = ? AND memory_id = ?
       ORDER BY created_at DESC
       LIMIT 25`,
    )
    .all(userId, memoryId) as Array<{
    id: string;
    memory_id: string;
    version: number;
    content: string;
    dimension: NarrativeMemoryDimension;
    status: NarrativeFactStatus;
    created_at: number;
  }>;

  return rows.map((r) => ({
    id: r.id,
    memoryId: r.memory_id,
    version: r.version,
    content: r.content,
    dimension: r.dimension,
    status: r.status,
    createdAt: r.created_at,
  }));
}

function restoreNarrativeMemoryVersionInternal(
  database: DatabaseSync,
  userId: string,
  memoryId: string,
  versionId: string,
): NarrativeMemoryItem | null {
  const ver = database
    .prepare(
      'SELECT content, dimension, status, memory_json FROM narrative_memory_versions WHERE id = ? AND memory_id = ? AND user_id = ?',
    )
    .get(versionId, memoryId, userId) as
    | { content: string; dimension: NarrativeMemoryDimension; status: NarrativeFactStatus; memory_json?: string | null }
    | undefined;
  if (!ver) return null;

  const existingRow = database
    .prepare('SELECT story_id, deleted_at FROM narrative_memories WHERE id = ? AND user_id = ?')
    .get(memoryId, userId) as { story_id: string; deleted_at?: number | null } | undefined;
  if (!existingRow) return null;

  // A soft-deleted row remains the canonical record. Reactivate it before upsert so
  // restoration never attempts to insert a duplicate primary key.
  if (existingRow.deleted_at !== null && existingRow.deleted_at !== undefined) {
    database
      .prepare('UPDATE narrative_memories SET deleted_at = NULL, updated_at = ? WHERE id = ? AND user_id = ?')
      .run(Date.now(), memoryId, userId);
  }

  let snapshot: Partial<NarrativeMemoryItem> = {};
  if (ver.memory_json) {
    try {
      const parsed = JSON.parse(ver.memory_json) as Partial<NarrativeMemoryItem>;
      if (parsed && typeof parsed === 'object') snapshot = parsed;
    } catch {
      snapshot = {};
    }
  }

  return upsertNarrativeMemory(database, userId, {
    ...snapshot,
    id: memoryId,
    storyId: existingRow.story_id,
    content: snapshot.content || ver.content,
    dimension: snapshot.dimension || ver.dimension,
    status: snapshot.status || ver.status,
  }).item;
}

export function restoreNarrativeMemoryVersion(
  database: DatabaseSync,
  userId: string,
  memoryId: string,
  versionId: string,
): NarrativeMemoryItem | null {
  return withMemorySavepoint(database, () =>
    restoreNarrativeMemoryVersionInternal(database, userId, memoryId, versionId),
  );
}

function softDeleteNarrativeMemoryInternal(
  database: DatabaseSync,
  userId: string,
  memoryId: string,
): boolean {
  const now = Date.now();
  const existing = database
    .prepare('SELECT * FROM narrative_memories WHERE id = ? AND user_id = ? AND deleted_at IS NULL')
    .get(memoryId, userId) as Record<string, unknown> | undefined;
  if (!existing) return false;

  const existingMemory = mapMemoryRow(existing);
  database
    .prepare(
      `INSERT INTO narrative_memory_versions (id, memory_id, user_id, version, content, dimension, status, memory_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      `nmver-${crypto.randomUUID()}`,
      existingMemory.id,
      userId,
      existingMemory.version || 1,
      existingMemory.content,
      existingMemory.dimension,
      existingMemory.status,
      JSON.stringify(existingMemory),
      now,
    );

  const info = database
    .prepare('UPDATE narrative_memories SET deleted_at = ?, updated_at = ? WHERE id = ? AND user_id = ? AND deleted_at IS NULL')
    .run(now, now, memoryId, userId);
  return Number(info.changes || 0) > 0;
}

export function softDeleteNarrativeMemory(
  database: DatabaseSync,
  userId: string,
  memoryId: string,
): boolean {
  return withMemorySavepoint(database, () =>
    softDeleteNarrativeMemoryInternal(database, userId, memoryId),
  );
}

export function getScenePanel(
  database: DatabaseSync,
  userId: string,
  story: Story,
): ScenePanelState {
  const row = database
    .prepare('SELECT data_json, updated_at FROM scene_panels WHERE story_id = ? AND user_id = ?')
    .get(story.id, userId) as { data_json: string; updated_at: number } | undefined;

  let tableScene: ScenePanelState | null = null;
  if (row?.data_json) {
    try {
      tableScene = JSON.parse(row.data_json) as ScenePanelState;
    } catch {
      tableScene = null;
    }
  }

  const embeddedScene = story.scenePanel || null;
  if (tableScene && embeddedScene) {
    return (embeddedScene.updatedAt || 0) > (tableScene.updatedAt || 0) ? embeddedScene : tableScene;
  }
  if (tableScene) return tableScene;
  if (embeddedScene) return embeddedScene;
  return createDefaultScenePanel(story);
}

export function saveScenePanel(
  database: DatabaseSync,
  userId: string,
  storyId: string,
  state: ScenePanelState,
): ScenePanelState {
  const now = Math.max(Date.now(), Number(state.updatedAt || 0));
  const next: ScenePanelState = {
    ...state,
    presentCharacters: Array.isArray(state.presentCharacters) ? state.presentCharacters : [],
    absentCharacters: Array.isArray(state.absentCharacters) ? state.absentCharacters : [],
    characterStatuses: Array.isArray(state.characterStatuses) ? state.characterStatuses : [],
    activeRelationships: Array.isArray(state.activeRelationships) ? state.activeRelationships : [],
    pendingEvents: Array.isArray(state.pendingEvents) ? state.pendingEvents : [],
    previousScenes: Array.isArray(state.previousScenes) ? state.previousScenes : [],
    confirmedFields: state.confirmedFields || {},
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
    .run(storyId, userId, JSON.stringify(next), now);
  return next;
}

/**
 * Atomically saves ScenePanelState to `scene_panels` AND updates `stories.data_json`
 * (bumping story version cleanly) so reopening a story ALWAYS loads the exact saved scene.
 */
export function saveScenePanelAndSyncStory(
  database: DatabaseSync,
  userId: string,
  storyId: string,
  state: ScenePanelState,
): { scenePanel: ScenePanelState; story: Story | null } {
  database.exec('BEGIN IMMEDIATE');
  try {
    const savedScene = saveScenePanel(database, userId, storyId, state);
    const storyRow = database
      .prepare('SELECT data_json, version FROM stories WHERE id = ? AND user_id = ? AND deleted_at IS NULL')
      .get(storyId, userId) as { data_json: string; version: number | null } | undefined;

    let updatedStory: Story | null = null;
    if (storyRow?.data_json) {
      const parsed = JSON.parse(storyRow.data_json) as Story;
      const nextVersion = Number(storyRow.version || parsed.version || 1) + 1;
      updatedStory = {
        ...parsed,
        scenePanel: savedScene,
        version: nextVersion,
        updatedAt: Math.max(Number(parsed.updatedAt || 0), savedScene.updatedAt),
      };
      database
        .prepare('UPDATE stories SET data_json = ?, updated_at = ?, version = ? WHERE id = ? AND user_id = ?')
        .run(JSON.stringify(updatedStory), updatedStory.updatedAt, nextVersion, storyId, userId);
    }

    database.exec('COMMIT');
    return { scenePanel: savedScene, story: updatedStory };
  } catch (err) {
    try {
      database.exec('ROLLBACK');
    } catch {
      // ignore rollback failure
    }
    throw err;
  }
}

/**
 * Merges AI-extracted scene suggestions into the current ScenePanelState WITHOUT ever
 * overwriting user-confirmed fields, wiping presentCharacters to [], or erasing narrator controls.
 */
export function mergeAiExtractedScene(
  currentScene: ScenePanelState,
  su: Record<string, unknown>,
): ScenePanelState {
  const confirmed = currentScene.confirmedFields || {};
  const nextConfirmed: Record<string, NarrativeFactStatus> = { ...confirmed };

  const locationConfirmed = confirmed.location === 'confirmada' && Boolean(currentScene.location?.trim());
  const nextLocation =
    !locationConfirmed && typeof su.location === 'string' && su.location.trim()
      ? su.location.trim()
      : currentScene.location;
  if (!locationConfirmed && nextLocation !== currentScene.location) {
    nextConfirmed.location = 'inferida';
  }

  const climateConfirmed = confirmed.climate === 'confirmada' && Boolean(currentScene.climate?.trim());
  const nextClimate =
    !climateConfirmed && typeof su.climate === 'string' && su.climate.trim()
      ? su.climate.trim()
      : currentScene.climate;
  if (!climateConfirmed && nextClimate !== currentScene.climate) {
    nextConfirmed.climate = 'inferida';
  }

  const summaryConfirmed =
    confirmed.currentSceneSummary === 'confirmada' && Boolean(currentScene.currentSceneSummary?.trim());
  const nextSummary =
    !summaryConfirmed && typeof su.currentSceneSummary === 'string' && su.currentSceneSummary.trim()
      ? su.currentSceneSummary.trim()
      : currentScene.currentSceneSummary;
  if (!summaryConfirmed && nextSummary !== currentScene.currentSceneSummary) {
    nextConfirmed.currentSceneSummary = 'inferida';
  }

  const presenceConfirmed = confirmed.presentCharacters === 'confirmada';
  const extractedPresent = Array.isArray(su.presentCharacters)
    ? su.presentCharacters.map((x) => String(x).trim()).filter(Boolean)
    : [];
  const extractedAbsent = Array.isArray(su.absentCharacters)
    ? su.absentCharacters.map((x) => String(x).trim()).filter(Boolean)
    : [];

  // NEVER wipe existing presentCharacters to [] and NEVER overwrite confirmed presence
  const nextPresent =
    !presenceConfirmed && extractedPresent.length > 0
      ? extractedPresent
      : currentScene.presentCharacters;
  const nextAbsent =
    !presenceConfirmed && (extractedPresent.length > 0 || extractedAbsent.length > 0)
      ? extractedAbsent
      : currentScene.absentCharacters;

  return {
    ...currentScene,
    location: nextLocation,
    climate: nextClimate,
    currentSceneSummary: nextSummary,
    presentCharacters: nextPresent,
    absentCharacters: nextAbsent,
    confirmedFields: nextConfirmed,
    // Always preserve user narrator controls
    narratorMode: currentScene.narratorMode,
    manualNarratorName: currentScene.manualNarratorName,
    lockNarratorForScene: currentScene.lockNarratorForScene,
    activeNarratorName: currentScene.activeNarratorName,
    activeInterlocutorName: currentScene.activeInterlocutorName,
    updatedAt: Date.now(),
  };
}

function mapHistoryRow(r: Record<string, unknown>): CharacterEvolutionHistoryEntry {
  const rawSource = String(r.source || 'manual');
  const source: CharacterEvolutionChangeSource =
    rawSource === 'ai' || rawSource === 'manual_correction' || rawSource === 'migration'
      ? rawSource
      : 'manual';
  return {
    id: String(r.id),
    evolutionId: String(r.evolution_id),
    previousValue:
      r.previous_value !== null && r.previous_value !== undefined
        ? Number(r.previous_value)
        : undefined,
    newValue:
      r.new_value !== null && r.new_value !== undefined ? Number(r.new_value) : undefined,
    previousState: r.previous_state ? String(r.previous_state) : undefined,
    newState: String(r.new_state || ''),
    triggerReason: r.trigger_reason ? String(r.trigger_reason) : undefined,
    triggerEvent: r.trigger_event ? String(r.trigger_event) : undefined,
    sceneReference: r.scene_reference ? String(r.scene_reference) : undefined,
    inStoryDate: r.in_story_date ? String(r.in_story_date) : undefined,
    messageId: r.message_id ? String(r.message_id) : undefined,
    source,
    status: String(r.status || 'confirmada') as NarrativeFactStatus,
    createdAt: Number(r.created_at || Date.now()),
  };
}

function mapEvolutionRow(
  r: Record<string, unknown>,
  history: CharacterEvolutionHistoryEntry[],
): CharacterEvolutionEntry {
  const dimension = normalizeEvolutionDimension(String(r.dimension || 'emocional'));
  return {
    id: String(r.id),
    storyId: String(r.story_id),
    branchId: r.branch_id ? String(r.branch_id) : undefined,
    characterId: r.character_id ? String(r.character_id) : undefined,
    characterName: String(r.character_name),
    targetCharacterName: r.target_character_name ? String(r.target_character_name) : undefined,
    messageId: r.message_id ? String(r.message_id) : undefined,
    dimension,
    aspectLabel: r.aspect_label ? String(r.aspect_label) : undefined,
    previousState: r.previous_state ? String(r.previous_state) : undefined,
    newState: String(r.new_state),
    triggerReason: r.trigger_reason ? String(r.trigger_reason) : undefined,
    triggerEvent: r.trigger_event ? String(r.trigger_event) : undefined,
    sceneReference: r.scene_reference ? String(r.scene_reference) : undefined,
    trustScore:
      r.trust_score !== null && r.trust_score !== undefined ? Number(r.trust_score) : undefined,
    status: String(r.status || 'confirmada') as NarrativeFactStatus,
    inStoryDate: r.in_story_date ? String(r.in_story_date) : undefined,
    createdAt: Number(r.created_at || Date.now()),
    updatedAt: Number(r.updated_at || r.created_at || Date.now()),
    history,
  };
}

export function getCharacterEvolutionById(
  database: DatabaseSync,
  userId: string,
  evolutionId: string,
): CharacterEvolutionEntry | null {
  const row = database
    .prepare(
      `SELECT id, story_id, branch_id, character_id, character_name, target_character_name, message_id,
              dimension, aspect_label, previous_state, new_state, trigger_reason, trigger_event,
              scene_reference, trust_score, status, in_story_date, created_at, updated_at
       FROM character_evolutions
       WHERE id = ? AND user_id = ? AND deleted_at IS NULL`,
    )
    .get(evolutionId, userId) as Record<string, unknown> | undefined;
  if (!row) return null;

  const histRows = database
    .prepare(
      `SELECT id, evolution_id, previous_value, new_value, previous_state, new_state,
              trigger_reason, trigger_event, scene_reference, in_story_date, message_id,
              source, status, created_at
       FROM character_evolution_history
       WHERE user_id = ? AND evolution_id = ?
       ORDER BY created_at ASC, rowid ASC`,
    )
    .all(userId, evolutionId) as Array<Record<string, unknown>>;

  return mapEvolutionRow(row, histRows.map(mapHistoryRow));
}

export function listCharacterEvolutions(
  database: DatabaseSync,
  userId: string,
  storyId: string,
  characterName?: string,
): CharacterEvolutionEntry[] {
  const sql = characterName
    ? `SELECT id, story_id, branch_id, character_id, character_name, target_character_name, message_id,
              dimension, aspect_label, previous_state, new_state, trigger_reason, trigger_event,
              scene_reference, trust_score, status, in_story_date, created_at, updated_at
       FROM character_evolutions
       WHERE user_id = ? AND story_id = ? AND deleted_at IS NULL AND LOWER(character_name) = LOWER(?)
       ORDER BY COALESCE(updated_at, created_at) DESC, created_at DESC`
    : `SELECT id, story_id, branch_id, character_id, character_name, target_character_name, message_id,
              dimension, aspect_label, previous_state, new_state, trigger_reason, trigger_event,
              scene_reference, trust_score, status, in_story_date, created_at, updated_at
       FROM character_evolutions
       WHERE user_id = ? AND story_id = ? AND deleted_at IS NULL
       ORDER BY COALESCE(updated_at, created_at) DESC, created_at DESC`;

  const rows = (
    characterName
      ? database.prepare(sql).all(userId, storyId, characterName)
      : database.prepare(sql).all(userId, storyId)
  ) as Array<Record<string, unknown>>;

  if (rows.length === 0) return [];

  const historyRows = database
    .prepare(
      `SELECT id, evolution_id, previous_value, new_value, previous_state, new_state,
              trigger_reason, trigger_event, scene_reference, in_story_date, message_id,
              source, status, created_at
       FROM character_evolution_history
       WHERE user_id = ? AND story_id = ?
       ORDER BY created_at ASC, rowid ASC`,
    )
    .all(userId, storyId) as Array<Record<string, unknown>>;

  const historyByEvoId = new Map<string, CharacterEvolutionHistoryEntry[]>();
  for (const hr of historyRows) {
    const evoId = String(hr.evolution_id);
    const list = historyByEvoId.get(evoId);
    const mapped = mapHistoryRow(hr);
    if (list) {
      list.push(mapped);
    } else {
      historyByEvoId.set(evoId, [mapped]);
    }
  }

  return rows.map((r) => mapEvolutionRow(r, historyByEvoId.get(String(r.id)) || []));
}

export function addCharacterEvolution(
  database: DatabaseSync,
  userId: string,
  entry: Omit<CharacterEvolutionEntry, 'id' | 'createdAt' | 'history'> & {
    id?: string;
    createdAt?: number;
    source?: CharacterEvolutionChangeSource;
    allowNoOpHistory?: boolean;
  },
): CharacterEvolutionEntry {
  const cleanCharName = entry.characterName.trim();
  const cleanTargetName = entry.targetCharacterName?.trim() || undefined;
  const cleanDimension: CharacterEvolutionDimension = normalizeEvolutionDimension(
    entry.dimension || 'emocional',
  );
  const cleanAspectLabel = entry.aspectLabel?.trim() || undefined;
  const cleanNewState = entry.newState.trim();
  const cleanReason = entry.triggerReason?.trim() || undefined;
  const cleanEvent = entry.triggerEvent?.trim() || undefined;
  const cleanSceneRef = entry.sceneReference?.trim() || undefined;
  const cleanDate = entry.inStoryDate?.trim() || undefined;
  const cleanTrust = clampEvolutionScore(entry.trustScore);
  const now = entry.createdAt || Date.now();
  const source: CharacterEvolutionChangeSource =
    entry.source || (entry.status === 'inferida' ? 'ai' : 'manual');
  const canonicalKey = buildEvolutionCanonicalKey(
    cleanCharName,
    cleanDimension,
    cleanTargetName,
    cleanAspectLabel,
  );

  database.exec('BEGIN IMMEDIATE');
  try {
    // Locate canonical single record for (user, story, character, aspect, target)
    let existingRow = database
      .prepare(
        `SELECT id, story_id, branch_id, character_id, character_name, target_character_name, message_id,
                dimension, aspect_label, previous_state, new_state, trigger_reason, trigger_event,
                scene_reference, trust_score, status, in_story_date, created_at, updated_at, canonical_key
         FROM character_evolutions
         WHERE user_id = ? AND story_id = ? AND canonical_key = ? AND deleted_at IS NULL
         LIMIT 1`,
      )
      .get(userId, entry.storyId, canonicalKey) as Record<string, unknown> | undefined;

    // Fallback lookup by normalized fields if legacy row had null canonical_key
    if (!existingRow) {
      const candidates = database
        .prepare(
          `SELECT id, story_id, branch_id, character_id, character_name, target_character_name, message_id,
                  dimension, aspect_label, previous_state, new_state, trigger_reason, trigger_event,
                  scene_reference, trust_score, status, in_story_date, created_at, updated_at, canonical_key
           FROM character_evolutions
           WHERE user_id = ? AND story_id = ? AND deleted_at IS NULL`,
        )
        .all(userId, entry.storyId) as Array<Record<string, unknown>>;
      existingRow = candidates.find(
        (row) =>
          buildEvolutionCanonicalKey(
            String(row.character_name || ''),
            String(row.dimension || 'emocional'),
            row.target_character_name ? String(row.target_character_name) : null,
            row.aspect_label ? String(row.aspect_label) : null,
          ) === canonicalKey,
      );
    }

    if (existingRow) {
      const masterId = String(existingRow.id);
      const existingNewState = String(existingRow.new_state || '');
      const existingTrust =
        existingRow.trust_score !== null && existingRow.trust_score !== undefined
          ? Number(existingRow.trust_score)
          : undefined;
      const resolvedNextTrust = cleanTrust !== undefined ? cleanTrust : existingTrust;

      const sameState =
        normalizeTextForMatch(existingNewState) === normalizeTextForMatch(cleanNewState) ||
        textSimilarityJaccard(existingNewState, cleanNewState) >= 0.9;
      const sameValue = resolvedNextTrust === existingTrust;
      const isNoOpDuplicate =
        !entry.allowNoOpHistory &&
        source !== 'manual_correction' &&
        sameState &&
        sameValue;

      if (isNoOpDuplicate) {
        const updatedReason =
          cleanReason || (existingRow.trigger_reason ? String(existingRow.trigger_reason) : undefined);
        const updatedEvent =
          cleanEvent || (existingRow.trigger_event ? String(existingRow.trigger_event) : undefined);
        const updatedSceneRef =
          cleanSceneRef || (existingRow.scene_reference ? String(existingRow.scene_reference) : undefined);
        const updatedStatus: NarrativeFactStatus =
          entry.status === 'confirmada' || String(existingRow.status) === 'confirmada'
            ? 'confirmada'
            : entry.status || 'inferida';
        const updatedDate =
          cleanDate || (existingRow.in_story_date ? String(existingRow.in_story_date) : undefined);
        const updatedTs = Math.max(
          Number(existingRow.updated_at || existingRow.created_at || 0),
          now,
        );

        database
          .prepare(
            `UPDATE character_evolutions
             SET trigger_reason = ?, trigger_event = ?, scene_reference = ?,
                 status = ?, in_story_date = ?, message_id = COALESCE(?, message_id),
                 canonical_key = ?, updated_at = ?
             WHERE id = ? AND user_id = ?`,
          )
          .run(
            updatedReason || null,
            updatedEvent || null,
            updatedSceneRef || null,
            updatedStatus,
            updatedDate || null,
            entry.messageId || null,
            canonicalKey,
            updatedTs,
            masterId,
            userId,
          );

        database.exec('COMMIT');
        return getCharacterEvolutionById(database, userId, masterId)!;
      }

      // Ensure chronological monotonicity across history steps
      const lastHist = database
        .prepare(
          `SELECT MAX(created_at) AS max_ts FROM character_evolution_history WHERE user_id = ? AND evolution_id = ?`,
        )
        .get(userId, masterId) as { max_ts: number | null } | undefined;
      const stepTimestamp =
        lastHist?.max_ts !== null && lastHist?.max_ts !== undefined
          ? Math.max(now, Number(lastHist.max_ts) + 1)
          : now;

      // Append new step to chronological history without losing prior history
      database
        .prepare(
          `INSERT INTO character_evolution_history (
            id, evolution_id, story_id, user_id, previous_value, new_value,
            previous_state, new_state, trigger_reason, trigger_event, scene_reference,
            in_story_date, message_id, source, status, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          `ceh-${crypto.randomUUID()}`,
          masterId,
          entry.storyId,
          userId,
          existingTrust ?? null,
          resolvedNextTrust ?? null,
          existingNewState || null,
          cleanNewState,
          cleanReason || null,
          cleanEvent || null,
          cleanSceneRef || null,
          cleanDate || null,
          entry.messageId || null,
          source,
          entry.status || 'confirmada',
          stepTimestamp,
        );

      // Update the single canonical master record to reflect the latest state & value
      const nextStatus: NarrativeFactStatus =
        source === 'manual_correction' || entry.status === 'confirmada'
          ? 'confirmada'
          : entry.status || (String(existingRow.status || 'confirmada') as NarrativeFactStatus);

      database
        .prepare(
          `UPDATE character_evolutions
           SET character_id = COALESCE(?, character_id),
               aspect_label = COALESCE(?, aspect_label),
               previous_state = ?,
               new_state = ?,
               trigger_reason = ?,
               trigger_event = ?,
               scene_reference = ?,
               trust_score = ?,
               status = ?,
               in_story_date = ?,
               message_id = COALESCE(?, message_id),
               canonical_key = ?,
               updated_at = ?
           WHERE id = ? AND user_id = ?`,
        )
        .run(
          entry.characterId || null,
          cleanAspectLabel || null,
          existingNewState || null,
          cleanNewState,
          cleanReason || null,
          cleanEvent || null,
          cleanSceneRef || null,
          resolvedNextTrust ?? null,
          nextStatus,
          cleanDate || (existingRow.in_story_date ? String(existingRow.in_story_date) : null),
          entry.messageId || null,
          canonicalKey,
          stepTimestamp,
          masterId,
          userId,
        );

      database.exec('COMMIT');
      return getCharacterEvolutionById(database, userId, masterId)!;
    }

    // Create brand-new canonical record + initial chronological history entry
    const masterId = entry.id || `cevo-${crypto.randomUUID()}`;
    const initialPrevState = entry.previousState?.trim() || undefined;
    const status: NarrativeFactStatus = entry.status || 'confirmada';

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
        masterId,
        entry.storyId,
        entry.branchId || null,
        userId,
        entry.characterId || null,
        cleanCharName,
        cleanTargetName || null,
        entry.messageId || null,
        cleanDimension,
        cleanAspectLabel || null,
        initialPrevState || null,
        cleanNewState,
        cleanReason || null,
        cleanEvent || null,
        cleanSceneRef || null,
        cleanTrust ?? null,
        status,
        cleanDate || null,
        canonicalKey,
        now,
        now,
      );

    database
      .prepare(
        `INSERT INTO character_evolution_history (
          id, evolution_id, story_id, user_id, previous_value, new_value,
          previous_state, new_state, trigger_reason, trigger_event, scene_reference,
          in_story_date, message_id, source, status, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        `ceh-${crypto.randomUUID()}`,
        masterId,
        entry.storyId,
        userId,
        null,
        cleanTrust ?? null,
        initialPrevState || null,
        cleanNewState,
        cleanReason || null,
        cleanEvent || null,
        cleanSceneRef || null,
        cleanDate || null,
        entry.messageId || null,
        source,
        status,
        now,
      );

    database.exec('COMMIT');
    return getCharacterEvolutionById(database, userId, masterId)!;
  } catch (err) {
    try {
      database.exec('ROLLBACK');
    } catch {
      // ignore
    }
    throw err;
  }
}

export function correctCharacterEvolution(
  database: DatabaseSync,
  userId: string,
  storyId: string,
  evolutionId: string,
  patch: {
    newState: string;
    trustScore?: number | null;
    triggerReason?: string;
    triggerEvent?: string;
    sceneReference?: string;
    inStoryDate?: string;
    createdAt?: number;
  },
): CharacterEvolutionEntry | null {
  const existing = getCharacterEvolutionById(database, userId, evolutionId);
  if (!existing || existing.storyId !== storyId) return null;

  const cleanNewState = patch.newState.trim();
  if (!cleanNewState) return existing;

  const now = patch.createdAt || Date.now();
  const existingTrust = existing.trustScore;
  const resolvedNextTrust =
    patch.trustScore === null
      ? undefined
      : patch.trustScore !== undefined
        ? clampEvolutionScore(patch.trustScore)
        : existingTrust;
  const cleanReason = patch.triggerReason?.trim() || 'Correção manual pela autora';
  const cleanEvent = patch.triggerEvent?.trim() || undefined;
  const cleanSceneRef = patch.sceneReference?.trim() || existing.sceneReference;
  const cleanDate = patch.inStoryDate?.trim() || existing.inStoryDate;

  database.exec('BEGIN IMMEDIATE');
  try {
    const lastHist = database
      .prepare(
        `SELECT MAX(created_at) AS max_ts FROM character_evolution_history WHERE user_id = ? AND evolution_id = ?`,
      )
      .get(userId, evolutionId) as { max_ts: number | null } | undefined;
    const stepTimestamp =
      lastHist?.max_ts !== null && lastHist?.max_ts !== undefined
        ? Math.max(now, Number(lastHist.max_ts) + 1)
        : now;

    database
      .prepare(
        `INSERT INTO character_evolution_history (
          id, evolution_id, story_id, user_id, previous_value, new_value,
          previous_state, new_state, trigger_reason, trigger_event, scene_reference,
          in_story_date, message_id, source, status, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'manual_correction', 'confirmada', ?)`,
      )
      .run(
        `ceh-${crypto.randomUUID()}`,
        evolutionId,
        storyId,
        userId,
        existingTrust ?? null,
        resolvedNextTrust ?? null,
        existing.newState || null,
        cleanNewState,
        cleanReason,
        cleanEvent || null,
        cleanSceneRef || null,
        cleanDate || null,
        null,
        stepTimestamp,
      );

    database
      .prepare(
        `UPDATE character_evolutions
         SET previous_state = ?,
             new_state = ?,
             trigger_reason = ?,
             trigger_event = ?,
             scene_reference = ?,
             trust_score = ?,
             status = 'confirmada',
             in_story_date = ?,
             updated_at = ?
         WHERE id = ? AND user_id = ? AND story_id = ?`,
      )
      .run(
        existing.newState || null,
        cleanNewState,
        cleanReason,
        cleanEvent || null,
        cleanSceneRef || null,
        resolvedNextTrust ?? null,
        cleanDate || null,
        stepTimestamp,
        evolutionId,
        userId,
        storyId,
      );

    database.exec('COMMIT');
    return getCharacterEvolutionById(database, userId, evolutionId);
  } catch (err) {
    try {
      database.exec('ROLLBACK');
    } catch {
      // ignore
    }
    throw err;
  }
}

export function deleteCharacterEvolution(
  database: DatabaseSync,
  userId: string,
  evolutionId: string,
): boolean {
  const info = database
    .prepare('DELETE FROM character_evolutions WHERE id = ? AND user_id = ?')
    .run(evolutionId, userId);
  return Number(info.changes || 0) > 0;
}

export function cloneStoryNarrativeState(
  database: DatabaseSync,
  userId: string,
  sourceStoryId: string,
  targetStoryId: string,
): void {
  const memories = listNarrativeMemories(database, userId, sourceStoryId);
  for (const m of memories) {
    upsertNarrativeMemory(database, userId, {
      storyId: targetStoryId,
      branchId: targetStoryId,
      dimension: m.dimension,
      memoryCategory: m.memoryCategory,
      characterName: m.characterName,
      targetCharacterName: m.targetCharacterName,
      witnesses: m.witnesses,
      excludedCharacters: m.excludedCharacters,
      knowledgePolarity: m.knowledgePolarity,
      knowledgeState: m.knowledgeState,
      unresolved: m.unresolved,
      emotionalImpact: m.emotionalImpact,
      importance: m.importance,
      status: m.status,
      pinned: m.pinned,
      inStoryDate: m.inStoryDate,
      sourceMessageId: m.sourceMessageId,
      content: m.content,
      tags: m.tags,
      contradictions: m.contradictions,
    });
  }

  const sceneRow = database
    .prepare('SELECT data_json FROM scene_panels WHERE story_id = ? AND user_id = ?')
    .get(sourceStoryId, userId) as { data_json: string } | undefined;
  if (sceneRow?.data_json) {
    try {
      const scene = JSON.parse(sceneRow.data_json) as ScenePanelState;
      saveScenePanel(database, userId, targetStoryId, scene);
    } catch {
      // ignore malformed scene JSON
    }
  }

  const evolutions = listCharacterEvolutions(database, userId, sourceStoryId);
  for (const ev of evolutions) {
    const newEvoId = `cevo-${crypto.randomUUID()}`;
    const canonicalKey = buildEvolutionCanonicalKey(
      ev.characterName,
      ev.dimension,
      ev.targetCharacterName,
      ev.aspectLabel,
    );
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
        newEvoId,
        targetStoryId,
        targetStoryId,
        userId,
        ev.characterId || null,
        ev.characterName,
        ev.targetCharacterName || null,
        ev.messageId || null,
        ev.dimension,
        ev.aspectLabel || null,
        ev.previousState || null,
        ev.newState,
        ev.triggerReason || null,
        ev.triggerEvent || null,
        ev.sceneReference || null,
        ev.trustScore ?? null,
        ev.status,
        ev.inStoryDate || null,
        canonicalKey,
        ev.createdAt,
        ev.updatedAt || ev.createdAt,
      );

    const historySteps = ev.history && ev.history.length > 0 ? ev.history : [];
    for (const step of historySteps) {
      database
        .prepare(
          `INSERT INTO character_evolution_history (
            id, evolution_id, story_id, user_id, previous_value, new_value,
            previous_state, new_state, trigger_reason, trigger_event, scene_reference,
            in_story_date, message_id, source, status, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          `ceh-${crypto.randomUUID()}`,
          newEvoId,
          targetStoryId,
          userId,
          step.previousValue ?? null,
          step.newValue ?? null,
          step.previousState || null,
          step.newState,
          step.triggerReason || null,
          step.triggerEvent || null,
          step.sceneReference || null,
          step.inStoryDate || null,
          step.messageId || null,
          step.source,
          step.status,
          step.createdAt,
        );
    }
  }
}

export function logRecoveryError(
  database: DatabaseSync,
  userId: string,
  input: {
    storyId?: string;
    scope: string;
    errorMessage: string;
    payload?: Record<string, unknown>;
  },
): ErrorRecoveryEntry {
  const now = Date.now();
  const id = `err-${crypto.randomUUID()}`;
  const cleanMessage = (input.errorMessage || 'Erro desconhecido').slice(0, 600);
  database
    .prepare(
      `INSERT INTO error_recovery_log (
        id, user_id, story_id, scope, error_message, payload_json, status, retry_count, created_at, resolved_at
      ) VALUES (?, ?, ?, ?, ?, ?, 'open', 0, ?, NULL)`,
    )
    .run(
      id,
      userId,
      input.storyId || null,
      input.scope,
      cleanMessage,
      input.payload ? JSON.stringify(input.payload) : null,
      now,
    );

  return {
    id,
    storyId: input.storyId,
    scope: input.scope,
    errorMessage: cleanMessage,
    status: 'open',
    retryCount: 0,
    createdAt: now,
  };
}

export function listOpenRecoveryErrors(
  database: DatabaseSync,
  userId: string,
  storyId?: string,
): ErrorRecoveryEntry[] {
  const rows = (
    storyId
      ? database
          .prepare(
            `SELECT id, story_id, scope, error_message, status, retry_count, created_at, resolved_at
             FROM error_recovery_log
             WHERE user_id = ? AND story_id = ? AND status = 'open'
             ORDER BY created_at DESC
             LIMIT 30`,
          )
          .all(userId, storyId)
      : database
          .prepare(
            `SELECT id, story_id, scope, error_message, status, retry_count, created_at, resolved_at
             FROM error_recovery_log
             WHERE user_id = ? AND status = 'open'
             ORDER BY created_at DESC
             LIMIT 30`,
          )
          .all(userId)
  ) as Array<Record<string, unknown>>;

  return rows.map((r) => ({
    id: String(r.id),
    storyId: r.story_id ? String(r.story_id) : undefined,
    scope: String(r.scope),
    errorMessage: String(r.error_message),
    status: r.status === 'resolved' ? 'resolved' : 'open',
    retryCount: Number(r.retry_count || 0),
    createdAt: Number(r.created_at || Date.now()),
    resolvedAt: r.resolved_at ? Number(r.resolved_at) : undefined,
  }));
}

export function resolveRecoveryError(
  database: DatabaseSync,
  userId: string,
  errorId: string,
): boolean {
  const info = database
    .prepare(
      `UPDATE error_recovery_log SET status = 'resolved', resolved_at = ? WHERE id = ? AND user_id = ?`,
    )
    .run(Date.now(), errorId, userId);
  return Number(info.changes || 0) > 0;
}

export function resolveRecoveryErrorsForStory(
  database: DatabaseSync,
  userId: string,
  storyId: string,
  scope: string,
): void {
  database
    .prepare(
      `UPDATE error_recovery_log
       SET status = 'resolved', resolved_at = ?
       WHERE user_id = ? AND story_id = ? AND scope = ? AND status = 'open'`,
    )
    .run(Date.now(), userId, storyId, scope);
}

export function buildCompactExtractionTranscript(
  messages: Story['messages'],
  maxMessages = 4,
  maxCharsPerMsg = 2600,
  maxTotalChars = 8500,
): string {
  const recent = (messages || []).slice(-maxMessages);
  const formatted = recent.map((m) => {
    const raw = getActiveMessageContent(m).trim();
    const compactBody =
      raw.length > maxCharsPerMsg
        ? `${raw.slice(0, Math.floor(maxCharsPerMsg * 0.6))}\n[...trecho intermediário condensado...]\n${raw.slice(-Math.floor(maxCharsPerMsg * 0.35))}`
        : raw;
    return `[${m.role === 'user' ? 'Autora' : 'ELLY.ia'} | id=${m.id}]: ${compactBody}`;
  });
  let joined = formatted.join('\n\n');
  if (joined.length > maxTotalChars) {
    joined = joined.slice(-maxTotalChars);
  }
  return joined;
}

export function preferFastExtractionCandidates(
  candidates: ProviderCredentialCandidate[],
): ProviderCredentialCandidate[] {
  return candidates.map((c) => {
    if (c.provider !== 'gemini') return c;
    const model = (c.model || '').trim().toLowerCase();
    const isSlowOrHeavyModel =
      !model ||
      model.includes('pro') ||
      model.includes('thinking') ||
      model.startsWith('gemini-4-');
    return isSlowOrHeavyModel
      ? { ...c, model: 'gemini-3.8-flash' }
      : c;
  });
}

export type NarrativeMemoryJobStatus = 'queued' | 'running' | 'succeeded' | 'failed';

export interface NarrativeMemoryJobClaim {
  id: string;
  status: NarrativeMemoryJobStatus;
  attempts: number;
  claimed: boolean;
  fingerprint: string;
}

function narrativeExtractionFingerprint(story: Story): string {
  const latest = (story.messages || []).slice(-6).map((message) => ({
    id: message.id,
    role: message.role,
    content: message.content,
    updatedAt: message.updatedAt,
  }));
  return crypto
    .createHash('sha256')
    .update(JSON.stringify({ storyId: story.id, version: story.version || 1, latest }))
    .digest('hex');
}

export function claimNarrativeMemoryJob(
  database: DatabaseSync,
  userId: string,
  story: Story,
): NarrativeMemoryJobClaim {
  const now = Date.now();
  const fingerprint = narrativeExtractionFingerprint(story);
  const eventId = story.messages?.[story.messages.length - 1]?.id || `turn-${story.version || 1}`;
  const candidateId = `nmjob-${crypto.randomUUID()}`;
  database
    .prepare(
      `INSERT OR IGNORE INTO narrative_memory_jobs
       (id, user_id, story_id, event_id, job_type, fingerprint, status, attempts, available_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'extract_4d', ?, 'queued', 0, ?, ?, ?)`,
    )
    .run(candidateId, userId, story.id, eventId, fingerprint, now, now, now);

  const row = database
    .prepare(
      `SELECT id, status, attempts, locked_at FROM narrative_memory_jobs
       WHERE user_id = ? AND fingerprint = ?`,
    )
    .get(userId, fingerprint) as
    | { id: string; status: NarrativeMemoryJobStatus; attempts: number; locked_at: number | null }
    | undefined;
  if (!row) throw new Error('Não foi possível criar o job persistente de memória.');

  const staleRunning = row.status === 'running' && (!row.locked_at || now - row.locked_at > 120_000);
  const canClaim = row.status === 'queued' || row.status === 'failed' || staleRunning;
  if (canClaim) {
    const claimed = database
      .prepare(
        `UPDATE narrative_memory_jobs
         SET status = 'running', attempts = attempts + 1, locked_at = ?, updated_at = ?, last_error = NULL
         WHERE id = ? AND (status = 'queued' OR status = 'failed' OR (status = 'running' AND locked_at < ?))`,
      )
      .run(now, now, row.id, now - 120_000);
    if (Number(claimed.changes) > 0) {
      return { id: row.id, status: 'running', attempts: row.attempts + 1, claimed: true, fingerprint };
    }
  }
  return { id: row.id, status: row.status, attempts: row.attempts, claimed: false, fingerprint };
}

export function finishNarrativeMemoryJob(
  database: DatabaseSync,
  jobId: string,
  result: { ok: boolean; error?: string; retryable?: boolean },
): void {
  const now = Date.now();
  if (result.ok) {
    database
      .prepare(
        `UPDATE narrative_memory_jobs
         SET status = 'succeeded', completed_at = ?, locked_at = NULL, updated_at = ?, last_error = NULL
         WHERE id = ?`,
      )
      .run(now, now, jobId);
    return;
  }
  const retryDelay = result.retryable ? 2_000 : 0;
  database
    .prepare(
      `UPDATE narrative_memory_jobs
       SET status = 'failed', available_at = ?, locked_at = NULL, updated_at = ?, last_error = ?
       WHERE id = ?`,
    )
    .run(now + retryDelay, now, result.error || 'Falha desconhecida na extração.', jobId);
}

export async function processPendingNarrativeMemoryJobs(params: {
  database: DatabaseSync;
  resolveStory: (userId: string, storyId: string) => Story | undefined;
  resolveCandidates: (userId: string, story: Story) => ProviderCredentialCandidate[];
  limit?: number;
}): Promise<number> {
  const { database, resolveStory, resolveCandidates, limit = 2 } = params;
  const maxAttempts = 5;
  const now = Date.now();
  const rows = database.prepare(
    `SELECT id, user_id, story_id FROM narrative_memory_jobs
     WHERE ((status = 'queued' AND available_at <= ?)
        OR (status = 'failed' AND available_at <= ?)
        OR (status = 'running' AND (locked_at IS NULL OR locked_at < ?))
       ) AND attempts < ?
     ORDER BY created_at ASC LIMIT ?`,
  ).all(now, now, now - 120_000, maxAttempts, limit) as Array<{ id: string; user_id: string; story_id: string }>;
  let processed = 0;
  for (const row of rows) {
    const claimed = database.prepare(
      `UPDATE narrative_memory_jobs
       SET status = 'running', attempts = attempts + 1, locked_at = ?, updated_at = ?, last_error = NULL
       WHERE id = ? AND (status = 'queued' OR status = 'failed' OR (status = 'running' AND locked_at < ?))`,
    ).run(Date.now(), Date.now(), row.id, now - 120_000);
    if (Number(claimed.changes) === 0) continue;
    const story = resolveStory(row.user_id, row.story_id);
    const candidates = story ? resolveCandidates(row.user_id, story) : [];
    if (!story || candidates.length === 0) {
      finishNarrativeMemoryJob(database, row.id, {
        ok: false,
        retryable: Boolean(story),
        error: !story
          ? 'História não encontrada para retomada; job encerrado sem alterar dados existentes.'
          : 'Nenhuma chave ativa disponível para retomada.',
      });
      continue;
    }
    try {
      const result = await extractNarrativeUpdatesWithAi({
        database,
        userId: row.user_id,
        story,
        candidates,
      });
      finishNarrativeMemoryJob(database, row.id, result);
    } catch (error) {
      finishNarrativeMemoryJob(database, row.id, {
        ok: false,
        retryable: true,
        error: error instanceof Error ? error.message : 'Falha ao retomar extração.',
      });
    }
    processed += 1;
  }
  return processed;
}

export interface EpistemicNarrativeContext {
  beliefs: Array<{ statement: string; status: string; confidence: number; sourceName?: string }>;
  relationships: Array<{ characterId: string; name: string; affinity: number; trust: number; label?: string; reason?: string }>;
}

export function buildEpistemicNarrativeContext(
  database: DatabaseSync,
  userId: string,
  story: Story,
  characterId: string | undefined,
  currentTurn: number,
): EpistemicNarrativeContext {
  if (!characterId) return { beliefs: [], relationships: [] };
  const beliefs = database
    .prepare(
      `SELECT b.statement, b.epistemic_status, b.confidence,
              COALESCE(json_extract(source.data_json, '$.name'),
                       json_extract(source.data_json, '$.nickname')) AS source_name
       FROM narrative_character_beliefs b
       LEFT JOIN characters source ON source.id = b.source_character_id AND source.user_id = b.user_id
       WHERE b.user_id = ? AND b.story_id = ? AND b.character_id = ? AND b.active = 1
         AND b.acquired_turn <= ?
       ORDER BY b.confidence DESC, b.acquired_turn DESC LIMIT 40`,
    )
    .all(userId, story.id, characterId, currentTurn) as Array<Record<string, unknown>>;
  const relationships = database
    .prepare(
      `SELECT r.target_character_id,
              COALESCE(json_extract(c.data_json, '$.name'),
                       json_extract(c.data_json, '$.nickname')) AS name,
              r.affinity, r.trust, r.label, r.reason
       FROM narrative_relationship_states r
       JOIN characters c ON c.id = r.target_character_id AND c.user_id = r.user_id
       WHERE r.user_id = ? AND r.story_id = ? AND r.source_character_id = ?
         AND r.valid_from_turn <= ? AND (r.valid_to_turn IS NULL OR r.valid_to_turn > ?)
       ORDER BY r.created_at DESC LIMIT 30`,
    )
    .all(userId, story.id, characterId, currentTurn, currentTurn) as Array<Record<string, unknown>>;
  return {
    beliefs: beliefs.map((row) => ({
      statement: String(row.statement),
      status: String(row.epistemic_status),
      confidence: Number(row.confidence || 0.5),
      sourceName: row.source_name ? String(row.source_name) : undefined,
    })),
    relationships: relationships.map((row) => ({
      characterId: String(row.target_character_id),
      name: String(row.name),
      affinity: Number(row.affinity || 0),
      trust: Number(row.trust ?? 0.5),
      label: row.label ? String(row.label) : undefined,
      reason: row.reason ? String(row.reason) : undefined,
    })),
  };
}

function resolveStoryCharacterId(story: Story, name: unknown): string | undefined {
  if (typeof name !== 'string' || !name.trim()) return undefined;
  const needle = name.trim().toLocaleLowerCase();
  return story.characters.find((character) =>
    character.name.toLocaleLowerCase() === needle || character.nickname.toLocaleLowerCase() === needle,
  )?.id;
}

function persistEpistemicMemory(
  database: DatabaseSync,
  userId: string,
  story: Story,
  memory: NarrativeMemoryItem,
  turn: number,
): void {
  const factId = `fact-${crypto.createHash('sha256').update(`${story.id}:${memory.content}`).digest('hex').slice(0, 24)}`;
  database.prepare(
    `INSERT OR IGNORE INTO narrative_world_facts
     (id, user_id, story_id, origin_message_id, statement, category, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).run(factId, userId, story.id, memory.sourceMessageId || null, memory.content, memory.memoryCategory || 'EVENT', Date.now());

  const ownerIds = new Set<string>();
  if (memory.characterId) ownerIds.add(memory.characterId);
  for (const id of memory.witnessCharacterIds || []) ownerIds.add(id);
  for (const name of memory.witnesses || []) {
    const id = resolveStoryCharacterId(story, name);
    if (id) ownerIds.add(id);
  }
  const status = memory.knowledgeState === 'ouviu' ? 'TOLD_BY'
    : memory.knowledgeState === 'suspeita' ? 'SUSPECTED'
      : memory.knowledgeState === 'descobriu' ? 'DEDUCED' : 'WITNESSED';
  for (const characterId of ownerIds) {
    database.prepare(
      `INSERT OR IGNORE INTO narrative_character_beliefs
       (id, user_id, story_id, character_id, fact_id, statement, epistemic_status, source_character_id,
        confidence, is_fabricated, acquired_turn, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      `belief-${crypto.randomUUID()}`, userId, story.id, characterId, factId, memory.content, status,
      memory.targetCharacterId || null, memory.knowledgeState === 'acredita_incorretamente' ? 0.8 : 0.7,
      memory.knowledgeState === 'acredita_incorretamente' ? 1 : 0, turn, Date.now(),
    );
  }
}

function persistRelationshipState(
  database: DatabaseSync,
  userId: string,
  story: Story,
  raw: Record<string, unknown>,
  turn: number,
): void {
  const sourceId = resolveStoryCharacterId(story, raw.characterName);
  const targetId = resolveStoryCharacterId(story, raw.targetCharacterName);
  if (!sourceId || !targetId) return;
  const previous = database.prepare(
    `SELECT id FROM narrative_relationship_states
     WHERE user_id = ? AND story_id = ? AND source_character_id = ? AND target_character_id = ? AND valid_to_turn IS NULL
     ORDER BY created_at DESC LIMIT 1`,
  ).get(userId, story.id, sourceId, targetId) as { id?: string } | undefined;
  if (previous?.id) {
    database.prepare('UPDATE narrative_relationship_states SET valid_to_turn = ? WHERE id = ?').run(turn, previous.id);
  }
  const trustChange = Number(raw.trustScore);
  const affinityChange = Number(raw.affinityChange);
  database.prepare(
    `INSERT INTO narrative_relationship_states
     (id, user_id, story_id, source_character_id, target_character_id, affinity, trust, label, valid_from_turn, reason, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    `rel-${crypto.randomUUID()}`, userId, story.id, sourceId, targetId,
    Number.isFinite(affinityChange) ? Math.max(-1, Math.min(1, affinityChange)) : 0,
    Number.isFinite(trustChange) ? Math.max(0, Math.min(1, trustChange > 1 ? trustChange / 100 : trustChange)) : 0.5,
    typeof raw.newState === 'string' ? raw.newState : null, turn,
    typeof raw.triggerReason === 'string' ? raw.triggerReason : null, Date.now(),
  );
}

export async function extractNarrativeUpdatesWithAi(params: {
  database: DatabaseSync;
  userId: string;
  story: Story;
  candidates: ProviderCredentialCandidate[];
  totalTimeoutMs?: number;
}): Promise<{
  ok: boolean;
  addedMemories: NarrativeMemoryItem[];
  addedEvolutions: CharacterEvolutionEntry[];
  updatedScene: ScenePanelState | null;
  storyVersion?: number;
  processedMessageId?: string;
  error?: string;
  retryable?: boolean;
  recoveryId?: string;
}> {
  const { database, userId, story, candidates, totalTimeoutMs = 35_000 } = params;
  const recentMsgs = (story.messages || []).slice(-6);
  if (recentMsgs.length === 0 || candidates.length === 0) {
    return { ok: true, addedMemories: [], addedEvolutions: [], updatedScene: null, processedMessageId: undefined };
  }

  const currentScene = getScenePanel(database, userId, story);
  const existingEvolutions = listCharacterEvolutions(database, userId, story.id).slice(0, 25);
  const existingEvolutionLines = existingEvolutions.map((ev) => {
    const target = ev.targetCharacterName ? ` -> ${ev.targetCharacterName}` : '';
    const aspect = getEvolutionAspectLabel(ev.dimension, ev.aspectLabel);
    const val = typeof ev.trustScore === 'number' ? ` | Valor atual: ${ev.trustScore}/100` : '';
    const trail = formatEvolutionValueTrail(ev);
    return `- ${ev.characterName}${target} | dimension="${ev.dimension}" (${aspect}) | Estado atual: "${ev.newState}"${val} | Trajetória: ${trail}`;
  });
  const transcript = buildCompactExtractionTranscript(recentMsgs, 6, 2600, 11_000);
  const fastCandidates = preferFastExtractionCandidates(candidates);

  const systemInstruction = `Você é o extrator estrutural silencioso da memória 4D de longo prazo e da Linha do Tempo de Evolução da ELLY.ia.
Leia os últimos turnos da história, o painel atual da cena e os registros existentes de evolução, e extraia APENAS fatos novos concretos, promessas, conflitos, segredos, mudanças relacionais e traumas observáveis.

CLASSIFICAÇÃO SEMÂNTICA OBRIGATÓRIA EM "memoryCategory" (9 categorias):
- "permanente": fatos permanentes do universo, identidade, família, cicatrizes, patrimônio, carreira ou regras duradouras.
- "promessa": promessas, juramentos, pactos, compromissos ou acordos feitos entre personagens (sempre relevance alta/crítica e unresolved=true enquanto não cumprida/encerrada).
- "conflito_trauma": traições, brigas graves, ameaças, perdas, lutos, abandonos, traumas ou feridas emocionais profundas.
- "segredo_conhecimento": segredos ocultos, descobertas, suspeitas, crenças incorretas ou assimetria de informação.
- "mudanca_relacao": declarações de amor, términos, reconciliações parciais, quebras de confiança ou novos vínculos.
- "acontecimento_importante": marcos relevantes do enredo com consequências futuras.
- "emocional": memórias afetivas e gatilhos emocionais marcantes.
- "recente": fatos recentes relevantes a curto/médio prazo.
- "temporaria_cena": detalhes passageiros de ambiente/roupa/posição apenas da cena atual (importance="baixa").

REGRA CRÍTICA DE ISOLAMENTO DE CONHECIMENTO — 6 ESTADOS EPISTÊMICOS ("knowledgeState"):
- Personagens AUSENTES na cena NUNCA sabem o que foi dito ou feito na cena atual, a menos que alguém explicitamente conte ou envie mensagem a eles.
- Para memórias da dimensão "conhecimento", preencha SEMPRE:
  * "witnesses": lista exata dos nomes dos personagens que presenciaram, descobriram ou receberam essa informação.
  * "excludedCharacters": lista dos personagens que NÃO sabem / estavam ausentes.
  * "knowledgePolarity": "sabe" | "nao_sabe" | "segredo".
  * "knowledgeState": "presenciou" | "ouviu" | "descobriu" | "suspeita" | "acredita_incorretamente" | "desconhece".
- Preencha "unresolved": true se a promessa, segredo, suspeita, conflito ou traição ainda tiver consequências em aberto na narrativa.
- Preencha "emotionalImpact": inteiro de 1 (baixo) a 5 (devastador/inesquecível).

REGRAS CRÍTICAS DE EVOLUÇÃO CONTÍNUA (REGISTRO ÚNICO + HISTÓRICO):
1. NÃO invente mudanças emocionais ou relacionais sem base explícita nos turnos recentes.
2. NÃO altere valores numéricos (0-100) sem um acontecimento concreto que justifique a oscilação.
3. NÃO confunda um sentimento passageiro de segundos com uma mudança real de estado ou vínculo.
4. NÃO duplique registros: se já existe um registro para o mesmo (characterName + dimension + targetCharacterName), use exatamente os mesmos nomes e "dimension" para ATUALIZAR esse registro (o sistema preserva o histórico automaticamente).
5. NÃO misture relações de personagens diferentes: sempre preencha "targetCharacterName" quando o aspecto for direcionado a outro personagem (ex: Confiança de Jungkook em relação a Ana -> characterName="Jungkook", targetCharacterName="Ana").
6. Aspectos permitidos em "dimension": "confianca", "ciume", "desejo", "raiva", "afeto", "medo", "postura", "vinculo_emocional", "relacao", "segredo", "emocional", "comportamento", "conhecimento".
7. Se nada mudou de forma relevante na evolução dos personagens, retorne "evolutions": [].

Responda EXCLUSIVAMENTE com um JSON válido neste formato:
{
  "memories": [
    {
      "dimension": "geral|personagem|conhecimento|emocional",
      "memoryCategory": "permanente|acontecimento_importante|emocional|segredo_conhecimento|promessa|conflito_trauma|mudanca_relacao|recente|temporaria_cena",
      "characterName": "string opcional",
      "targetCharacterName": "string opcional",
      "witnesses": ["nomes de quem sabe ou presenciou"],
      "excludedCharacters": ["nomes de quem NÃO sabe"],
      "knowledgePolarity": "sabe|nao_sabe|segredo",
      "knowledgeState": "presenciou|ouviu|descobriu|suspeita|acredita_incorretamente|desconhece",
      "unresolved": true,
      "emotionalImpact": 4,
      "importance": "baixa|media|alta|critica",
      "status": "confirmada|inferida",
      "inStoryDate": "string opcional",
      "content": "fato curto e objetivo preservando quem prometeu/traiu/descobriu e o impacto"
    }
  ],
  "evolutions": [
    {
      "characterName": "string",
      "targetCharacterName": "string opcional (obrigatório quando o sentimento/vínculo é sobre outro personagem)",
      "dimension": "confianca|ciume|desejo|raiva|afeto|medo|postura|vinculo_emocional|relacao|segredo|emocional|comportamento|conhecimento",
      "previousState": "string opcional",
      "newState": "novo estado atual objetivo",
      "triggerReason": "motivo psicológico/relacional da mudança",
      "triggerEvent": "acontecimento concreto da cena que provocou a mudança",
      "sceneReference": "referência curta do momento ou cena",
      "inStoryDate": "data ou posição na história (opcional)",
      "trustScore": 50
    }
  ],
  "sceneUpdate": {
    "location": "string opcional",
    "climate": "string opcional",
    "currentSceneSummary": "resumo objetivo do momento atual",
    "presentCharacters": ["nomes presentes"],
    "absentCharacters": ["nomes ausentes"]
  }
}`;

  const latestMsgId = recentMsgs[recentMsgs.length - 1]?.id;

  try {
    const res = await executeAiWithFailover({
      candidates: fastCandidates,
      systemInstruction,
      history: [
        {
          role: 'user',
          content: [
            `História: ${story.title}`,
            `Personagens cadastrados: ${(story.characters || []).map((c) => c.name).join(', ')}`,
            `Local atual conhecido: ${currentScene.location}`,
            `Personagens PRESENTES na cena atual: ${(currentScene.presentCharacters || []).join(', ') || 'Não definido'}`,
            `Personagens AUSENTES na cena atual (NÃO presenciam esta cena): ${(currentScene.absentCharacters || []).join(', ') || 'Nenhum'}`,
            currentScene.currentSceneSummary
              ? `Situação atual da cena: ${currentScene.currentSceneSummary}`
              : '',
            currentScene.activeRelationships?.length
              ? `Relações ativas nesta cena: ${currentScene.activeRelationships.join(' | ')}`
              : '',
            currentScene.pendingEvents?.length
              ? `Ganchos/eventos pendentes: ${currentScene.pendingEvents.join(' | ')}`
              : '',
            existingEvolutionLines.length > 0
              ? `\n=== REGISTROS DE EVOLUÇÃO JÁ EXISTENTES (ATUALIZE ESTES MESMOS VÍNCULOS, NÃO DUPLIQUE) ===\n${existingEvolutionLines.join('\n')}`
              : '',
            '',
            '=== TURNOS RECENTES ===',
            transcript,
          ]
            .filter(Boolean)
            .join('\n'),
        },
      ],
      temperature: 0.2,
      maxTokens: 2400,
      qualityMode: 'fast',
      totalTimeoutMs,
    });

    const parsed = extractJsonObjectFromAiText(res.text);
    const addedMemories: NarrativeMemoryItem[] = [];

    if (Array.isArray(parsed.memories)) {
      for (const rawMem of parsed.memories.slice(0, 10)) {
        const m = rawMem as Record<string, unknown>;
        const content = typeof m.content === 'string' ? m.content.trim() : '';
        if (!content || content.length < 6) continue;
        const dimRaw = String(m.dimension || 'geral');
        const dimension: NarrativeMemoryDimension =
          dimRaw === 'personagem' || dimRaw === 'conhecimento' || dimRaw === 'emocional'
            ? dimRaw
            : 'geral';
        const memoryCategory = normalizeMemoryCategory(m.memoryCategory);
        const knowledgeState = normalizeEpistemicState(m.knowledgeState);
        const emotionalImpact = normalizeEmotionalImpact(m.emotionalImpact);
        const unresolved = typeof m.unresolved === 'boolean' ? m.unresolved : undefined;
        const impRaw = String(m.importance || 'media');
        let importance: NarrativeMemoryImportance =
          impRaw === 'baixa' || impRaw === 'alta' || impRaw === 'critica' ? impRaw : 'media';

        // Auto-elevate long-term narrative anchors so promises, traumas & permanent facts are never buried
        if (
          importance === 'media' &&
          (memoryCategory === 'promessa' ||
            memoryCategory === 'conflito_trauma' ||
            memoryCategory === 'permanente' ||
            (emotionalImpact !== undefined && emotionalImpact >= 4))
        ) {
          importance = emotionalImpact === 5 ? 'critica' : 'alta';
        }

        const status: NarrativeFactStatus = m.status === 'inferida' ? 'inferida' : 'confirmada';

        const rawWitnesses = Array.isArray(m.witnesses)
          ? m.witnesses.map((x) => String(x).trim()).filter(Boolean)
          : undefined;
        const rawExcluded = Array.isArray(m.excludedCharacters)
          ? m.excludedCharacters.map((x) => String(x).trim()).filter(Boolean)
          : undefined;
        const rawPolarity = String(m.knowledgePolarity || '');
        const knowledgePolarity: KnowledgePolarity | undefined =
          rawPolarity === 'sabe' || rawPolarity === 'nao_sabe' || rawPolarity === 'segredo'
            ? rawPolarity
            : knowledgeState === 'desconhece'
              ? 'nao_sabe'
              : dimension === 'conhecimento'
                ? 'sabe'
                : undefined;

        // Enforce strict knowledge isolation defaults for knowledge memories from the active scene
        const witnesses =
          rawWitnesses && rawWitnesses.length > 0
            ? rawWitnesses
            : dimension === 'conhecimento' && currentScene.presentCharacters.length > 0
              ? [...currentScene.presentCharacters]
              : undefined;
        const excludedCharacters =
          rawExcluded && rawExcluded.length > 0
            ? rawExcluded
            : dimension === 'conhecimento' && currentScene.absentCharacters.length > 0
              ? [...currentScene.absentCharacters]
              : undefined;

        const resMem = upsertNarrativeMemory(database, userId, {
          storyId: story.id,
          dimension,
          memoryCategory,
          characterName: typeof m.characterName === 'string' ? m.characterName : undefined,
          targetCharacterName: typeof m.targetCharacterName === 'string' ? m.targetCharacterName : undefined,
          witnesses,
          excludedCharacters,
          knowledgePolarity,
          knowledgeState,
          unresolved,
          emotionalImpact,
          importance,
          status,
          inStoryDate: typeof m.inStoryDate === 'string' ? m.inStoryDate : undefined,
          sourceMessageId: latestMsgId,
          content,
        });
        persistEpistemicMemory(database, userId, story, resMem.item, story.messages.length);
        if (!resMem.deduplicated) {
          addedMemories.push(resMem.item);
        }
      }
    }

    const addedEvolutions: CharacterEvolutionEntry[] = [];
    if (Array.isArray(parsed.evolutions)) {
      for (const rawEv of parsed.evolutions.slice(0, 6)) {
        const ev = rawEv as Record<string, unknown>;
        const characterName = typeof ev.characterName === 'string' ? ev.characterName.trim() : '';
        const newState = typeof ev.newState === 'string' ? ev.newState.trim() : '';
        const triggerReason = typeof ev.triggerReason === 'string' ? ev.triggerReason.trim() : '';
        const triggerEvent = typeof ev.triggerEvent === 'string' ? ev.triggerEvent.trim() : '';
        // Guard against ungrounded changes: AI must provide a reason or justifying event
        if (!characterName || !newState || (!triggerReason && !triggerEvent)) continue;
        const dimension = normalizeEvolutionDimension(String(ev.dimension || 'emocional'));
        const linkedChar = (story.characters || []).find(
          (c) => c.name.toLowerCase() === characterName.toLowerCase(),
        );
        const created = addCharacterEvolution(database, userId, {
          storyId: story.id,
          characterId: linkedChar?.id,
          characterName,
          targetCharacterName:
            typeof ev.targetCharacterName === 'string' ? ev.targetCharacterName.trim() : undefined,
          messageId: latestMsgId,
          dimension,
          previousState: typeof ev.previousState === 'string' ? ev.previousState : undefined,
          newState,
          triggerReason: triggerReason || undefined,
          triggerEvent: triggerEvent || undefined,
          sceneReference:
            typeof ev.sceneReference === 'string' && ev.sceneReference.trim()
              ? ev.sceneReference.trim()
              : currentScene.location || undefined,
          inStoryDate:
            typeof ev.inStoryDate === 'string' && ev.inStoryDate.trim()
              ? ev.inStoryDate.trim()
              : currentScene.inStoryDate || undefined,
          trustScore: typeof ev.trustScore === 'number' ? ev.trustScore : undefined,
          status: 'inferida',
          source: 'ai',
        });
        persistRelationshipState(database, userId, story, ev, story.messages.length);
        addedEvolutions.push(created);
      }
    }

    let updatedScene: ScenePanelState | null = null;
    let storyVersion: number | undefined;
    if (parsed.sceneUpdate && typeof parsed.sceneUpdate === 'object') {
      const su = parsed.sceneUpdate as Record<string, unknown>;
      const nextScene = mergeAiExtractedScene(currentScene, su);
      const synced = saveScenePanelAndSyncStory(database, userId, story.id, nextScene);
      updatedScene = synced.scenePanel;
      storyVersion = synced.story?.version;
    }

    resolveRecoveryErrorsForStory(database, userId, story.id, 'narrative_extraction');
    return {
      ok: true,
      addedMemories,
      addedEvolutions,
      updatedScene,
      storyVersion,
      processedMessageId: latestMsgId,
    };
  } catch (err) {
    const rawErrorMessage =
      err instanceof Error ? err.message : 'Falha desconhecida ao extrair memórias 4D.';
    const primaryProvider = candidates[0]?.provider || 'gemini';
    const isTransient = isTransientUpstreamError(err);
    const friendlyError = isTransient
      ? formatAiError(err, primaryProvider).message
      : rawErrorMessage;
    if (isTransient) {
      console.warn(`[ELLY.ia][narrative_extraction] transient upstream error story=${story.id}:`, friendlyError);
    } else {
      console.error(`[ELLY.ia][narrative_extraction] story=${story.id}:`, rawErrorMessage);
    }
    const logged = logRecoveryError(database, userId, {
      storyId: story.id,
      scope: 'narrative_extraction',
      errorMessage: rawErrorMessage,
      payload: { latestMsgId },
    });
    return {
      ok: false,
      addedMemories: [],
      addedEvolutions: [],
      updatedScene: null,
      processedMessageId: latestMsgId,
      error: friendlyError,
      // Só falhas temporárias devem voltar como retryable. Erros permanentes
      // precisam ser exibidos para correção, sem colocar o job em retry infinito.
      retryable: isTransient,
      recoveryId: logged.id,
    };
  }
}
