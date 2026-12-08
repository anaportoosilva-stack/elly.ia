import type { DatabaseSync } from 'node:sqlite';
import {
  Character,
  GlobalSearchEntityType,
  GlobalSearchResponse,
  GlobalSearchResult,
  NarrativeFactStatus,
  ScenePanelState,
  Story,
} from '../src/types/elly';
import { getActiveMessageContent } from '../src/utils/promptBuilder';

function hasSearchColumn(database: DatabaseSync, table: string, col: string): boolean {
  const cols = database.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
  return cols.some((c) => c.name === col);
}

export function ensureGlobalSearchSchema(database: DatabaseSync): void {
  database.exec(`
    CREATE TABLE IF NOT EXISTS search_items (
      doc_key TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      title TEXT NOT NULL,
      subtitle TEXT NOT NULL,
      body TEXT NOT NULL,
      story_id TEXT,
      story_title TEXT,
      story_archived INTEGER NOT NULL DEFAULT 0,
      message_id TEXT,
      message_index INTEGER,
      character_id TEXT,
      status_tag TEXT,
      characters_json TEXT,
      in_story_date TEXT,
      updated_at INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_search_items_user_type
      ON search_items(user_id, entity_type, updated_at DESC);

    CREATE VIRTUAL TABLE IF NOT EXISTS search_fts USING fts5(
      doc_key UNINDEXED,
      user_id UNINDEXED,
      entity_type UNINDEXED,
      title,
      subtitle,
      body,
      tokenize = 'unicode61 remove_diacritics 2'
    );
  `);

  for (const [col, def] of [
    ['status_tag', 'TEXT'],
    ['characters_json', 'TEXT'],
    ['in_story_date', 'TEXT'],
  ] as const) {
    if (!hasSearchColumn(database, 'search_items', col)) {
      database.exec(`ALTER TABLE search_items ADD COLUMN ${col} ${def};`);
    }
  }
}

function deleteDocsByPrefix(database: DatabaseSync, userId: string, prefix: string): void {
  const likePattern = `${prefix}%`;
  database
    .prepare('DELETE FROM search_fts WHERE user_id = ? AND doc_key LIKE ?')
    .run(userId, likePattern);
  database
    .prepare('DELETE FROM search_items WHERE user_id = ? AND doc_key LIKE ?')
    .run(userId, likePattern);
}

function upsertSearchDoc(
  database: DatabaseSync,
  doc: {
    docKey: string;
    userId: string;
    entityType: Exclude<GlobalSearchEntityType, 'all'>;
    title: string;
    subtitle: string;
    body: string;
    storyId?: string;
    storyTitle?: string;
    storyArchived?: boolean;
    messageId?: string;
    messageIndex?: number;
    characterId?: string;
    statusTag?: NarrativeFactStatus;
    charactersInvolved?: string[];
    inStoryDate?: string;
    updatedAt: number;
  },
): void {
  database.prepare('DELETE FROM search_fts WHERE doc_key = ?').run(doc.docKey);
  database
    .prepare(
      `INSERT INTO search_items (
        doc_key, user_id, entity_type, title, subtitle, body,
        story_id, story_title, story_archived, message_id, message_index, character_id,
        status_tag, characters_json, in_story_date, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(doc_key) DO UPDATE SET
        title = excluded.title,
        subtitle = excluded.subtitle,
        body = excluded.body,
        story_id = excluded.story_id,
        story_title = excluded.story_title,
        story_archived = excluded.story_archived,
        message_id = excluded.message_id,
        message_index = excluded.message_index,
        character_id = excluded.character_id,
        status_tag = excluded.status_tag,
        characters_json = excluded.characters_json,
        in_story_date = excluded.in_story_date,
        updated_at = excluded.updated_at`,
    )
    .run(
      doc.docKey,
      doc.userId,
      doc.entityType,
      doc.title,
      doc.subtitle,
      doc.body,
      doc.storyId ?? null,
      doc.storyTitle ?? null,
      doc.storyArchived ? 1 : 0,
      doc.messageId ?? null,
      doc.messageIndex ?? null,
      doc.characterId ?? null,
      doc.statusTag ?? null,
      doc.charactersInvolved && doc.charactersInvolved.length > 0
        ? JSON.stringify(doc.charactersInvolved)
        : null,
      doc.inStoryDate ?? null,
      doc.updatedAt,
    );

  database
    .prepare(
      `INSERT INTO search_fts (doc_key, user_id, entity_type, title, subtitle, body)
       VALUES (?, ?, ?, ?, ?, ?)`,
    )
    .run(doc.docKey, doc.userId, doc.entityType, doc.title, doc.subtitle, doc.body);
}

function serializeCharacterSearchBody(c: Character): string {
  const tagsText = (c.tags || [])
    .map((t) => `${t.name} ${t.instruction}`)
    .join(' ');
  const publicRef = c.referenceMeta?.publicProfile;
  const publicText = publicRef
    ? [
        publicRef.fullName,
        publicRef.stageName,
        publicRef.profession,
        publicRef.field,
        publicRef.groupOrOrganization,
        publicRef.originCountryCity,
        publicRef.summary,
        ...(publicRef.knownWorks || []),
      ]
        .filter(Boolean)
        .join(' ')
    : '';

  return [
    c.name,
    c.nickname,
    c.age,
    c.universe,
    c.category,
    c.characteristics,
    c.personality,
    c.physicalDescription,
    c.behaviors,
    c.history,
    c.workAndCareer,
    c.wealthAndAssets,
    c.relationships,
    c.secrets,
    c.speechStyle,
    c.likes,
    c.dislikes,
    c.objectivesAndMotivations,
    c.exclusiveInstructions,
    c.customPrompt,
    tagsText,
    publicText,
  ]
    .filter(Boolean)
    .join(' · ');
}

function indexPersonalityFromCharacter(
  database: DatabaseSync,
  userId: string,
  c: Character,
  docKey: string,
  story?: Story,
): void {
  const pub = c.referenceMeta?.publicProfile;
  if (!pub) return;
  const displayName = pub.stageName || pub.fullName || c.name;
  const subtitleParts = [
    pub.profession || pub.field || 'Personalidade pública',
    pub.groupOrOrganization,
    pub.originCountryCity,
    story ? `Em "${story.title}"` : 'Biblioteca de personagens',
  ].filter(Boolean);
  const body = [
    pub.fullName,
    pub.stageName,
    pub.profession,
    pub.field,
    pub.career,
    pub.groupOrOrganization,
    pub.originCountryCity,
    pub.summary,
    ...(pub.knownWorks || []),
    ...(pub.family || []),
    ...(pub.socialCircle || []),
    `Personagem vinculado: ${c.name}`,
  ]
    .filter(Boolean)
    .join(' · ');

  upsertSearchDoc(database, {
    docKey,
    userId,
    entityType: 'personality',
    title: displayName,
    subtitle: subtitleParts.join(' · '),
    body,
    storyId: story?.id,
    storyTitle: story?.title,
    storyArchived: Boolean(story?.archived),
    characterId: c.id,
    updatedAt: c.updatedAt || story?.updatedAt || Date.now(),
  });
}

export function reindexUserCharacter(
  database: DatabaseSync,
  userId: string,
  char: Character,
): void {
  const charPrefix = `char:${char.id}:`;
  deleteDocsByPrefix(database, userId, charPrefix);

  upsertSearchDoc(database, {
    docKey: `${charPrefix}main`,
    userId,
    entityType: 'character',
    title: char.nickname ? `${char.name} (${char.nickname})` : char.name,
    subtitle: [char.universe || char.category, char.age ? `${char.age}` : '']
      .filter(Boolean)
      .join(' · '),
    body: serializeCharacterSearchBody(char),
    characterId: char.id,
    updatedAt: char.updatedAt || Date.now(),
  });

  if (char.referenceMeta?.publicProfile) {
    indexPersonalityFromCharacter(database, userId, char, `${charPrefix}personality`);
  }
}

export function deleteCharacterFromIndex(
  database: DatabaseSync,
  userId: string,
  characterId: string,
): void {
  deleteDocsByPrefix(database, userId, `char:${characterId}:`);
}

export function reindexUserStory(
  database: DatabaseSync,
  userId: string,
  story: Story,
): void {
  const storyPrefix = `story:${story.id}:`;
  deleteDocsByPrefix(database, userId, storyPrefix);

  const participantNames = (story.characters || []).map((c) => c.name).join(', ');
  const storyTags = (story.tags || []).map((t) => `${t.name} ${t.instruction}`).join(' ');
  const simplifiedText = story.simplifiedConfig
    ? [
        story.simplifiedConfig.historiaAnterior,
        story.simplifiedConfig.relacoesEntrePersonagens,
        story.simplifiedConfig.momentoAtual.ondeCadaUmEsta,
        story.simplifiedConfig.momentoAtual.acaoInicial,
      ]
        .filter(Boolean)
        .join(' ')
    : '';

  const storyBody = [
    story.title,
    story.universe,
    story.folder,
    story.writingMode,
    story.synopsis,
    story.startingPoint,
    story.generalStoryConnections,
    story.permanentInstructions,
    participantNames,
    storyTags,
    simplifiedText,
  ]
    .filter(Boolean)
    .join(' · ');

  upsertSearchDoc(database, {
    docKey: `${storyPrefix}main`,
    userId,
    entityType: 'story',
    title: story.title,
    subtitle: [
      story.writingMode,
      story.universe || 'Original',
      story.archived ? 'Arquivada' : 'Ativa',
      `${story.messages?.length || 0} msgs`,
    ]
      .filter(Boolean)
      .join(' · '),
    body: storyBody,
    storyId: story.id,
    storyTitle: story.title,
    storyArchived: Boolean(story.archived),
    updatedAt: story.updatedAt || Date.now(),
  });

  // Index story-scoped characters & their personalities
  for (const ch of story.characters || []) {
    upsertSearchDoc(database, {
      docKey: `${storyPrefix}schar:${ch.id}`,
      userId,
      entityType: 'character',
      title: ch.nickname ? `${ch.name} (${ch.nickname})` : ch.name,
      subtitle: `Em "${story.title}"${story.archived ? ' (Arquivada)' : ''} · ${ch.universe || ch.category}`,
      body: serializeCharacterSearchBody(ch),
      storyId: story.id,
      storyTitle: story.title,
      storyArchived: Boolean(story.archived),
      characterId: ch.id,
      updatedAt: ch.updatedAt || story.updatedAt || Date.now(),
    });

    if (ch.referenceMeta?.publicProfile) {
      indexPersonalityFromCharacter(
        database,
        userId,
        ch,
        `${storyPrefix}spub:${ch.id}`,
        story,
      );
    }
  }

  // Index every message inside the story (active & archived)
  const msgs = story.messages || [];
  msgs.forEach((m, idx) => {
    const content = getActiveMessageContent(m).trim();
    if (!content) return;
    const roleLabel = m.role === 'user' ? 'Autora' : 'ELLY.ia';
    upsertSearchDoc(database, {
      docKey: `${storyPrefix}msg:${m.id}`,
      userId,
      entityType: 'message',
      title: `${story.title} · Mensagem #${idx + 1} (${roleLabel})`,
      subtitle: [
        story.universe || story.writingMode,
        story.archived ? 'História arquivada' : 'História ativa',
      ].join(' · '),
      body: content,
      storyId: story.id,
      storyTitle: story.title,
      storyArchived: Boolean(story.archived),
      messageId: m.id,
      messageIndex: idx,
      updatedAt: m.updatedAt || m.createdAt || story.updatedAt || Date.now(),
    });
  });
}

export function deleteStoryFromIndex(
  database: DatabaseSync,
  userId: string,
  storyId: string,
): void {
  deleteDocsByPrefix(database, userId, `story:${storyId}:`);
  deleteDocsByPrefix(database, userId, `narr:${storyId}:`);
}

export function reindexStoryNarrativeData(
  database: DatabaseSync,
  userId: string,
  storyId: string,
  storyTitle = 'História',
  storyArchived = false,
): void {
  const prefix = `narr:${storyId}:`;
  deleteDocsByPrefix(database, userId, prefix);

  // Guard against :memory: unit tests that only call ensureGlobalSearchSchema
  const hasMemoriesTable = database
    .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='narrative_memories'")
    .get();
  if (hasMemoriesTable) {
    const memRows = database
      .prepare(
        `SELECT id, dimension, character_name, target_character_name, status, in_story_date, source_message_id, content, updated_at
         FROM narrative_memories
         WHERE user_id = ? AND story_id = ? AND deleted_at IS NULL`,
      )
      .all(userId, storyId) as Array<Record<string, unknown>>;

    for (const r of memRows) {
      const involved = [r.character_name, r.target_character_name]
        .filter((x): x is string => typeof x === 'string' && x.trim().length > 0);
      upsertSearchDoc(database, {
        docKey: `${prefix}mem:${String(r.id)}`,
        userId,
        entityType: 'memory',
        title: `${storyTitle} · Memória (${String(r.dimension)})`,
        subtitle: [
          involved.length > 0 ? involved.join(' ↔ ') : 'Geral',
          r.in_story_date ? String(r.in_story_date) : '',
        ]
          .filter(Boolean)
          .join(' · '),
        body: String(r.content || ''),
        storyId,
        storyTitle,
        storyArchived,
        messageId: r.source_message_id ? String(r.source_message_id) : undefined,
        statusTag: (String(r.status || 'confirmada') as NarrativeFactStatus),
        charactersInvolved: involved,
        inStoryDate: r.in_story_date ? String(r.in_story_date) : undefined,
        updatedAt: Number(r.updated_at || Date.now()),
      });
    }
  }

  const hasEvolutionsTable = database
    .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='character_evolutions'")
    .get();
  if (hasEvolutionsTable) {
    const hasEvoDeleted = hasSearchColumn(database, 'character_evolutions', 'deleted_at');
    const hasEvoTarget = hasSearchColumn(database, 'character_evolutions', 'target_character_name');
    const hasEvoEvent = hasSearchColumn(database, 'character_evolutions', 'trigger_event');
    const hasEvoUpdated = hasSearchColumn(database, 'character_evolutions', 'updated_at');
    const evRows = database
      .prepare(
        `SELECT id, character_id, character_name, message_id, dimension, previous_state, new_state,
                trigger_reason, status, in_story_date, created_at
                ${hasEvoTarget ? ', target_character_name' : ''}
                ${hasEvoEvent ? ', trigger_event, scene_reference' : ''}
                ${hasEvoUpdated ? ', updated_at' : ''}
         FROM character_evolutions
         WHERE user_id = ? AND story_id = ? ${hasEvoDeleted ? 'AND deleted_at IS NULL' : ''}`,
      )
      .all(userId, storyId) as Array<Record<string, unknown>>;

    const hasHistoryTable = database
      .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='character_evolution_history'")
      .get();

    for (const r of evRows) {
      const charName = String(r.character_name || '');
      const targetName = r.target_character_name ? String(r.target_character_name) : '';
      const involved = [charName, targetName].filter(Boolean);
      const historySnippets: string[] = [];
      if (hasHistoryTable) {
        const hRows = database
          .prepare(
            `SELECT new_state, trigger_reason, trigger_event, new_value
             FROM character_evolution_history
             WHERE user_id = ? AND evolution_id = ?
             ORDER BY created_at ASC`,
          )
          .all(userId, String(r.id)) as Array<Record<string, unknown>>;
        for (const h of hRows) {
          const val = h.new_value !== null && h.new_value !== undefined ? `(${Number(h.new_value)}/100)` : '';
          historySnippets.push(
            [String(h.new_state || ''), val, h.trigger_reason ? String(h.trigger_reason) : '', h.trigger_event ? String(h.trigger_event) : '']
              .filter(Boolean)
              .join(' '),
          );
        }
      }
      upsertSearchDoc(database, {
        docKey: `${prefix}evo:${String(r.id)}`,
        userId,
        entityType: 'event',
        title: `${charName}${targetName ? ` → ${targetName}` : ''} · Evolução (${String(r.dimension)})`,
        subtitle: `${storyTitle}${r.in_story_date ? ` · ${String(r.in_story_date)}` : ''}`,
        body: [
          r.previous_state ? `Antes: ${String(r.previous_state)}` : '',
          `Agora: ${String(r.new_state || '')}`,
          r.trigger_reason ? `Motivo: ${String(r.trigger_reason)}` : '',
          r.trigger_event ? `Acontecimento: ${String(r.trigger_event)}` : '',
          r.scene_reference ? `Cena: ${String(r.scene_reference)}` : '',
          historySnippets.length > 1 ? `Histórico: ${historySnippets.join(' -> ')}` : '',
        ]
          .filter(Boolean)
          .join(' · '),
        storyId,
        storyTitle,
        storyArchived,
        messageId: r.message_id ? String(r.message_id) : undefined,
        characterId: r.character_id ? String(r.character_id) : undefined,
        statusTag: (String(r.status || 'confirmada') as NarrativeFactStatus),
        charactersInvolved: involved,
        inStoryDate: r.in_story_date ? String(r.in_story_date) : undefined,
        updatedAt: Number(r.updated_at || r.created_at || Date.now()),
      });
    }
  }

  const hasSceneTable = database
    .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='scene_panels'")
    .get();
  if (hasSceneTable) {
    const spRow = database
      .prepare('SELECT data_json, updated_at FROM scene_panels WHERE user_id = ? AND story_id = ?')
      .get(userId, storyId) as { data_json: string; updated_at: number } | undefined;
    if (spRow?.data_json) {
      try {
        const sp = JSON.parse(spRow.data_json) as ScenePanelState;
        const present = sp.presentCharacters || [];
        upsertSearchDoc(database, {
          docKey: `${prefix}scene`,
          userId,
          entityType: 'scene',
          title: `${storyTitle} · Cena atual (${sp.location || 'Local'})`,
          subtitle: [
            present.length > 0 ? `Presentes: ${present.join(', ')}` : '',
            sp.inStoryDate || '',
          ]
            .filter(Boolean)
            .join(' · '),
          body: [
            sp.location,
            sp.climate,
            sp.currentSceneSummary,
            ...(sp.pendingEvents || []),
            ...(sp.previousScenes || []),
          ]
            .filter(Boolean)
            .join(' · '),
          storyId,
          storyTitle,
          storyArchived,
          statusTag: 'confirmada',
          charactersInvolved: present,
          inStoryDate: sp.inStoryDate,
          updatedAt: Number(spRow.updated_at || Date.now()),
        });
      } catch {
        // ignore
      }
    }
  }
}

export function backfillAllSearchIndexes(database: DatabaseSync): void {
  ensureGlobalSearchSchema(database);

  const hasStoryDeleted = hasSearchColumn(database, 'stories', 'deleted_at');
  const storyRows = database
    .prepare(
      hasStoryDeleted
        ? 'SELECT user_id, data_json FROM stories WHERE deleted_at IS NULL'
        : 'SELECT user_id, data_json FROM stories',
    )
    .all() as Array<{ user_id: string; data_json: string }>;
  for (const row of storyRows) {
    try {
      const story = JSON.parse(row.data_json) as Story;
      reindexUserStory(database, row.user_id, story);
      reindexStoryNarrativeData(database, row.user_id, story.id, story.title, Boolean(story.archived));
    } catch {
      // Skip malformed row gracefully
    }
  }

  const hasCharDeleted = hasSearchColumn(database, 'characters', 'deleted_at');
  const charRows = database
    .prepare(
      hasCharDeleted
        ? 'SELECT user_id, data_json FROM characters WHERE deleted_at IS NULL'
        : 'SELECT user_id, data_json FROM characters',
    )
    .all() as Array<{ user_id: string; data_json: string }>;
  for (const row of charRows) {
    try {
      const char = JSON.parse(row.data_json) as Character;
      reindexUserCharacter(database, row.user_id, char);
    } catch {
      // Skip malformed row gracefully
    }
  }
}

const PORTUGUESE_QUESTION_STOPWORDS = new Set([
  'quando', 'quem', 'como', 'onde', 'qual', 'quais', 'porque', 'por', 'que',
  'para', 'com', 'sem', 'sobre', 'uma', 'uns', 'umas', 'dos', 'das', 'nos',
  'nas', 'pelo', 'pela', 'pelos', 'pelas', 'de', 'da', 'do', 'em', 'no', 'na',
  'se', 'ao', 'aos', 'a', 'o', 'e', 'ou',
]);

export function tokenizeSearchQuery(rawQuery: string): string[] {
  const all = rawQuery
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .map((t) => t.trim())
    .filter((t) => t.length >= 1);

  if (all.length <= 1) return all;
  const meaningful = all.filter((t) => !PORTUGUESE_QUESTION_STOPWORDS.has(t));
  return meaningful.length > 0 ? meaningful : all;
}

export function buildFtsMatchQuery(rawQuery: string, operator: 'AND' | 'OR' = 'AND'): string {
  const tokens = tokenizeSearchQuery(rawQuery);
  if (tokens.length === 0) return '';
  return tokens.map((t) => `"${t.replace(/"/g, '')}"*`).join(` ${operator} `);
}

export function buildExcerptSnippet(body: string, rawQuery: string, maxLen = 170): string {
  const clean = (body || '').replace(/\s+/g, ' ').trim();
  if (!clean) return '';
  if (clean.length <= maxLen) return clean;

  const lowerBody = clean
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  const terms = tokenizeSearchQuery(rawQuery);

  let matchPos = -1;
  for (const term of terms) {
    const pos = lowerBody.indexOf(term);
    if (pos !== -1) {
      matchPos = pos;
      break;
    }
  }

  if (matchPos === -1) {
    return `${clean.slice(0, maxLen).trim()}...`;
  }

  const start = Math.max(0, matchPos - Math.floor(maxLen / 3));
  const end = Math.min(clean.length, start + maxLen);
  const prefix = start > 0 ? '...' : '';
  const suffix = end < clean.length ? '...' : '';
  return `${prefix}${clean.slice(start, end).trim()}${suffix}`;
}

export function queryGlobalSearch(
  database: DatabaseSync,
  userId: string,
  options: {
    query: string;
    type?: GlobalSearchEntityType;
    sort?: 'relevance' | 'date';
    limit?: number;
    offset?: number;
  },
): GlobalSearchResponse {
  const cleanQuery = (options.query || '').trim();
  const type = options.type || 'all';
  const sort = options.sort === 'date' ? 'date' : 'relevance';
  const limit = Math.max(1, Math.min(50, options.limit ?? 20));
  const offset = Math.max(0, options.offset ?? 0);

  if (!cleanQuery) {
    return { query: '', results: [], total: 0, hasMore: false };
  }

  const strictFtsQuery = buildFtsMatchQuery(cleanQuery, 'AND');
  if (!strictFtsQuery) {
    return { query: cleanQuery, results: [], total: 0, hasMore: false };
  }

  const typeFilterSql = type !== 'all' ? 'AND si.entity_type = ?' : '';
  const orderSql =
    sort === 'date'
      ? 'ORDER BY si.updated_at DESC, rank ASC'
      : 'ORDER BY rank ASC, si.updated_at DESC';

  const runSearch = (ftsQuery: string) => {
    const baseParams: Array<string | number> = [ftsQuery, userId];
    if (type !== 'all') baseParams.push(type);

    const countRow = database
      .prepare(
        `SELECT COUNT(*) AS total
         FROM search_fts f
         JOIN search_items si ON si.doc_key = f.doc_key
         WHERE f.search_fts MATCH ? AND si.user_id = ? ${typeFilterSql}`,
      )
      .get(...baseParams) as { total: number } | undefined;

    const total = Number(countRow?.total || 0);
    if (total === 0) return { total: 0, rows: [] };

    const rows = database
      .prepare(
        `SELECT
           si.doc_key,
           si.entity_type,
           si.title,
           si.subtitle,
           si.body,
           si.story_id,
           si.story_title,
           si.story_archived,
           si.message_id,
           si.message_index,
           si.character_id,
           si.status_tag,
           si.characters_json,
           si.in_story_date,
           si.updated_at,
           bm25(search_fts, 4.0, 2.0, 1.0) AS rank
         FROM search_fts f
         JOIN search_items si ON si.doc_key = f.doc_key
         WHERE f.search_fts MATCH ? AND si.user_id = ? ${typeFilterSql}
         ${orderSql}
         LIMIT ? OFFSET ?`,
      )
      .all(...baseParams, limit, offset) as Array<{
      doc_key: string;
      entity_type: Exclude<GlobalSearchEntityType, 'all'>;
      title: string;
      subtitle: string;
      body: string;
      story_id: string | null;
      story_title: string | null;
      story_archived: number;
      message_id: string | null;
      message_index: number | null;
      character_id: string | null;
      status_tag: NarrativeFactStatus | null;
      characters_json: string | null;
      in_story_date: string | null;
      updated_at: number;
      rank: number;
    }>;

    return { total, rows };
  };

  let { total, rows } = runSearch(strictFtsQuery);
  if (total === 0) {
    const tokens = tokenizeSearchQuery(cleanQuery);
    if (tokens.length > 1) {
      const relaxedQuery = buildFtsMatchQuery(cleanQuery, 'OR');
      if (relaxedQuery && relaxedQuery !== strictFtsQuery) {
        ({ total, rows } = runSearch(relaxedQuery));
      }
    }
  }

  const results: GlobalSearchResult[] = rows.map((r) => {
    let charactersInvolved: string[] | undefined;
    if (r.characters_json) {
      try {
        charactersInvolved = JSON.parse(r.characters_json) as string[];
      } catch {
        // ignore
      }
    }
    return {
      id: r.doc_key,
      entityType: r.entity_type,
      title: r.title,
      subtitle: r.subtitle,
      snippet: buildExcerptSnippet(r.body, cleanQuery),
      storyId: r.story_id || undefined,
      storyTitle: r.story_title || undefined,
      storyArchived: r.story_archived === 1,
      messageId: r.message_id || undefined,
      messageIndex: r.message_index !== null ? r.message_index : undefined,
      characterId: r.character_id || undefined,
      statusTag: r.status_tag || undefined,
      charactersInvolved,
      inStoryDate: r.in_story_date || undefined,
      updatedAt: r.updated_at,
      score: r.rank,
    };
  });

  return {
    query: cleanQuery,
    results,
    total,
    hasMore: offset + results.length < total,
  };
}
