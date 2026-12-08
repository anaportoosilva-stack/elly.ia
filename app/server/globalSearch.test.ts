import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { DEFAULT_STORY_TAGS } from '../src/data/presets';
import { Character, Story } from '../src/types/elly';
import {
  deleteCharacterFromIndex,
  deleteStoryFromIndex,
  ensureGlobalSearchSchema,
  queryGlobalSearch,
  reindexUserCharacter,
  reindexUserStory,
} from './globalSearch';

function makeTestDb() {
  const database = new DatabaseSync(':memory:');
  ensureGlobalSearchSchema(database);
  return database;
}

function makeChar(id: string, name: string, isCelebrity = false): Character {
  return {
    id,
    name,
    age: '28',
    universe: 'Seoul Shadows',
    category: 'OC',
    favorite: false,
    nickname: isCelebrity ? 'IU' : 'Lyn',
    characteristics: 'Olhar atento',
    personality: 'Reservada e analítica',
    physicalDescription: 'Cabelos longos escuros',
    behaviors: 'Gira o anel prateado',
    history: 'Cresceu entre bastidores musicais',
    abilities: 'Canto e leitura fria',
    limits: 'Insônia crônica',
    relationships: 'Parceira de estúdio',
    secrets: 'Guardou a gravação original',
    speechStyle: 'Tom calmo e direto',
    likes: 'Chá verde',
    dislikes: 'Mentiras',
    additionalInfo: '',
    relevantConditions: '',
    vicesAndHabits: '',
    objectivesAndMotivations: 'Proteger a irmã',
    customPrompt: '',
    exclusiveInstructions: '',
    color: '#A855F7',
    tags: [],
    attachments: [],
    referenceMeta: isCelebrity
      ? {
          usesRealName: true,
          usageMode: 'fictional_inspired',
          createdAt: 1000,
          publicProfile: {
            query: 'Lee Ji-eun',
            fullName: 'Lee Ji-eun',
            stageName: 'IU',
            birthData: '1993-05-16',
            originCountryCity: 'Seul, Coreia do Sul',
            profession: 'Cantora e Atriz',
            field: 'Música e Cinema',
            career: 'Carreira solo desde 2008',
            knownWorks: ['Lilac', 'My Mister'],
            groupOrOrganization: 'EDAM Entertainment',
            languages: ['Coreano'],
            careerTraits: 'Compositora',
            artisticStyle: 'Balada e pop',
            awards: [],
            curiosities: [],
            summary: 'Artista sul-coreana reconhecida internacionalmente.',
            sources: [],
            consultedAt: '2026-01-01',
            verificationStatus: 'verified',
            unconfirmedNotes: [],
          },
        }
      : undefined,
    updatedAt: 2000,
  };
}

function makeStory(id: string, title: string, archived: boolean): Story {
  return {
    id,
    kind: 'story',
    title,
    universe: 'Seoul Shadows',
    folder: 'Dramas',
    synopsis: 'Mistério no estúdio clandestino.',
    writingMode: 'Drama',
    canonSystem: 'Original',
    startingPoint: 'Sala de ensaio',
    userCharacter: 'Helena',
    permanentInstructions: '',
    essentialRules: '',
    responseSize: 'media',
    perspective: 'primeira',
    narrativeStyle: 'Intenso',
    intensity: 3,
    creativeFreedom: 'madura',
    isAdult20: false,
    contentWarnings: '',
    provider: 'gemini',
    model: 'gemini-3.8-flash',
    useDefaultKey: false,
    creativity: 0.8,
    detailLevel: 'profundo',
    narratorColor: '#C084FC',
    tags: DEFAULT_STORY_TAGS.slice(0, 1).map((t, idx) => ({ ...t, active: true, order: idx })),
    characters: [makeChar('sc-1', 'Jungkook', false)],
    memories: [],
    messages: [
      {
        id: 'm-1',
        role: 'user',
        content: 'Eu encontro o envelope lacrado em cima do piano.',
        createdAt: 1000,
      },
      {
        id: 'm-2',
        role: 'assistant',
        content: '*Ele fecha a partitura devagar.* — Você não deveria ter visto essa chave dourada.',
        createdAt: 3000,
      },
    ],
    chatMode: 'geral',
    chatCustomInstruction: '',
    chatAmigo: false,
    archived,
    favorite: false,
    createdAt: 1000,
    updatedAt: 3000,
  };
}

test('queryGlobalSearch indexes characters, archived stories, exact messages, personalities, and enforces user isolation', () => {
  const database = makeTestDb();
  const userA = 'user-a';
  const userB = 'user-b';

  reindexUserCharacter(database, userA, makeChar('c-iu', 'Lee Ji-eun', true));
  reindexUserStory(database, userA, makeStory('st-arch', 'Estúdio Esquecido', true));
  reindexUserStory(database, userB, makeStory('st-other', 'Segredo de Outro Usuário', false));

  // Search message inside archived story by userA
  const msgRes = queryGlobalSearch(database, userA, { query: 'chave dourada', type: 'message' });
  assert.equal(msgRes.total, 1);
  assert.equal(msgRes.results[0].storyId, 'st-arch');
  assert.equal(msgRes.results[0].storyArchived, true);
  assert.equal(msgRes.results[0].messageId, 'm-2');
  assert.equal(msgRes.results[0].messageIndex, 1);

  // Search public personality
  const pubRes = queryGlobalSearch(database, userA, { query: 'EDAM Entertainment', type: 'personality' });
  assert.equal(pubRes.total, 1);
  assert.equal(pubRes.results[0].entityType, 'personality');
  assert.equal(pubRes.results[0].characterId, 'c-iu');

  // Strict user isolation: userA must NEVER see userB's story
  const isoRes = queryGlobalSearch(database, userA, { query: 'Segredo de Outro', type: 'all' });
  assert.equal(isoRes.total, 0);

  // Clean deletion
  deleteStoryFromIndex(database, userA, 'st-arch');
  deleteCharacterFromIndex(database, userA, 'c-iu');
  const afterDelete = queryGlobalSearch(database, userA, { query: 'chave', type: 'all' });
  assert.equal(afterDelete.total, 0);
});

test('queryGlobalSearch answers natural questions using stopword stripping and indexes 4D memories, events, and scenes', async () => {
  const { migrateSchema } = await import('./db');
  const { reindexStoryNarrativeData } = await import('./globalSearch');
  const { upsertNarrativeMemory, addCharacterEvolution, saveScenePanel } = await import('./memoryExtractor');

  const database = new DatabaseSync(':memory:');
  migrateSchema(database);
  ensureGlobalSearchSchema(database);

  database
    .prepare('INSERT INTO users (id, email, name, password_hash, profile_json, created_at) VALUES (?, ?, ?, ?, ?, ?)')
    .run('u1', 'owner@test.com', 'Ana', 'hash', '{}', Date.now());

  const story = makeStory('st-nar', 'Hotel em Seul', false);
  reindexUserStory(database, 'u1', story);

  upsertNarrativeMemory(database, 'u1', {
    storyId: 'st-nar',
    dimension: 'conhecimento',
    characterName: 'Jungkook',
    status: 'confirmada',
    inStoryDate: 'Dia 3',
    content: 'Jungkook descobriu o contrato do hotel no auditório.',
  });

  addCharacterEvolution(database, 'u1', {
    storyId: 'st-nar',
    characterName: 'Jungkook',
    dimension: 'emocional',
    newState: 'Abalado pela ausência da IU',
    status: 'inferida',
  });

  saveScenePanel(database, 'u1', 'st-nar', {
    location: 'Auditório Central',
    currentSceneSummary: 'Reunião sobre nova intérprete',
    previousScenes: [],
    presentCharacters: ['Jungkook'],
    absentCharacters: ['Gabriella'],
    characterStatuses: [],
    activeRelationships: [],
    pendingEvents: [],
    confirmedFields: {},
    updatedAt: 2000,
  });

  reindexStoryNarrativeData(database, 'u1', 'st-nar', 'Hotel em Seul', false);

  const naturalQuestion = queryGlobalSearch(database, 'u1', {
    query: 'quando o Jungkook descobriu o contrato no auditorio',
    type: 'memory',
  });
  assert.equal(naturalQuestion.total, 1);
  assert.equal(naturalQuestion.results[0].statusTag, 'confirmada');
  assert.equal(naturalQuestion.results[0].inStoryDate, 'Dia 3');

  const sceneRes = queryGlobalSearch(database, 'u1', { query: 'Auditório Central', type: 'scene' });
  assert.equal(sceneRes.total, 1);

  const evoRes = queryGlobalSearch(database, 'u1', { query: 'Abalado ausencia', type: 'event' });
  assert.equal(evoRes.total, 1);
});
