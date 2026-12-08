import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { checkpointDatabase, migrateSchema } from '../server/db';
import { ensureGlobalSearchSchema } from '../server/globalSearch';
import { isTransientUpstreamError } from '../server/aiProviders';
import {
  buildCompactExtractionTranscript,
  getScenePanel,
  listCharacterEvolutions,
  listNarrativeMemories,
  preferFastExtractionCandidates,
} from '../server/memoryExtractor';
import {
  buildFullSyncSnapshot,
  rehydrateWorkspaceFromDevice,
} from '../server/publishSync';
import { saveCharacterSafe, saveStorySafe, softDeleteStory } from '../server/storageSafety';
import { DEFAULT_USER_PROFILE } from '../src/data/presets';
import { Character, CharacterEvolutionEntry, ScenePanelState, Story } from '../src/types/elly';
import { buildNarrativeEnginePromptBlocks } from '../src/utils/narrativeEngine';
import { buildStorySystemPrompt } from '../src/utils/promptBuilder';
import {
  DeviceRehydrationPayload,
  mergeDevicePayloads,
} from '../src/utils/publishVault';
import { mergeCharacterConflict, mergeStoryConflict } from '../src/utils/storyMerge';

function createTempDb(): { db: DatabaseSync; dir: string; dbPath: string; backupsDir: string } {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'elly-publish-sync-'));
  const dbPath = path.join(dir, 'test.sqlite');
  const backupsDir = path.join(dir, 'backups');
  fs.mkdirSync(backupsDir, { recursive: true });
  const db = new DatabaseSync(dbPath);
  migrateSchema(db);
  ensureGlobalSearchSchema(db);
  db.prepare(
    'INSERT INTO users (id, email, name, password_hash, profile_json, created_at) VALUES (?, ?, ?, ?, ?, ?)',
  ).run('user-owner', 'anaportoo.silva@gmail.com', 'Ana', 'hash', '{}', Date.now());
  return { db, dir, dbPath, backupsDir };
}

function makeStory(overrides: Partial<Story> = {}): Story {
  const now = overrides.updatedAt ?? Date.now();
  return {
    id: overrides.id ?? 'story-1',
    kind: 'story',
    title: 'Noite em Seul',
    universe: 'Realista',
    folder: 'Favoritas',
    synopsis: 'Encontro inesperado no terraço.',
    writingMode: 'RPG',
    canonSystem: 'Livre',
    startingPoint: 'Terraço sob chuva',
    userCharacter: 'Ana',
    permanentInstructions: 'Manter continuidade.',
    essentialRules: 'Nunca controlar Ana.',
    responseSize: 'media',
    perspective: 'terceira',
    narrativeStyle: 'Cinematográfico',
    intensity: 2,
    creativeFreedom: 'madura',
    isAdult20: false,
    contentWarnings: '',
    provider: 'gemini',
    model: 'gemini-3.8-flash',
    useDefaultKey: false,
    creativity: 0.8,
    maxTokensLimit: 0,
    detailLevel: 'profundo',
    narratorColor: '#C084FC',
    tags: [],
    characters: [],
    memories: [],
    generalFiles: [],
    messages: [],
    chatMode: 'geral',
    chatCustomInstruction: '',
    chatAmigo: false,
    archived: false,
    favorite: false,
    version: 1,
    createdAt: overrides.createdAt ?? now - 5000,
    updatedAt: now,
    ...overrides,
  };
}

function makeCharacter(overrides: Partial<Character> = {}): Character {
  const now = overrides.updatedAt ?? Date.now();
  return {
    id: overrides.id ?? 'char-1',
    name: 'Jungkook',
    age: '27',
    universe: 'Realista',
    category: 'Fandom',
    favorite: true,
    nickname: 'JK',
    characteristics: 'Atencioso e intenso',
    personality: 'Reservado e protetor',
    physicalDescription: 'Cabelos escuros',
    behaviors: 'Observa antes de agir',
    history: 'Cresceu em Busan',
    abilities: 'Música e foco',
    limits: 'Não aceita mentiras',
    relationships: 'Ana',
    secrets: 'Guarda a carta antiga',
    speechStyle: 'Direto e gentil',
    likes: 'Chuva',
    dislikes: 'Falsidade',
    additionalInfo: '',
    relevantConditions: '',
    vicesAndHabits: '',
    objectivesAndMotivations: 'Proteger Ana',
    customPrompt: '',
    exclusiveInstructions: '',
    color: '#A855F7',
    tags: [],
    attachments: [],
    version: 1,
    updatedAt: now,
    ...overrides,
  };
}

test('mergeDevicePayloads unifies legacy snapshots, narrative caches, and publish vault across userId changes', () => {
  const t1 = 1_700_000_000_000;
  const legacyLocalStorage: Partial<DeviceRehydrationPayload> = {
    userEmail: 'anaportoo.silva@gmail.com',
    stories: [
      makeStory({
        id: 'story-a',
        title: 'História A',
        messages: [{ id: 'm1', role: 'user', content: 'Oi', createdAt: t1 }],
        updatedAt: t1,
      }),
    ],
    generalFiles: [
      {
        id: 'file-1',
        name: 'lore.txt',
        mimeType: 'text/plain',
        size: 120,
        textContent: 'Lore base',
        defaultActive: true,
        createdAt: t1,
      },
    ],
    updatedAt: t1,
  };

  const legacyIdbWithFullDataUrl: Partial<DeviceRehydrationPayload> = {
    userEmail: 'anaportoo.silva@gmail.com',
    stories: [
      makeStory({
        id: 'story-a',
        title: 'História A',
        messages: [
          { id: 'm1', role: 'user', content: 'Oi', createdAt: t1 },
          { id: 'm2', role: 'assistant', content: 'Ele sorri.', createdAt: t1 + 1000 },
        ],
        updatedAt: t1 + 1000,
      }),
      makeStory({
        id: 'story-deleted',
        title: 'Removida',
        updatedAt: t1,
      }),
    ],
    generalFiles: [
      {
        id: 'file-1',
        name: 'lore.txt',
        mimeType: 'text/plain',
        size: 120,
        dataUrl: 'data:text/plain;base64,TG9yZQ==',
        textContent: 'Lore base',
        defaultActive: true,
        createdAt: t1,
      },
    ],
    updatedAt: t1 + 1000,
  };

  const legacyNarrativeCache: Partial<DeviceRehydrationPayload> = {
    characterEvolutions: [
      {
        id: 'evo-1',
        storyId: 'story-a',
        characterName: 'Jungkook',
        targetCharacterName: 'Ana',
        dimension: 'confianca',
        newState: 'Confiança alta',
        trustScore: 80,
        status: 'confirmada',
        createdAt: t1,
        updatedAt: t1,
        history: [
          {
            id: 'h1',
            evolutionId: 'evo-1',
            newValue: 80,
            newState: 'Confiança alta',
            source: 'manual',
            status: 'confirmada',
            createdAt: t1,
          },
        ],
      },
    ],
    updatedAt: t1 + 1500,
  };

  const vaultSource: Partial<DeviceRehydrationPayload> = {
    userEmail: 'anaportoo.silva@gmail.com',
    characterEvolutions: [
      {
        id: 'evo-1',
        storyId: 'story-a',
        characterName: 'Jungkook',
        targetCharacterName: 'Ana',
        dimension: 'confianca',
        newState: 'Desconfiado após o segredo',
        trustScore: 10,
        status: 'confirmada',
        createdAt: t1,
        updatedAt: t1 + 2000,
        history: [
          {
            id: 'h2',
            evolutionId: 'evo-1',
            previousValue: 80,
            newValue: 10,
            previousState: 'Confiança alta',
            newState: 'Desconfiado após o segredo',
            source: 'ai',
            status: 'confirmada',
            createdAt: t1 + 2000,
          },
        ],
      },
    ],
    tombstones: {
      stories: { 'story-deleted': t1 + 5000 },
      characters: {},
    },
    updatedAt: t1 + 2000,
  };

  const merged = mergeDevicePayloads(
    [legacyLocalStorage, legacyIdbWithFullDataUrl, legacyNarrativeCache, vaultSource],
    'anaportoo.silva@gmail.com',
  );

  assert.equal(merged.stories.length, 1);
  assert.equal(merged.stories[0].id, 'story-a');
  assert.equal(merged.stories[0].messages.length, 2);
  assert.equal(merged.generalFiles[0].dataUrl, 'data:text/plain;base64,TG9yZQ==');
  assert.equal(merged.characterEvolutions.length, 1);
  assert.equal(merged.characterEvolutions[0].trustScore, 10);
  assert.equal(merged.characterEvolutions[0].history?.length, 2);
});

test('rehydrateWorkspaceFromDevice restores complete work into a fresh post-publish SQLite container', () => {
  const { db, dir, backupsDir } = createTempDb();
  try {
    const t0 = Date.now() - 10_000;
    const evolution: CharacterEvolutionEntry = {
      id: 'evo-jk-ana',
      storyId: 'story-post-publish',
      characterName: 'Jungkook',
      targetCharacterName: 'Ana',
      dimension: 'confianca',
      aspectLabel: 'Confiança',
      previousState: 'Confiança quebrada',
      newState: 'Reconstruindo confiança aos poucos',
      trustScore: 35,
      triggerEvent: 'Conversa honesta na varanda',
      status: 'confirmada',
      createdAt: t0,
      updatedAt: t0 + 3000,
      history: [
        {
          id: 'h-80',
          evolutionId: 'evo-jk-ana',
          newValue: 80,
          newState: 'Confiança plena',
          source: 'manual',
          status: 'confirmada',
          createdAt: t0,
        },
        {
          id: 'h-10',
          evolutionId: 'evo-jk-ana',
          previousValue: 80,
          newValue: 10,
          previousState: 'Confiança plena',
          newState: 'Confiança quebrada',
          triggerEvent: 'Descobriu a mentira',
          source: 'ai',
          status: 'confirmada',
          createdAt: t0 + 1500,
        },
        {
          id: 'h-35',
          evolutionId: 'evo-jk-ana',
          previousValue: 10,
          newValue: 35,
          previousState: 'Confiança quebrada',
          newState: 'Reconstruindo confiança aos poucos',
          triggerEvent: 'Conversa honesta na varanda',
          source: 'manual',
          status: 'confirmada',
          createdAt: t0 + 3000,
        },
      ],
    };

    const payload: DeviceRehydrationPayload = {
      userEmail: 'anaportoo.silva@gmail.com',
      stories: [
        makeStory({
          id: 'story-post-publish',
          title: 'História Salva no iPhone',
          messages: [
            { id: 'msg-1', role: 'user', content: 'A porta se abre devagar.', createdAt: t0 },
            { id: 'msg-2', role: 'assistant', content: 'Jungkook ergue o olhar.', createdAt: t0 + 500 },
          ],
          updatedAt: t0 + 3000,
        }),
      ],
      characters: [makeCharacter({ id: 'char-jk', name: 'Jungkook', updatedAt: t0 + 2000 })],
      globalMemories: [{ id: 'gm-1', content: 'Ana prefere narrativas cinematográficas.', createdAt: t0 }],
      generalFiles: [
        {
          id: 'gf-1',
          name: 'mapa.txt',
          mimeType: 'text/plain',
          size: 40,
          textContent: 'Mapa de Seul',
          defaultActive: true,
          createdAt: t0,
        },
      ],
      narrativeMemories: [
        {
          id: 'nm-1',
          storyId: 'story-post-publish',
          dimension: 'conhecimento',
          characterName: 'Jungkook',
          witnesses: ['Jungkook', 'Ana'],
          excludedCharacters: ['Taehyung'],
          knowledgePolarity: 'sabe',
          importance: 'critica',
          status: 'confirmada',
          pinned: true,
          content: 'Jungkook descobriu a carta escondida no piano.',
          tags: ['segredo'],
          version: 1,
          createdAt: t0 + 1000,
          updatedAt: t0 + 1000,
        },
      ],
      scenePanels: [
        {
          storyId: 'story-post-publish',
          state: {
            location: 'Varanda sob chuva fina',
            inStoryTime: '23:15 — Sábado',
            climate: 'Chuva fina e tensão contida',
            currentSceneSummary: 'Conversa na varanda após o segredo da carta.',
            previousScenes: [],
            presentCharacters: ['Ana', 'Jungkook'],
            absentCharacters: ['Taehyung'],
            characterStatuses: [],
            activeRelationships: ['Ana & Jungkook: reconstruindo confiança'],
            pendingEvents: ['Decidir o que fazer com a carta'],
            confirmedFields: { location: 'confirmada' },
            updatedAt: t0 + 3000,
          },
          updatedAt: t0 + 3000,
        },
      ],
      characterEvolutions: [evolution],
      updatedAt: t0 + 3000,
    };

    const summary = rehydrateWorkspaceFromDevice(db, 'user-owner', payload, { backupsDir });
    assert.equal(summary.changed, true);
    assert.equal(summary.storiesMerged, 1);
    assert.equal(summary.charactersMerged, 1);
    assert.equal(summary.memoriesMerged, 1);
    assert.equal(summary.evolutionsMerged, 1);
    assert.equal(summary.scenePanelsMerged, 1);
    assert.equal(summary.filesMerged, 1);
    assert.equal(summary.globalMemoriesMerged, 1);

    // Verify restored data in SQLite
    const evos = listCharacterEvolutions(db, 'user-owner', 'story-post-publish');
    assert.equal(evos.length, 1);
    assert.equal(evos[0].trustScore, 35);
    assert.equal(evos[0].history?.length, 3);
    assert.deepEqual(
      evos[0].history?.map((h) => h.newValue),
      [80, 10, 35],
    );

    const mems = listNarrativeMemories(db, 'user-owner', 'story-post-publish');
    assert.equal(mems.length, 1);
    assert.deepEqual(mems[0].witnesses, ['Jungkook', 'Ana']);
    assert.deepEqual(mems[0].excludedCharacters, ['Taehyung']);

    const scene = getScenePanel(db, 'user-owner', payload.stories[0]);
    assert.equal(scene.location, 'Varanda sob chuva fina');

    // Idempotency: second rehydration with same payload makes 0 changes and 0 duplicates
    const secondSummary = rehydrateWorkspaceFromDevice(db, 'user-owner', payload, { backupsDir });
    assert.equal(secondSummary.changed, false);
    assert.equal(listCharacterEvolutions(db, 'user-owner', 'story-post-publish').length, 1);
    assert.equal(listCharacterEvolutions(db, 'user-owner', 'story-post-publish')[0].history?.length, 3);

    // Full snapshot export matches restored data
    const snap = buildFullSyncSnapshot(db, 'user-owner');
    assert.equal(snap.stories.length, 1);
    assert.equal(snap.characterEvolutions?.length, 1);
    assert.equal(snap.characterEvolutions?.[0].history?.length, 3);
  } finally {
    db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('rehydrateWorkspaceFromDevice performs non-destructive bidirectional message merge and respects deletions', () => {
  const { db, dir, backupsDir } = createTempDb();
  try {
    const t0 = Date.now() - 20_000;
    // Server has story-shared with messages A + B, and story-trashed soft-deleted
    saveStorySafe(
      db,
      'user-owner',
      makeStory({
        id: 'story-shared',
        messages: [
          { id: 'mA', role: 'user', content: 'Mensagem A', createdAt: t0 },
          { id: 'mB', role: 'assistant', content: 'Mensagem B (servidor)', createdAt: t0 + 1000 },
        ],
        updatedAt: t0 + 1000,
      }),
    );
    saveStorySafe(
      db,
      'user-owner',
      makeStory({
        id: 'story-trashed',
        title: 'Excluída no servidor',
        updatedAt: t0,
      }),
    );
    softDeleteStory(db, 'user-owner', 'story-trashed');

    // Device has story-shared with messages A + C, plus old copy of story-trashed, plus tombstoned story-local-del
    const summary = rehydrateWorkspaceFromDevice(
      db,
      'user-owner',
      {
        stories: [
          makeStory({
            id: 'story-shared',
            messages: [
              { id: 'mA', role: 'user', content: 'Mensagem A', createdAt: t0 },
              { id: 'mC', role: 'user', content: 'Mensagem C (iPhone)', createdAt: t0 + 2000 },
            ],
            updatedAt: t0 + 2000,
          }),
          makeStory({
            id: 'story-trashed',
            title: 'Excluída no servidor',
            updatedAt: t0,
          }),
          makeStory({
            id: 'story-local-del',
            title: 'Excluída localmente',
            updatedAt: t0,
          }),
        ],
        tombstones: {
          stories: { 'story-local-del': t0 + 5000 },
          characters: {},
        },
        updatedAt: t0 + 5000,
      },
      { backupsDir },
    );

    assert.equal(summary.storiesMerged, 1);
    const snap = buildFullSyncSnapshot(db, 'user-owner');
    assert.equal(snap.stories.length, 1);
    assert.equal(snap.stories[0].id, 'story-shared');
    assert.deepEqual(
      snap.stories[0].messages.map((m) => m.id),
      ['mA', 'mB', 'mC'],
    );
  } finally {
    db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('checkpointDatabase flushes WAL cleanly with intact SQLite database', () => {
  const { db, dir } = createTempDb();
  try {
    saveStorySafe(db, 'user-owner', makeStory({ id: 'story-wal-check', title: 'Checkpoint OK' }));
    checkpointDatabase(db);
    const integrity = db.prepare('PRAGMA integrity_check').get() as { integrity_check: string };
    assert.equal(integrity.integrity_check, 'ok');
  } finally {
    db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('rehydrateWorkspaceFromDevice merges character tags/fields even when deviceUpdated <= serverUpdatedAt', () => {
  const { db, dir, backupsDir } = createTempDb();
  try {
    const t0 = Date.now() - 10_000;
    saveCharacterSafe(
      db,
      'user-owner',
      makeCharacter({
        id: 'char-merge',
        name: 'Jungkook',
        personality: 'Personalidade mais recente do servidor',
        tags: [{ id: 't-srv', name: 'Foco', instruction: 'Manter foco', active: true, order: 0 }],
        updatedAt: t0 + 5000,
      }),
    );

    const summary = rehydrateWorkspaceFromDevice(
      db,
      'user-owner',
      {
        characters: [
          makeCharacter({
            id: 'char-merge',
            name: 'Jungkook',
            personality: 'Personalidade antiga',
            tags: [{ id: 't-dev', name: 'Ciúme sutil', instruction: 'Mostrar tensão sutil', active: true, order: 1 }],
            updatedAt: t0 + 1000,
          }),
        ],
        updatedAt: t0 + 5000,
      },
      { backupsDir },
    );

    assert.equal(summary.charactersMerged, 1);
    const snap = buildFullSyncSnapshot(db, 'user-owner');
    assert.equal(snap.characters.length, 1);
    assert.equal(snap.characters[0].personality, 'Personalidade mais recente do servidor');
    const tagIds = (snap.characters[0].tags || []).map((t) => t.id).sort();
    assert.deepEqual(tagIds, ['t-dev', 't-srv']);
  } finally {
    db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('rehydrateWorkspaceFromDevice deduplicates narrativeMemories by content, preserves pinned, and ignores soft-deleted globalMemories', () => {
  const { db, dir, backupsDir } = createTempDb();
  try {
    const t0 = Date.now() - 10_000;
    saveStorySafe(db, 'user-owner', makeStory({ id: 'story-dedup', updatedAt: t0 }));

    // Insert a soft-deleted global memory with identical text
    db.prepare(
      'INSERT INTO global_memories (id, user_id, content, deleted_at, created_at) VALUES (?, ?, ?, ?, ?)',
    ).run('gm-old-deleted', 'user-owner', 'Ana gosta de finais emocionantes.', t0 - 1000, t0 - 2000);

    // First rehydration inserts pinned memory + restores active global memory
    const first = rehydrateWorkspaceFromDevice(
      db,
      'user-owner',
      {
        globalMemories: [{ id: 'gm-active', content: 'Ana gosta de finais emocionantes.', createdAt: t0 }],
        narrativeMemories: [
          {
            id: 'nm-pinned',
            storyId: 'story-dedup',
            dimension: 'geral',
            importance: 'alta',
            status: 'confirmada',
            pinned: true,
            content: 'O anel ficou guardado no cofre do estúdio.',
            tags: ['objeto'],
            version: 1,
            createdAt: t0,
            updatedAt: t0,
          },
        ],
        updatedAt: t0,
      },
      { backupsDir },
    );
    assert.equal(first.globalMemoriesMerged, 1);
    assert.equal(first.memoriesMerged, 1);

    // Second rehydration tries to insert duplicate content with a different ID AND updates nm-pinned with pinned: false
    rehydrateWorkspaceFromDevice(
      db,
      'user-owner',
      {
        narrativeMemories: [
          {
            id: 'nm-duplicate-other-id',
            storyId: 'story-dedup',
            dimension: 'geral',
            importance: 'media',
            status: 'confirmada',
            pinned: false,
            content: '  o anel ficou guardado no cofre do estúdio.  ',
            tags: [],
            version: 1,
            createdAt: t0 + 1000,
            updatedAt: t0 + 1000,
          },
          {
            id: 'nm-pinned',
            storyId: 'story-dedup',
            dimension: 'geral',
            importance: 'critica',
            status: 'confirmada',
            pinned: false,
            content: 'O anel ficou guardado no cofre do estúdio (detalhe atualizado).',
            tags: ['objeto'],
            version: 1,
            createdAt: t0,
            updatedAt: t0 + 2000,
          },
        ],
        updatedAt: t0 + 2000,
      },
      { backupsDir },
    );

    const mems = listNarrativeMemories(db, 'user-owner', 'story-dedup');
    assert.equal(mems.length, 1);
    assert.equal(mems[0].id, 'nm-pinned');
    assert.equal(mems[0].pinned, true);
    assert.equal(mems[0].content, 'O anel ficou guardado no cofre do estúdio (detalhe atualizado).');
  } finally {
    db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('mergeStoryConflict keeps newest memory per ID and sorts chronologically without dropping items', () => {
  const t0 = 1_700_000_000_000;
  const serverStory = makeStory({
    id: 'story-mem-merge',
    memories: [
      { id: 'm1', category: 'acontecimento', content: 'Versão mais nova no servidor', createdAt: t0 + 5000 },
      { id: 'm-srv', category: 'segredo', content: 'Segredo do servidor', createdAt: t0 + 1000 },
    ],
  });
  const localStory = makeStory({
    id: 'story-mem-merge',
    memories: [
      { id: 'm1', category: 'acontecimento', content: 'Versão antiga local', createdAt: t0 + 2000 },
      { id: 'm-loc', category: 'promessa', content: 'Promessa local', createdAt: t0 + 3000 },
    ],
  });

  const merged = mergeStoryConflict(localStory, serverStory);
  assert.deepEqual(
    merged.memories.map((m) => m.id),
    ['m-srv', 'm-loc', 'm1'],
  );
  assert.equal(merged.memories.find((m) => m.id === 'm1')?.content, 'Versão mais nova no servidor');
});

test('narrative extraction compacts huge turns, prefers fast Gemini flash models, and flags 504 DEADLINE_EXCEEDED as transient', () => {
  const hugeMsg = `INICIO_CENA ${'a'.repeat(5000)} FIM_CENA`;
  const transcript = buildCompactExtractionTranscript(
    [
      { id: 'm1', role: 'user', content: hugeMsg, createdAt: 1000 },
      { id: 'm2', role: 'assistant', content: 'Resposta curta', createdAt: 2000 },
    ],
    4,
    2600,
    8500,
  );
  assert.ok(transcript.includes('INICIO_CENA'));
  assert.ok(transcript.includes('FIM_CENA'));
  assert.ok(transcript.length <= 8500);

  const prioritized = preferFastExtractionCandidates([
    { provider: 'gemini', model: 'gemini-4-hydrogen', apiKey: 'k1' },
    { provider: 'gemini', model: 'gemini-3.1-flash-lite', apiKey: 'k2' },
    { provider: 'openrouter', model: 'deepseek/deepseek-chat', apiKey: 'k3' },
  ]);
  assert.equal(prioritized[0].model, 'gemini-3.8-flash');
  assert.equal(prioritized[1].model, 'gemini-3.1-flash-lite');
  assert.equal(prioritized[2].model, 'deepseek/deepseek-chat');

  const deadlineErr = new Error(
    '{"error":{"code":504,"message":"Deadline expired before operation could complete.","status":"DEADLINE_EXCEEDED"}}',
  );
  assert.equal(isTransientUpstreamError(deadlineErr), true);
  assert.equal(isTransientUpstreamError(new Error('401 API_KEY_INVALID')), false);
});

test('character workAndCareer and wealthAndAssets are injected into AI prompt and preserved on conflict merge', () => {
  const charA = makeCharacter({
    id: 'char-work-wealth',
    name: 'Jeon Jungkook',
    workAndCareer: 'Cantor internacional, produtor musical e diretor criativo',
    wealthAndAssets: 'Patrimônio bilionário, cobertura em Itaewon e frota de carros esportivos',
    updatedAt: 5000,
  });
  const story = makeStory({
    id: 'story-work-wealth',
    characters: [charA],
  });

  const prompt = buildStorySystemPrompt({
    story,
    profile: DEFAULT_USER_PROFILE,
    globalMemories: [],
  });
  assert.ok(prompt.includes('Trabalho e carreira: Cantor internacional, produtor musical e diretor criativo'));
  assert.ok(prompt.includes('Riqueza e patrimônio: Patrimônio bilionário, cobertura em Itaewon e frota de carros esportivos'));

  const olderChar = makeCharacter({
    id: 'char-work-wealth',
    name: 'Jeon Jungkook',
    workAndCareer: '',
    wealthAndAssets: '',
    updatedAt: 4000,
  });
  const merged = mergeCharacterConflict(olderChar, charA);
  assert.equal(merged.workAndCareer, charA.workAndCareer);
  assert.equal(merged.wealthAndAssets, charA.wealthAndAssets);
});

test('starting_point scene guides the opening turns without presence barrier and never stays pinned after story progresses', () => {
  const startScene: ScenePanelState = {
    location: 'Cobertura em Gangnam',
    inStoryDate: 'Sexta-feira · Outono',
    climate: 'Chuva fina · Tenso',
    currentSceneSummary: 'Encontro inesperado após anos sem contato.',
    previousScenes: [],
    presentCharacters: [],
    absentCharacters: [],
    characterStatuses: [],
    activeRelationships: ['Tensão não resolvida entre os dois'],
    pendingEvents: ['Ligação misteriosa do empresário'],
    confirmedFields: {},
    sceneMode: 'starting_point',
    appliedAtMessageCount: 0,
    isPinned: false,
    updatedAt: 2000,
  };

  // Opening turn (0 messages): starting scene guides the opening clearly without presence barrier
  const openingStory = makeStory({ id: 'story-start-1', messages: [], scenePanel: startScene });
  const openingBlocks = buildNarrativeEnginePromptBlocks({ story: openingStory, scenePanel: startScene }).join('\n');
  assert.ok(openingBlocks.includes('PONTO DE PARTIDA DA CENA'));
  assert.ok(openingBlocks.includes('NÃO FIXO'));
  assert.ok(openingBlocks.includes('Encontro inesperado após anos sem contato.'));
  assert.ok(openingBlocks.includes('Ligação misteriosa do empresário'));
  assert.ok(!openingBlocks.includes('Personagens AUSENTES'));

  // After story has progressed 6 turns: initial scene summary must NOT remain pinned
  const progressedStory = makeStory({
    id: 'story-start-1',
    messages: Array.from({ length: 6 }, (_, i) => ({
      id: `m-${i}`,
      role: i % 2 === 0 ? 'user' : 'assistant',
      content: `Turno ${i + 1}`,
      createdAt: 1000 + i * 100,
    })),
    scenePanel: startScene,
  });
  const progressedBlocks = buildNarrativeEnginePromptBlocks({
    story: progressedStory,
    scenePanel: startScene,
  }).join('\n');
  assert.ok(!progressedBlocks.includes('Encontro inesperado após anos sem contato.'));
  assert.ok(!progressedBlocks.includes('INVIOLÁVEL'));
  assert.ok(progressedBlocks.includes('Ligação misteriosa do empresário'));
});



