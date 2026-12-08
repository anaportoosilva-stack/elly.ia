import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { AttachmentItem, Character, GoldenRuleItem, Story, StoryLocation } from '../src/types/elly';
import { withTransaction } from './storageSafety';

type IdMap = Map<string, string>;

type DuplicateMaps = {
  story: IdMap;
  character: IdMap;
  message: IdMap;
  memory: IdMap;
  rule: IdMap;
  tag: IdMap;
  attachment: IdMap;
  location: IdMap;
  locationLink: IdMap;
  locationKnowledge: IdMap;
  locationSuggestion: IdMap;
  evolution: IdMap;
  fact: IdMap;
};

function newId(prefix: string): string {
  return `${prefix}-${crypto.randomUUID()}`;
}

function cloneJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function mapIds(values: Array<{ id?: string }>, prefix: string): IdMap {
  const result: IdMap = new Map();
  for (const value of values) {
    if (value?.id) result.set(value.id, newId(prefix));
  }
  return result;
}

function remap(id: string | undefined, map: IdMap): string | undefined {
  return id ? map.get(id) || id : id;
}

function remapJsonArray(value: unknown, map: IdMap): string | null {
  if (!value) return value === null ? null : JSON.stringify([]);
  try {
    const parsed = typeof value === 'string' ? JSON.parse(value) : value;
    if (!Array.isArray(parsed)) return JSON.stringify(parsed);
    return JSON.stringify(parsed.map((item) => (typeof item === 'string' ? remap(item, map) : item)));
  } catch {
    return typeof value === 'string' ? value : JSON.stringify(value);
  }
}

function tableColumns(database: DatabaseSync, table: string): string[] {
  return (database.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>).map(
    (column) => column.name,
  );
}

function insertMappedRow(
  database: DatabaseSync,
  table: string,
  source: Record<string, unknown>,
  overrides: Record<string, unknown>,
): void {
  const columns = tableColumns(database, table);
  const payload = { ...source, ...overrides };
  const insertColumns = columns.filter((column) => Object.prototype.hasOwnProperty.call(payload, column));
  const placeholders = insertColumns.map(() => '?').join(', ');
  const quotedColumns = insertColumns.map((column) => `"${column.replaceAll('"', '""')}"`).join(', ');
  const values = insertColumns.map((column) => payload[column]);
  database
    .prepare(`INSERT INTO "${table}" (${quotedColumns}) VALUES (${placeholders})`)
    .run(...(values as any[]));
}

function cloneAttachment(value: AttachmentItem | undefined, maps: DuplicateMaps): AttachmentItem | undefined {
  if (!value) return value;
  return {
    ...cloneJson(value),
    id: maps.attachment.get(value.id) || newId('att'),
  };
}

function cloneAttachments(values: AttachmentItem[] | undefined, maps: DuplicateMaps): AttachmentItem[] | undefined {
  return values?.map((item) => cloneAttachment(item, maps)).filter(Boolean) as AttachmentItem[] | undefined;
}

function cloneCharacter(character: Character, maps: DuplicateMaps): Character {
  return {
    ...cloneJson(character),
    id: maps.character.get(character.id) || newId('char-copy'),
    tags: (character.tags || []).map((tag) => ({
      ...cloneJson(tag),
      id: maps.tag.get(tag.id) || newId('tag'),
    })),
    attachments: cloneAttachments(character.attachments, maps) || [],
  };
}

function cloneRule(rule: GoldenRuleItem, maps: DuplicateMaps): GoldenRuleItem {
  return {
    ...cloneJson(rule),
    id: maps.rule.get(rule.id) || newId('rule'),
    characterIds: (rule.characterIds || []).map((id) => remap(id, maps.character) || id),
  };
}

function cloneLocation(location: StoryLocation, maps: DuplicateMaps): StoryLocation {
  return {
    ...cloneJson(location),
    id: maps.location.get(location.id) || newId('loc'),
    parentLocationId: remap(location.parentLocationId, maps.location),
    connectedLocationIds: (location.connectedLocationIds || []).map(
      (id) => remap(id, maps.location) || id,
    ),
    links: (location.links || []).map((link) => ({
      ...cloneJson(link),
      id: maps.locationLink.get(link.id) || newId('loc-link'),
      characterId: remap(link.characterId, maps.character) || link.characterId,
      accessibleEnvironmentIds: (link.accessibleEnvironmentIds || []).map(
        (id) => remap(id, maps.location) || id,
      ),
    })),
    knowledge: (location.knowledge || []).map((knowledge) => ({
      ...cloneJson(knowledge),
      id: maps.locationKnowledge.get(knowledge.id) || newId('loc-knowledge'),
      characterId: remap(knowledge.characterId, maps.character) || knowledge.characterId,
      knownEnvironmentIds: (knowledge.knownEnvironmentIds || []).map(
        (id) => remap(id, maps.location) || id,
      ),
    })),
    referenceImages: cloneAttachments(location.referenceImages, maps) || [],
  };
}

function cloneScenePanel(
  scenePanel: Story['scenePanel'] | undefined,
  maps: DuplicateMaps,
): Story['scenePanel'] | undefined {
  if (!scenePanel) return undefined;
  return {
    ...cloneJson(scenePanel),
    locationId: remap(scenePanel.locationId, maps.location),
    environmentId: remap(scenePanel.environmentId, maps.location),
    characterLocations: scenePanel.characterLocations?.map((entry) => ({
      ...cloneJson(entry),
      characterId: remap(entry.characterId, maps.character) || entry.characterId,
      locationId: remap(entry.locationId, maps.location),
      environmentId: remap(entry.environmentId, maps.location),
      canHearCharacterIds: entry.canHearCharacterIds?.map(
        (id) => remap(id, maps.character) || id,
      ),
      canSeeCharacterIds: entry.canSeeCharacterIds?.map(
        (id) => remap(id, maps.character) || id,
      ),
    })),
    movementHistory: scenePanel.movementHistory?.map((movement) => ({
      ...cloneJson(movement),
      characterId: remap(movement.characterId, maps.character) || movement.characterId,
      fromLocationId: remap(movement.fromLocationId, maps.location),
      toLocationId: remap(movement.toLocationId, maps.location),
    })),
  };
}

function cloneSimplifiedConfig(
  config: Story['simplifiedConfig'],
  maps: DuplicateMaps,
): Story['simplifiedConfig'] | undefined {
  if (!config) return undefined;
  const result = cloneJson(config);
  result.sourceFiles = cloneAttachments(config.sourceFiles, maps) || [];
  result.personagemControladaUsuario.characterId =
    remap(config.personagemControladaUsuario.characterId, maps.character) ||
    config.personagemControladaUsuario.characterId;
  result.personagens = config.personagens.map((sheet) => ({
    ...sheet,
    id: remap(sheet.id, maps.character) || newId('simple-character'),
    tagsIndividuais: sheet.tagsIndividuais.map((tag) => ({
      ...tag,
      id: maps.tag.get(tag.id) || newId('simple-tag'),
    })),
  }));
  result.tagsGerais = config.tagsGerais.map((tag) => ({
    ...tag,
    id: maps.tag.get(tag.id) || newId('simple-tag'),
  }));
  result.arquivosUtilizados = config.arquivosUtilizados.map((file) => ({
    ...file,
    id: maps.attachment.get(file.id) || newId('file-ref'),
  }));
  result.informacoesConfirmacao = config.informacoesConfirmacao.map((item) => ({
    ...item,
    id: newId('confirmation'),
  }));
  return result;
}

function buildMaps(source: Story): DuplicateMaps {
  const characters = source.characters || [];
  const messages = source.messages || [];
  const memories = source.memories || [];
  const rules = [...(source.chatGoldenRules || []), ...(source.storyGoldenRules || [])];
  const locations = source.locations || [];
  const links = locations.flatMap((location) => location.links || []);
  const knowledge = locations.flatMap((location) => location.knowledge || []);
  const suggestions = source.locationSuggestions || [];
  const attachments = [
    ...(source.generalFiles || []),
    ...characters.flatMap((character) => character.attachments || []),
    ...messages.flatMap((message) => message.attachments || []),
    ...locations.flatMap((location) => location.referenceImages || []),
    ...(source.simplifiedConfig?.sourceFiles || []),
  ];
  const tags = [
    ...(source.tags || []),
    ...characters.flatMap((character) => character.tags || []),
    ...(source.simplifiedConfig?.tagsGerais || []),
    ...(source.simplifiedConfig?.personagens || []).flatMap((sheet) => sheet.tagsIndividuais || []),
  ];
  return {
    story: new Map([[source.id, newId('story-copy')]]),
    character: mapIds(characters, 'char-copy'),
    message: mapIds(messages, 'msg-copy'),
    memory: mapIds(memories, 'memory-copy'),
    rule: mapIds(rules, 'rule-copy'),
    tag: mapIds(tags, 'tag-copy'),
    attachment: mapIds(attachments, 'att-copy'),
    location: mapIds(locations, 'loc-copy'),
    locationLink: mapIds(links, 'loc-link-copy'),
    locationKnowledge: mapIds(knowledge, 'loc-knowledge-copy'),
    locationSuggestion: mapIds(suggestions, 'loc-suggestion-copy'),
    evolution: new Map(),
    fact: new Map(),
  };
}

function duplicateStoryObject(source: Story, title: string | undefined): { story: Story; maps: DuplicateMaps } {
  const maps = buildMaps(source);
  const now = Date.now();
  const cloned: Story = {
    ...cloneJson(source),
    id: maps.story.get(source.id) || newId('story-copy'),
    title: title?.trim() || `${source.title} (cópia)`,
    characters: (source.characters || []).map((character) => cloneCharacter(character, maps)),
    tags: (source.tags || []).map((tag) => ({
      ...cloneJson(tag),
      id: maps.tag.get(tag.id) || newId('tag-copy'),
    })),
    memories: (source.memories || []).map((memory) => ({
      ...cloneJson(memory),
      id: maps.memory.get(memory.id) || newId('memory-copy'),
    })),
    chatGoldenRules: source.chatGoldenRules?.map((rule) => cloneRule(rule, maps)),
    storyGoldenRules: source.storyGoldenRules?.map((rule) => cloneRule(rule, maps)),
    generalFiles: cloneAttachments(source.generalFiles, maps),
    messages: (source.messages || []).map((message) => ({
      ...cloneJson(message),
      id: maps.message.get(message.id) || newId('msg-copy'),
      attachments: cloneAttachments(message.attachments, maps),
      mentionedCharacterIds: message.mentionedCharacterIds?.map(
        (id) => remap(id, maps.character) || id,
      ),
    })),
    locations: (source.locations || []).map((location) => cloneLocation(location, maps)),
    locationSuggestions: source.locationSuggestions?.map((suggestion) => ({
      ...cloneJson(suggestion),
      id: maps.locationSuggestion.get(suggestion.id) || newId('loc-suggestion-copy'),
      sourceMessageId: remap(suggestion.sourceMessageId, maps.message),
    })),
    scenePanel: cloneScenePanel(source.scenePanel, maps),
    sceneSuggestion: source.sceneSuggestion
      ? {
          ...cloneJson(source.sceneSuggestion),
          characterIds: source.sceneSuggestion.characterIds.map(
            (id) => remap(id, maps.character) || id,
          ),
        }
      : undefined,
    simplifiedConfig: cloneSimplifiedConfig(source.simplifiedConfig, maps),
    branchedFromStoryId: undefined,
    archived: false,
    version: 1,
    createdAt: now,
    updatedAt: now,
  };
  return { story: cloned, maps };
}

function remapNarrativeJson(value: unknown, maps: DuplicateMaps): unknown {
  if (Array.isArray(value)) return value.map((item) => remapNarrativeJson(item, maps));
  if (!value || typeof value !== 'object') return value;
  const result: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
    if (typeof item === 'string') {
      if (key === 'storyId' || key === 'story_id') result[key] = maps.story.get(item) || item;
      else if (key === 'characterId' || key === 'character_id' || key === 'sourceCharacterId' || key === 'source_character_id' || key === 'targetCharacterId' || key === 'target_character_id') result[key] = maps.character.get(item) || item;
      else if (key === 'messageId' || key === 'message_id' || key === 'sourceMessageId' || key === 'source_message_id') result[key] = maps.message.get(item) || item;
      else if (key === 'memoryId' || key === 'memory_id') result[key] = maps.memory.get(item) || item;
      else if (key === 'factId' || key === 'fact_id') result[key] = maps.fact.get(item) || item;
      else result[key] = item;
    } else {
      result[key] = remapNarrativeJson(item, maps);
    }
  }
  return result;
}

function copyNarrativeRows(
  database: DatabaseSync,
  userId: string,
  sourceStoryId: string,
  targetStoryId: string,
  maps: DuplicateMaps,
): void {
  const memoryRows = database
    .prepare('SELECT * FROM narrative_memories WHERE user_id = ? AND story_id = ? AND deleted_at IS NULL')
    .all(userId, sourceStoryId) as Array<Record<string, unknown>>;
  for (const row of memoryRows) {
    const newMemoryId = newId('nmem-copy');
    maps.memory.set(String(row.id), newMemoryId);
    insertMappedRow(database, 'narrative_memories', row, {
      id: newMemoryId,
      story_id: targetStoryId,
      user_id: userId,
      branch_id: null,
      deleted_at: null,
      character_id: remap(row.character_id as string | undefined, maps.character),
      target_character_id: remap(row.target_character_id as string | undefined, maps.character),
      source_message_id: remap(row.source_message_id as string | undefined, maps.message),
      witnesses_json: remapJsonArray(row.witnesses_json, maps.character),
      witness_character_ids_json: remapJsonArray(row.witness_character_ids_json, maps.character),
      excluded_characters_json: remapJsonArray(row.excluded_characters_json, maps.character),
      excluded_character_ids_json: remapJsonArray(row.excluded_character_ids_json, maps.character),
    });
  }

  const oldMemoryIds = memoryRows.map((row) => String(row.id || '')).filter(Boolean);
  if (oldMemoryIds.length > 0) {
    const versions = database
      .prepare(
        `SELECT * FROM narrative_memory_versions WHERE user_id = ? AND memory_id IN (${oldMemoryIds.map(() => '?').join(',')})`,
      )
      .all(userId, ...oldMemoryIds) as Array<Record<string, unknown>>;
    for (const row of versions) {
      insertMappedRow(database, 'narrative_memory_versions', row, {
        id: newId('nmem-version-copy'),
        memory_id: maps.memory.get(String(row.memory_id)) || row.memory_id,
        user_id: userId,
        memory_json: row.memory_json
          ? JSON.stringify(remapNarrativeJson(JSON.parse(String(row.memory_json)), maps))
          : row.memory_json,
      });
    }
  }

  const factRows = database
    .prepare('SELECT * FROM narrative_world_facts WHERE user_id = ? AND story_id = ?')
    .all(userId, sourceStoryId) as Array<Record<string, unknown>>;
  for (const row of factRows) {
    const newFactId = newId('fact-copy');
    maps.fact.set(String(row.id), newFactId);
    insertMappedRow(database, 'narrative_world_facts', row, {
      id: newFactId,
      user_id: userId,
      story_id: targetStoryId,
      origin_message_id: remap(row.origin_message_id as string | undefined, maps.message),
    });
  }

  const beliefRows = database
    .prepare('SELECT * FROM narrative_character_beliefs WHERE user_id = ? AND story_id = ?')
    .all(userId, sourceStoryId) as Array<Record<string, unknown>>;
  for (const row of beliefRows) {
    insertMappedRow(database, 'narrative_character_beliefs', row, {
      id: newId('belief-copy'),
      user_id: userId,
      story_id: targetStoryId,
      character_id: remap(row.character_id as string | undefined, maps.character),
      fact_id: remap(row.fact_id as string | undefined, maps.fact),
      source_character_id: remap(row.source_character_id as string | undefined, maps.character),
    });
  }

  const relationshipRows = database
    .prepare('SELECT * FROM narrative_relationship_states WHERE user_id = ? AND story_id = ?')
    .all(userId, sourceStoryId) as Array<Record<string, unknown>>;
  for (const row of relationshipRows) {
    insertMappedRow(database, 'narrative_relationship_states', row, {
      id: newId('relationship-copy'),
      user_id: userId,
      story_id: targetStoryId,
      source_character_id: remap(row.source_character_id as string | undefined, maps.character),
      target_character_id: remap(row.target_character_id as string | undefined, maps.character),
    });
  }

  const evolutionRows = database
    .prepare('SELECT * FROM character_evolutions WHERE user_id = ? AND story_id = ? AND deleted_at IS NULL')
    .all(userId, sourceStoryId) as Array<Record<string, unknown>>;
  for (const row of evolutionRows) {
    const newEvolutionId = newId('evolution-copy');
    maps.evolution.set(String(row.id), newEvolutionId);
    insertMappedRow(database, 'character_evolutions', row, {
      id: newEvolutionId,
      user_id: userId,
      story_id: targetStoryId,
      branch_id: null,
      deleted_at: null,
      character_id: remap(row.character_id as string | undefined, maps.character),
      message_id: remap(row.message_id as string | undefined, maps.message),
      canonical_key: typeof row.canonical_key === 'string' ? row.canonical_key.replaceAll(sourceStoryId, targetStoryId) : row.canonical_key,
    });
  }

  const oldEvolutionIds = evolutionRows.map((row) => String(row.id || '')).filter(Boolean);
  if (oldEvolutionIds.length > 0) {
    const histories = database
      .prepare(
        `SELECT * FROM character_evolution_history WHERE user_id = ? AND story_id = ? AND evolution_id IN (${oldEvolutionIds.map(() => '?').join(',')})`,
      )
      .all(userId, sourceStoryId, ...oldEvolutionIds) as Array<Record<string, unknown>>;
    for (const row of histories) {
      insertMappedRow(database, 'character_evolution_history', row, {
        id: newId('evolution-history-copy'),
        evolution_id: maps.evolution.get(String(row.evolution_id)) || row.evolution_id,
        story_id: targetStoryId,
        user_id: userId,
        message_id: remap(row.message_id as string | undefined, maps.message),
      });
    }
  }
}

export function duplicateStoryInDatabase(
  database: DatabaseSync,
  userId: string,
  sourceStoryId: string,
  requestedTitle?: string,
): Story {
  const startedAt = Date.now();
  try {
    const duplicate = withTransaction(database, () => {
      const row = database
        .prepare('SELECT data_json FROM stories WHERE id = ? AND user_id = ? AND deleted_at IS NULL')
        .get(sourceStoryId, userId) as { data_json?: string } | undefined;
      if (!row?.data_json) throw new Error('História não encontrada ou indisponível para duplicação.');

      const source = JSON.parse(row.data_json) as Story;
      const sceneRow = database
        .prepare('SELECT data_json, updated_at FROM scene_panels WHERE story_id = ? AND user_id = ?')
        .get(sourceStoryId, userId) as { data_json?: string; updated_at?: number } | undefined;
      if (sceneRow?.data_json) {
        try {
          const tableScene = JSON.parse(sceneRow.data_json) as Story['scenePanel'];
          if (tableScene && (!source.scenePanel || Number(sceneRow.updated_at || 0) >= Number(source.scenePanel.updatedAt || 0))) {
            source.scenePanel = tableScene;
          }
        } catch {
          // Keep the embedded scene panel if the auxiliary row is malformed.
        }
      }

      const { story: copiedStory, maps } = duplicateStoryObject(source, requestedTitle);
      const now = Date.now();
      database
        .prepare(
          `INSERT INTO stories (id, user_id, kind, data_json, archived, version, deleted_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, NULL, ?)`,
        )
        .run(
          copiedStory.id,
          userId,
          copiedStory.kind,
          JSON.stringify(copiedStory),
          copiedStory.archived ? 1 : 0,
          1,
          now,
        );

      if (copiedStory.scenePanel) {
        database
          .prepare(
            `INSERT INTO scene_panels (story_id, user_id, data_json, updated_at)
             VALUES (?, ?, ?, ?)`,
          )
          .run(copiedStory.id, userId, JSON.stringify(copiedStory.scenePanel), copiedStory.scenePanel.updatedAt || now);
      }

      copyNarrativeRows(database, userId, sourceStoryId, copiedStory.id, maps);
      return copiedStory;
    });
    console.info('[story-duplication] transaction committed', {
      durationMs: Date.now() - startedAt,
      copiedCharacters: duplicate.characters?.length || 0,
      copiedMessages: duplicate.messages?.length || 0,
      copiedMemories: duplicate.memories?.length || 0,
      copiedLocations: duplicate.locations?.length || 0,
    });
    return duplicate;
  } catch (error) {
    console.error('[story-duplication] transaction rolled back', {
      durationMs: Date.now() - startedAt,
      error: error instanceof Error ? error.message : 'unknown error',
    });
    throw error;
  }
}

export const __private__ = { duplicateStoryObject, copyNarrativeRows };
