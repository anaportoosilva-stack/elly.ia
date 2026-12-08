import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { migrateSchema } from '../server/db';
import {
  upsertNarrativeMemory,
  listNarrativeMemories,
  addCharacterEvolution,
  listCharacterEvolutions,
  saveScenePanel,
  getScenePanel,
  cloneStoryNarrativeState,
  softDeleteNarrativeMemory,
  logRecoveryError,
  listOpenRecoveryErrors,
  resolveRecoveryError,
} from '../server/memoryExtractor';
import {
  saveStorySafe,
  saveCharacterSafe,
  saveGeneralFileSafe,
  softDeleteMessage,
  softDeleteGlobalMemory,
  softDeleteGeneralFile,
  listStoryVersions,
  restoreStoryVersion,
  listTrash,
  restoreTrashItem,
} from '../server/storageSafety';
import { exportUserWorkspaceJson, restoreUserWorkspaceJson } from '../server/backup';
import { buildStoryFromSimplifiedConfig, createEmptySimplifiedConfig } from '../src/utils/simplifiedStory';
import {
  selectContextualMemories,
  selectOptimalHistoryTurns,
  buildNarrativeEnginePromptBlocks,
} from '../src/utils/narrativeEngine';
import { buildStorySystemPrompt } from '../src/utils/promptBuilder';
import { mergeCharacterConflict } from '../src/utils/storyMerge';
import {
  enqueueOfflineMutation,
  loadStoryNarrativeCache,
  saveStoryNarrativeCache,
  syncPendingMutations,
} from '../src/utils/offlineCache';
import type { Character, Story, UserProfile } from '../src/types/elly';

function createTestDb(): { db: DatabaseSync; userId: string } {
  const db = new DatabaseSync(':memory:');
  migrateSchema(db);
  const userId = 'user-test-audit';
  const profile: UserProfile = {
    callName: 'Ana Original',
    defaultResponseSize: 'media',
    defaultMode: 'Romance',
    preferredPerspective: 'terceira',
    narrativeStyle: 'Literário',
    generalPreferences: 'Original pref',
    theme: 'celestial-dark',
    userMsgSize: 'medio',
    aiMsgSize: 'medio',
    menuSize: 'medio',
    titleSize: 'medio',
    lineSpacing: 'normal',
    compactInterface: false,
    reduceMotion: false,
    defaultProvider: 'gemini',
    defaultModel: 'gemini-2.5-flash',
    useDefaultGeminiKey: true,
    ageVerified20: true,
    allowAdult20Content: false,
  };
  db.prepare(
    'INSERT INTO users (id, email, name, password_hash, profile_json, created_at) VALUES (?, ?, ?, ?, ?, ?)',
  ).run(userId, 'audit@test.local', 'Ana Original', 'hash', JSON.stringify(profile), Date.now());
  return { db, userId };
}

function makeSampleCharacter(id: string, name: string, overrides: Partial<Character> = {}): Character {
  return {
    id,
    name,
    age: '25',
    universe: 'Seul Contemporâneo',
    category: 'OC',
    favorite: false,
    nickname: '',
    characteristics: 'Observador',
    personality: 'Reservado e leal',
    physicalDescription: 'Alto, olhos escuros',
    behaviors: 'Fala baixo quando tenso',
    history: 'Cresceu em Busan',
    abilities: 'Fotografia e esgrima',
    limits: 'Medo de altura',
    relationships: 'Parceiro de Ana',
    secrets: 'Guarda uma carta não enviada',
    speechStyle: 'Direto e contido',
    likes: 'Café preto e chuva',
    dislikes: 'Mentiras',
    additionalInfo: 'Usa um anel de prata no polegar',
    relevantConditions: 'Insônia leve',
    vicesAndHabits: 'Bate os dedos na mesa quando pensa',
    objectivesAndMotivations: 'Proteger a irmã',
    customPrompt: '',
    exclusiveInstructions: '',
    color: '#a855f7',
    tags: [],
    attachments: [],
    updatedAt: Date.now(),
    ...overrides,
  };
}

function makeSampleStory(id: string, overrides: Partial<Story> = {}): Story {
  const now = Date.now();
  return {
    id,
    kind: 'story',
    title: 'Noite em Seul',
    universe: 'Seul',
    folder: 'Favoritas',
    synopsis: 'Um reencontro inesperado sob chuva.',
    writingMode: 'Romance',
    canonSystem: '',
    startingPoint: 'Terraço de um café.',
    userCharacter: 'Ana',
    permanentInstructions: '',
    essentialRules: '',
    responseSize: 'media',
    perspective: 'primeira',
    narrativeStyle: 'Cinematográfico',
    intensity: 2,
    creativeFreedom: 'padrao',
    isAdult20: false,
    contentWarnings: '',
    provider: 'gemini',
    model: 'gemini-2.5-flash',
    useDefaultKey: true,
    creativity: 0.8,
    detailLevel: 'profundo',
    narratorColor: '#c084fc',
    tags: [],
    characters: [
      makeSampleCharacter('char-ana', 'Ana', { controlMode: 'user', narrativeRole: 'user' }),
      makeSampleCharacter('char-jk', 'Jungkook', {
        controlMode: 'ai',
        narrativeRole: 'main',
        narratorPriority: 9,
      }),
    ],
    memories: [
      {
        id: 'legacy-mem-1',
        category: 'promessa',
        content: 'Jungkook prometeu encontrar Ana na estação às 22h.',
        createdAt: now - 10_000,
      },
    ],
    storyGoldenRules: [
      {
        id: 'gr-1',
        scope: 'story',
        text: 'Nunca revelar o segredo da carta antes do capítulo 5.',
        classification: 'obrigatoria',
        active: true,
        order: 0,
        createdAt: now - 5_000,
        updatedAt: now - 5_000,
      },
    ],
    messages: [
      { id: 'm1', role: 'assistant', content: 'A chuva caía sobre o vidro.', createdAt: now - 4000 },
      { id: 'm2', role: 'user', content: '*Abro a porta devagar.*', createdAt: now - 3000 },
      { id: 'm3', role: 'assistant', content: 'Jungkook: Você demorou.', createdAt: now - 2000 },
    ],
    chatMode: 'geral',
    chatCustomInstruction: '',
    chatAmigo: false,
    archived: false,
    favorite: false,
    version: 1,
    createdAt: now - 20_000,
    updatedAt: now,
    ...overrides,
  };
}

test('FASE 1 (P1): upsertNarrativeMemory preserves dimension and characterName when pinning/editing without dimension', () => {
  const { db, userId } = createTestDb();
  const storyId = 'story-p1';
  const { item: created } = upsertNarrativeMemory(db, userId, {
    storyId,
    dimension: 'conhecimento',
    characterName: 'Jungkook',
    targetCharacterName: 'Ana',
    importance: 'alta',
    status: 'confirmada',
    pinned: false,
    inStoryDate: 'Dia 3 - Noite',
    content: 'Jungkook sabe que Ana guardou a chave reserva no livro.',
  });

  assert.equal(created.dimension, 'conhecimento');
  assert.equal(created.characterName, 'Jungkook');
  assert.equal(created.pinned, false);

  // Pinning without passing dimension or characterName must NOT reset them to 'geral' / undefined
  const { item: pinned } = upsertNarrativeMemory(db, userId, {
    id: created.id,
    storyId,
    content: created.content,
    pinned: true,
  });

  assert.equal(pinned.id, created.id);
  assert.equal(pinned.dimension, 'conhecimento');
  assert.equal(pinned.characterName, 'Jungkook');
  assert.equal(pinned.targetCharacterName, 'Ana');
  assert.equal(pinned.inStoryDate, 'Dia 3 - Noite');
  assert.equal(pinned.pinned, true);
});

test('FASE 1 (P2): branching clones narrative_memories, character_evolutions, and scene_panels cleanly', () => {
  const { db, userId } = createTestDb();
  const parent = makeSampleStory('story-parent');
  saveStorySafe(db, userId, parent);

  upsertNarrativeMemory(db, userId, {
    storyId: parent.id,
    dimension: 'emocional',
    characterName: 'Jungkook',
    importance: 'critica',
    pinned: true,
    content: 'Jungkook ficou abalado ao reencontrar Ana na chuva.',
  });
  addCharacterEvolution(db, userId, {
    storyId: parent.id,
    characterName: 'Jungkook',
    dimension: 'confianca',
    previousState: 'Desconfiado',
    newState: 'Cautelosamente aberto',
    trustScore: 68,
    status: 'confirmada',
  });
  saveScenePanel(db, userId, parent.id, {
    location: 'Café no terraço em Seul',
    currentSceneSummary: 'Chuva forte do lado de fora, conversa tensa.',
    previousScenes: ['Chegada na estação'],
    presentCharacters: ['Ana', 'Jungkook'],
    absentCharacters: ['Minho'],
    characterStatuses: [],
    activeRelationships: ['Ana e Jungkook: reencontro tenso'],
    pendingEvents: ['Entrega da carta'],
    confirmedFields: {},
    updatedAt: Date.now(),
  });

  const branchId = 'story-branch-1';
  const branchStory: Story = {
    ...parent,
    id: branchId,
    branchedFromStoryId: parent.id,
    messages: parent.messages.slice(0, 2),
    version: 1,
  };
  saveStorySafe(db, userId, branchStory);
  cloneStoryNarrativeState(db, userId, parent.id, branchId);
  const parentScene = getScenePanel(db, userId, parent);
  saveScenePanel(db, userId, branchId, { ...parentScene, updatedAt: Date.now() });

  const branchMems = listNarrativeMemories(db, userId, branchId);
  const branchEvos = listCharacterEvolutions(db, userId, branchId);
  const branchScene = getScenePanel(db, userId, branchStory);

  assert.equal(branchMems.length, 1);
  assert.equal(branchMems[0].dimension, 'emocional');
  assert.equal(branchMems[0].pinned, true);
  assert.equal(branchEvos.length, 1);
  assert.equal(branchEvos[0].newState, 'Cautelosamente aberto');
  assert.equal(branchScene.location, 'Café no terraço em Seul');
  assert.deepEqual(branchScene.presentCharacters, ['Ana', 'Jungkook']);
});

test('FASE 1 (P3): restoreUserWorkspaceJson restores evolutions & profile and never overwrites newer story with older snapshot', () => {
  const { db, userId } = createTestDb();
  const baseTime = Date.now() - 60_000;
  const story = makeSampleStory('story-restore-1', {
    title: 'Versão Snapshot',
    updatedAt: baseTime,
  });
  saveStorySafe(db, userId, story);
  saveCharacterSafe(db, userId, makeSampleCharacter('char-lib-1', 'Minho', { updatedAt: baseTime }));
  upsertNarrativeMemory(db, userId, {
    storyId: story.id,
    dimension: 'conhecimento',
    characterName: 'Minho',
    content: 'Minho descobriu o endereço antigo.',
  });
  addCharacterEvolution(db, userId, {
    storyId: story.id,
    characterName: 'Minho',
    dimension: 'relacao',
    previousState: 'Distante',
    newState: 'Aliado relutante',
    status: 'confirmada',
  });
  saveScenePanel(db, userId, story.id, {
    location: 'Biblioteca',
    currentSceneSummary: 'Pesquisa silenciosa.',
    previousScenes: [],
    presentCharacters: ['Minho'],
    absentCharacters: [],
    characterStatuses: [],
    activeRelationships: [],
    pendingEvents: [],
    confirmedFields: {},
    updatedAt: baseTime,
  });

  const userBefore = db
    .prepare('SELECT email, name, profile_json FROM users WHERE id = ?')
    .get(userId) as { email: string; name: string; profile_json: string };
  const snapshot = exportUserWorkspaceJson(db, userId, {
    email: userBefore.email,
    name: userBefore.name,
    profile: JSON.parse(userBefore.profile_json),
  });

  // Mutate workspace AFTER snapshot (newer story message, newer profile callName, delete evolutions)
  const newerTime = Date.now() + 10_000;
  const newerStory: Story = {
    ...story,
    title: 'Versão Mais Nova',
    messages: [
      ...story.messages,
      { id: 'm4-new', role: 'user', content: 'Mensagem nova pós-backup', createdAt: newerTime },
    ],
    updatedAt: newerTime,
  };
  saveStorySafe(db, userId, newerStory, { expectedVersion: 1 });
  db.prepare('DELETE FROM character_evolutions WHERE user_id = ?').run(userId);
  db.prepare('UPDATE users SET profile_json = ? WHERE id = ?').run(
    JSON.stringify({ ...(snapshot.account?.profile || {}), callName: 'Nome Temporário' }),
    userId,
  );

  // Restore snapshot with merge_with_snapshot: MUST restore deleted evolution & profile,
  // and MUST NOT lose the newer message 'm4-new' or overwrite newer story title with older snapshot!
  const result = restoreUserWorkspaceJson(db, userId, snapshot, {
    conflictStrategy: 'merge_with_snapshot',
  });

  assert.equal(result.evolutionsRestored, 1);
  assert.equal(result.profileRestored, true);

  const evosAfter = listCharacterEvolutions(db, userId, story.id);
  assert.equal(evosAfter.length, 1);
  assert.equal(evosAfter[0].newState, 'Aliado relutante');

  const userRow = db.prepare('SELECT profile_json FROM users WHERE id = ?').get(userId) as {
    profile_json: string;
  };
  assert.equal(JSON.parse(userRow.profile_json).callName, 'Ana Original');

  const storyRow = db.prepare('SELECT data_json FROM stories WHERE id = ?').get(story.id) as {
    data_json: string;
  };
  const restoredStory = JSON.parse(storyRow.data_json) as Story;
  assert.equal(restoredStory.title, 'Versão Mais Nova');
  assert.ok(
    restoredStory.messages.some((m) => m.id === 'm4-new'),
    'Newer message created after backup must never be erased by older snapshot restore',
  );
});

test('FASE 1 (P4): buildStoryFromSimplifiedConfig preserves existing chat memories, golden rules, secondary characters & perspective', () => {
  const existing = makeSampleStory('story-simp-1', {
    perspective: 'primeira',
    folder: 'Arco Principal',
    characters: [
      makeSampleCharacter('char-ana', 'Ana', { controlMode: 'user', narrativeRole: 'user' }),
      makeSampleCharacter('char-jk', 'Jungkook', {
        controlMode: 'ai',
        narrativeRole: 'main',
        narratorPriority: 9,
        favorite: true,
      }),
      makeSampleCharacter('char-sec', 'Sra. Park', {
        controlMode: 'ai',
        narrativeRole: 'secondary',
        isSecondary: true,
        storyRole: 'Dona do café',
      }),
    ],
  });

  const cfg = createEmptySimplifiedConfig();
  cfg.historiaGeral.titulo = 'Noite em Seul (Atualizada)';
  cfg.personagens = [
    {
      ...cfg.personagens[0],
      id: 'char-ana',
      nome: 'Ana',
      controlMode: 'user',
      color: '#f472b6',
      apelido: '',
      idade: '24',
      pronomes: 'ela/dela',
      aparenciaFisica: '',
      personalidade: 'Determinada',
      historiaPassado: '',
      familia: '',
      profissao: '',
      caracteristicasPsicologicas: '',
      habitos: '',
      manias: '',
      gostos: '',
      aversoes: '',
      medos: '',
      desejos: '',
      objetivos: '',
      segredos: '',
      habilidades: '',
      fraquezas: '',
      formaDeFalar: '',
      tomDeVoz: '',
      comportamento: '',
      relacoesComDemais: '',
      conflitos: '',
      papelNaHistoria: 'Protagonista',
      regrasEspecificasInterpretacao: '',
      instrucoesExclusivas: '',
      tagsIndividuais: [],
    },
    {
      id: 'char-jk',
      nome: 'Jungkook',
      controlMode: 'ai',
      color: '#a855f7',
      apelido: 'JK',
      idade: '26',
      pronomes: 'ele/dele',
      aparenciaFisica: '',
      personalidade: 'Protetor',
      historiaPassado: '',
      familia: '',
      profissao: '',
      caracteristicasPsicologicas: '',
      habitos: '',
      manias: '',
      gostos: '',
      aversoes: '',
      medos: '',
      desejos: '',
      objetivos: '',
      segredos: '',
      habilidades: '',
      fraquezas: '',
      formaDeFalar: '',
      tomDeVoz: '',
      comportamento: '',
      relacoesComDemais: '',
      conflitos: '',
      papelNaHistoria: 'Par romântico',
      regrasEspecificasInterpretacao: '',
      instrucoesExclusivas: '',
      tagsIndividuais: [],
    },
  ];
  cfg.memoriaInicial.segredos = 'Ana ainda guarda o bilhete do trem.';

  const profile: UserProfile = {
    callName: 'Ana',
    defaultResponseSize: 'media',
    defaultMode: 'Romance',
    preferredPerspective: 'terceira',
    narrativeStyle: 'Literário',
    generalPreferences: '',
    theme: 'celestial-dark',
    userMsgSize: 'medio',
    aiMsgSize: 'medio',
    menuSize: 'medio',
    titleSize: 'medio',
    lineSpacing: 'normal',
    compactInterface: false,
    reduceMotion: false,
    defaultProvider: 'gemini',
    defaultModel: 'gemini-2.5-flash',
    useDefaultGeminiKey: true,
    ageVerified20: true,
    allowAdult20Content: false,
  };

  const updated = buildStoryFromSimplifiedConfig({
    config: cfg,
    existingStory: existing,
    profile,
  });

  // Preserved existing chat memory + added new simplified memory without duplicates
  assert.ok(
    updated.memories.some((m) => m.content.includes('prometeu encontrar Ana')),
    'Existing chat memory must be preserved',
  );
  assert.ok(
    updated.memories.some((m) => m.content.includes('bilhete do trem')),
    'New simplified memory must be merged in',
  );
  // Preserved existing story golden rules
  assert.ok(
    (updated.storyGoldenRules || []).some((r) => r.text.includes('capítulo 5')),
    'Existing story golden rules must be preserved',
  );
  // Preserved secondary character not listed in simplified config
  assert.ok(
    updated.characters.some((c) => c.name === 'Sra. Park' && c.isSecondary),
    'Existing secondary characters must be preserved',
  );
  // Preserved narratorPriority & favorite on matched character
  const jk = updated.characters.find((c) => c.name === 'Jungkook');
  assert.equal(jk?.narratorPriority, 9);
  assert.equal(jk?.favorite, true);
  // Preserved existing story perspective & folder
  assert.equal(updated.perspective, 'primeira');
  assert.equal(updated.folder, 'Arco Principal');
});

test('FASE 2: selectContextualMemories fixes recency decay and NEVER truncates pinned or critica memories in huge stories', () => {
  const now = Date.now();
  const oneYearAgo = now - 365 * 24 * 3_600_000;
  const memories = [];

  // 30 protected memories (15 pinned + 15 critica) even older than a year
  for (let i = 0; i < 15; i++) {
    memories.push({
      id: `pin-${i}`,
      storyId: 's1',
      dimension: 'geral' as const,
      importance: 'media' as const,
      status: 'confirmada' as const,
      pinned: true,
      content: `Fato fixado essencial número ${i}`,
      createdAt: oneYearAgo,
      updatedAt: oneYearAgo,
    });
  }
  for (let i = 0; i < 15; i++) {
    memories.push({
      id: `crit-${i}`,
      storyId: 's1',
      dimension: 'geral' as const,
      importance: 'critica' as const,
      status: 'confirmada' as const,
      pinned: false,
      content: `Evento crítico irrevogável número ${i}`,
      createdAt: oneYearAgo,
      updatedAt: oneYearAgo,
    });
  }
  // 40 filler regular memories (20 old + 20 fresh)
  for (let i = 0; i < 20; i++) {
    memories.push({
      id: `old-${i}`,
      storyId: 's1',
      dimension: 'geral' as const,
      importance: 'media' as const,
      status: 'confirmada' as const,
      pinned: false,
      content: `Detalhe antigo rotineiro ${i}`,
      createdAt: oneYearAgo,
      updatedAt: oneYearAgo,
    });
  }
  for (let i = 0; i < 20; i++) {
    memories.push({
      id: `fresh-${i}`,
      storyId: 's1',
      dimension: 'geral' as const,
      importance: 'media' as const,
      status: 'confirmada' as const,
      pinned: false,
      content: `Detalhe recente atual ${i}`,
      createdAt: now - i * 1000,
      updatedAt: now - i * 1000,
    });
  }

  const selected = selectContextualMemories(memories, { limit: 20 });
  const selectedIds = new Set(selected.map((m) => m.id));

  // ALL 30 protected (pinned + critica) MUST survive even with limit: 20!
  for (let i = 0; i < 15; i++) {
    assert.ok(selectedIds.has(`pin-${i}`), `Pinned memory pin-${i} was silently truncated!`);
    assert.ok(selectedIds.has(`crit-${i}`), `Critical memory crit-${i} was silently truncated!`);
  }

  // Fresh regular memories must outrank year-old identical-importance memories
  const selectedFresh = selected.filter((m) => m.id.startsWith('fresh-'));
  const selectedOld = selected.filter((m) => m.id.startsWith('old-'));
  assert.ok(selectedFresh.length >= 6, 'Fresh contextual memories should still be included');
  assert.equal(selectedOld.length, 0, 'Year-old filler should not outscore brand-new memories');
});

test('FASE 2: character evolution keeps current state + history without creating duplicate rows for identical state & target', () => {
  const { db, userId } = createTestDb();
  const storyId = 'story-evo-1';

  const e1 = addCharacterEvolution(db, userId, {
    storyId,
    characterName: 'Jungkook',
    targetCharacterName: 'Ana',
    dimension: 'confianca',
    newState: 'Cauteloso mas disposto a ouvir',
    trustScore: 55,
    triggerReason: 'Conversa inicial no café',
    status: 'confirmada',
    createdAt: 1000,
  });

  // Submitting semantically identical state + same trustScore must NOT create a duplicate row
  const e1Dup = addCharacterEvolution(db, userId, {
    storyId,
    characterName: 'Jungkook',
    targetCharacterName: 'Ana',
    dimension: 'confianca',
    newState: 'Cauteloso mas disposto a ouvir',
    trustScore: 55,
    triggerReason: 'Reforçado no segundo turno',
    status: 'confirmada',
    createdAt: 2000,
  });

  assert.equal(e1Dup.id, e1.id, 'Duplicate state for same (character, dimension, target) must update in-place');
  assert.equal(listCharacterEvolutions(db, userId, storyId).length, 1);

  // Genuine state change must update the SAME single canonical record and append to chronological history
  const e2 = addCharacterEvolution(db, userId, {
    storyId,
    characterName: 'Jungkook',
    targetCharacterName: 'Ana',
    dimension: 'confianca',
    newState: 'Confia plenamente e compartilha o segredo da carta',
    trustScore: 85,
    triggerReason: 'Ana o defendeu diante do diretor',
    status: 'confirmada',
    createdAt: 3000,
  });

  assert.equal(e2.id, e1.id, 'Updates for same (character, dimension, target) must stay in one canonical record');
  assert.equal(e2.previousState, 'Cauteloso mas disposto a ouvir');
  assert.equal(e2.history?.length, 2, 'Chronological history must preserve both stages');
  assert.equal(e2.history?.[0].newValue, 55);
  assert.equal(e2.history?.[1].previousValue, 55);
  assert.equal(e2.history?.[1].newValue, 85);
  assert.equal(listCharacterEvolutions(db, userId, storyId).length, 1);

  // Different targetCharacterName ('Minho') tracks its own independent bond state
  addCharacterEvolution(db, userId, {
    storyId,
    characterName: 'Jungkook',
    targetCharacterName: 'Minho',
    dimension: 'confianca',
    newState: 'Desconfiança total após o telefonema',
    trustScore: 15,
    status: 'confirmada',
    createdAt: 4000,
  });

  const blocks = buildNarrativeEnginePromptBlocks({
    story: makeSampleStory(storyId),
    evolutions: listCharacterEvolutions(db, userId, storyId),
  }).join('\n');

  assert.ok(blocks.includes('ESTADO ATUAL CONSOLIDADO DOS PERSONAGENS'));
  assert.ok(blocks.includes('Jungkook -> Ana [confianca · Confiança: 85/100]: Estado atual = Confia plenamente'));
  assert.ok(blocks.includes('Jungkook -> Minho [confianca · Confiança: 15/100]: Estado atual = Desconfiança total'));
  assert.ok(blocks.includes('HISTÓRICO RECENTE DE MUDANÇAS'));
  assert.ok(blocks.includes('Cauteloso mas disposto a ouvir -> Confia plenamente'));
});

test('FASE 2: buildStorySystemPrompt injects full character fields, attachments, scene relationships/history, strict knowledge isolation, and deduplicates legacy/4D memories', () => {
  const { db, userId } = createTestDb();
  const story = makeSampleStory('story-prompt-1', {
    perspective: 'primeira',
    characters: [
      makeSampleCharacter('c-ana', 'Ana', { controlMode: 'user', narrativeRole: 'user' }),
      makeSampleCharacter('c-jk', 'Jungkook', {
        controlMode: 'ai',
        narrativeRole: 'main',
        narratorPriority: 1,
        abilities: 'Esgrima olímpica e análise forense',
        limits: 'Claustrofobia severa',
        likes: 'Chá de jasmim',
        dislikes: 'Elevadores lotados',
        additionalInfo: 'Traz uma cicatriz no pulso esquerdo',
        attachments: [
          {
            id: 'att-1',
            name: 'dossie-jk.txt',
            mimeType: 'text/plain',
            size: 120,
            textContent: 'Relatório secreto do arquivo central de Seul sobre o incidente de 2021.',
          },
        ],
      }),
      makeSampleCharacter('c-minho', 'Minho', {
        controlMode: 'ai',
        narrativeRole: 'main',
        narratorPriority: 2,
      }),
    ],
    memories: [
      {
        id: 'leg-dup',
        category: 'promessa',
        content: 'Jungkook prometeu encontrar Ana na estação às 22h.',
        createdAt: Date.now() - 5000,
      },
      {
        id: 'leg-unique',
        category: 'geral',
        content: 'O guarda-chuva azul ficou esquecido no banco do metrô.',
        createdAt: Date.now() - 4000,
      },
    ],
  });

  // 4D memories including one duplicating leg-dup and one strict secret excluding Jungkook
  const { item: mDup } = upsertNarrativeMemory(db, userId, {
    storyId: story.id,
    dimension: 'geral',
    importance: 'alta',
    content: 'Jungkook prometeu encontrar Ana na estação às 22h.',
  });
  const { item: mSecret } = upsertNarrativeMemory(db, userId, {
    storyId: story.id,
    dimension: 'conhecimento',
    characterName: 'Minho',
    witnesses: ['Ana', 'Minho'],
    excludedCharacters: ['Jungkook'],
    knowledgePolarity: 'segredo',
    importance: 'critica',
    pinned: true,
    content: 'Ana trocou a senha do cofre da agência com ajuda de Minho.',
  });

  const scenePanel = {
    location: 'Sala de ensaio no 4º andar',
    currentSceneSummary: 'Ana e Jungkook conversam sob tensão silenciosa.',
    previousScenes: ['Estação de metrô', 'Entrada principal sob chuva'],
    presentCharacters: ['Ana', 'Jungkook'],
    absentCharacters: ['Minho'],
    characterStatuses: [],
    activeRelationships: ['Ana e Jungkook: aliança frágil após o incidente'],
    pendingEvents: ['Decidir se abrem o envelope lacrado'],
    confirmedFields: { location: 'confirmada' as const, presentCharacters: 'confirmada' as const },
    updatedAt: Date.now(),
  };

  const profile: UserProfile = {
    callName: 'Ana',
    defaultResponseSize: 'media',
    defaultMode: 'Suspense',
    preferredPerspective: 'primeira',
    narrativeStyle: 'Literário',
    generalPreferences: '',
    theme: 'celestial-dark',
    userMsgSize: 'medio',
    aiMsgSize: 'medio',
    menuSize: 'medio',
    titleSize: 'medio',
    lineSpacing: 'normal',
    compactInterface: false,
    reduceMotion: false,
    defaultProvider: 'gemini',
    defaultModel: 'gemini-2.5-flash',
    useDefaultGeminiKey: true,
    ageVerified20: true,
    allowAdult20Content: false,
  };

  const prompt = buildStorySystemPrompt({
    story,
    profile,
    globalMemories: [],
    narrativeMemories: [mDup, mSecret],
    scenePanel,
    evolutions: [],
  });

  // Omitted character fields & attachments now present
  assert.ok(prompt.includes('Esgrima olímpica e análise forense'));
  assert.ok(prompt.includes('Claustrofobia severa'));
  assert.ok(prompt.includes('Chá de jasmim'));
  assert.ok(prompt.includes('Elevadores lotados'));
  assert.ok(prompt.includes('cicatriz no pulso esquerdo'));
  assert.ok(prompt.includes('Relatório secreto do arquivo central de Seul'));

  // Scene activeRelationships & previousScenes now present
  assert.ok(prompt.includes('Relações ativas nesta cena: Ana e Jungkook: aliança frágil'));
  assert.ok(prompt.includes('Cenas anteriores recentes (continuidade imediata): Estação de metrô -> Entrada principal sob chuva'));

  // Strict knowledge isolation for active narrator (Jungkook is present narrator, Minho is absent)
  assert.ok(prompt.includes('BARREIRA ESTRITA — O QUE Jungkook NÃO SABE'));
  assert.ok(prompt.includes('[DESCONHECIDO POR JUNGKOOK] Ana trocou a senha do cofre da agência'));
  assert.ok(prompt.includes('NÃO sabem (PROIBIDO saber/reagir): Jungkook'));

  // Legacy memory deduplication: unique legacy memory preserved, duplicated legacy memory NOT repeated twice
  assert.ok(prompt.includes('guarda-chuva azul ficou esquecido'));
  const occurrencesOfPromise = prompt.split('prometeu encontrar Ana na estação às 22h').length - 1;
  assert.equal(occurrencesOfPromise, 1, 'Duplicated legacy+4D memory must appear once, not twice');

  // Honest history trim message when no consolidated memories exist
  const longMsgs = Array.from({ length: 20 }, (_, i) => ({
    id: `lm-${i}`,
    role: (i % 2 === 0 ? 'user' : 'assistant') as 'user' | 'assistant',
    content: `Turno longo ${i} ` + 'x'.repeat(3000),
    createdAt: Date.now() + i,
  }));
  const trimmedWithout4D = selectOptimalHistoryTurns(longMsgs, {
    maxChars: 10_000,
    minRecentTurns: 2,
    hasConsolidatedMemories: false,
  });
  assert.ok(
    trimmedWithout4D.some((t) => t.content.includes('ficaram fora da janela imediata')),
    'Must not claim turns are consolidated in 4D memories when none exist',
  );
});

test('FASE 2: error recovery log records and resolves extraction failures persistently', () => {
  const { db, userId } = createTestDb();
  const logged = logRecoveryError(db, userId, {
    storyId: 'story-err-1',
    scope: 'narrative_extraction',
    errorMessage: 'Timeout ao extrair memórias 4D',
    payload: { latestMsgId: 'm9' },
  });

  const openList = listOpenRecoveryErrors(db, userId, 'story-err-1');
  assert.equal(openList.length, 1);
  assert.equal(openList[0].id, logged.id);
  assert.equal(openList[0].status, 'open');

  assert.equal(resolveRecoveryError(db, userId, logged.id), true);
  assert.equal(listOpenRecoveryErrors(db, userId, 'story-err-1').length, 0);
});

test('FASE 3: mergeCharacterConflict preserves newer server fields and merges tags/attachments without forceOverwrite', () => {
  const baseTime = Date.now() - 20_000;
  const localOlder = makeSampleCharacter('c-conflict', 'Jungkook', {
    personality: 'Versão antiga local',
    tags: [
      {
        id: 't-local',
        name: 'Calmo',
        instruction: 'Mantém a calma',
        active: true,
        order: 0,
      },
    ],
    attachments: [
      { id: 'att-local', name: 'local.txt', mimeType: 'text/plain', size: 10 },
    ],
    version: 1,
    updatedAt: baseTime,
  });
  const serverNewer = makeSampleCharacter('c-conflict', 'Jungkook', {
    personality: 'Versão mais nova do servidor',
    tags: [
      {
        id: 't-server',
        name: 'Protetor',
        instruction: 'Protege Ana',
        active: true,
        order: 0,
      },
    ],
    attachments: [
      { id: 'att-server', name: 'server.txt', mimeType: 'text/plain', size: 20 },
    ],
    version: 4,
    updatedAt: baseTime + 5_000,
  });

  const merged = mergeCharacterConflict(localOlder, serverNewer);
  assert.equal(merged.personality, 'Versão mais nova do servidor');
  assert.equal(merged.version, 4);
  assert.equal(merged.tags.length, 2);
  assert.equal(merged.attachments.length, 2);
});

test('FASE 3: restoreStoryVersion restores scene_panels in sync with story snapshot without forceOverwrite', () => {
  const { db, userId } = createTestDb();
  const s1 = makeSampleStory('story-ver-scene', {
    scenePanel: {
      location: 'Estação Central',
      currentSceneSummary: 'Cena v1 na estação.',
      previousScenes: [],
      presentCharacters: ['Ana', 'Jungkook'],
      absentCharacters: [],
      characterStatuses: [],
      activeRelationships: [],
      pendingEvents: [],
      confirmedFields: { location: 'confirmada' },
      updatedAt: 1000,
    },
  });
  const saved1 = saveStorySafe(db, userId, s1);
  assert.equal(saved1.ok, true);
  if (!saved1.ok) return;
  saveScenePanel(db, userId, s1.id, s1.scenePanel!);

  const s2: Story = {
    ...saved1.record,
    messages: [
      ...saved1.record.messages,
      { id: 'm4', role: 'user', content: 'Seguimos para o hotel.', createdAt: 2000 },
    ],
    scenePanel: {
      ...s1.scenePanel!,
      location: 'Lobby do Hotel',
      currentSceneSummary: 'Cena v2 no hotel.',
      updatedAt: 2000,
    },
  };
  const saved2 = saveStorySafe(db, userId, s2, {
    expectedVersion: saved1.version,
    snapshotLabel: 'Antes do hotel',
  });
  assert.equal(saved2.ok, true);
  saveScenePanel(db, userId, s1.id, s2.scenePanel!);

  const versions = listStoryVersions(db, userId, s1.id);
  assert.ok(versions.length >= 1);
  const v1 = versions.find((v) => v.version === 1);
  assert.ok(v1);

  const restored = restoreStoryVersion(db, userId, s1.id, v1!.id);
  assert.ok(restored);
  const sceneAfter = getScenePanel(db, userId, restored!);
  assert.equal(sceneAfter.location, 'Estação Central');
  assert.equal(sceneAfter.currentSceneSummary, 'Cena v1 na estação.');
});

test('FASE 3: soft delete & trash restore covers messages, 4D narrative memories, global memories, and general files', () => {
  const { db, userId } = createTestDb();
  const st = makeSampleStory('story-trash-1');
  saveStorySafe(db, userId, st);

  // 1. Soft-delete message and restore
  const delMsg = softDeleteMessage(db, userId, st.id, 'm2');
  assert.equal(delMsg.ok, true);
  assert.equal(delMsg.story?.messages.some((m) => m.id === 'm2'), false);

  // 2. Soft-delete 4D narrative memory
  const { item: nmem } = upsertNarrativeMemory(db, userId, {
    storyId: st.id,
    dimension: 'conhecimento',
    characterName: 'Jungkook',
    content: 'Segredo temporariamente apagado.',
  });
  assert.equal(softDeleteNarrativeMemory(db, userId, nmem.id), true);
  assert.equal(listNarrativeMemories(db, userId, st.id).length, 0);

  // 3. Soft-delete global memory
  db.prepare('INSERT INTO global_memories (id, user_id, content, created_at) VALUES (?, ?, ?, ?)').run(
    'gmem-test-1',
    userId,
    'Prefiro diálogos naturais em português.',
    Date.now(),
  );
  assert.equal(softDeleteGlobalMemory(db, userId, 'gmem-test-1'), true);

  // 4. Soft-delete general file
  saveGeneralFileSafe(db, userId, {
    id: 'gfile-test-1',
    name: 'mapa-seul.txt',
    mimeType: 'text/plain',
    size: 42,
    textContent: 'Mapa dos bairros',
    defaultActive: false,
    createdAt: Date.now(),
  });
  assert.equal(softDeleteGeneralFile(db, userId, 'gfile-test-1'), true);

  // Verify all 4 appear in Trash
  const trash = listTrash(db, userId);
  assert.equal(trash.messages.length, 1);
  assert.equal(trash.narrativeMemories?.length, 1);
  assert.equal(trash.globalMemories?.length, 1);
  assert.equal(trash.generalFiles?.length, 1);

  // Restore all 4 cleanly
  assert.equal(restoreTrashItem(db, userId, { kind: 'message', id: trash.messages[0].id }).ok, true);
  const resNmem = restoreTrashItem(db, userId, { kind: 'narrative_memory', id: nmem.id });
  assert.equal(resNmem.ok, true);
  assert.equal(resNmem.restoredStoryId, st.id);
  assert.equal(restoreTrashItem(db, userId, { kind: 'global_memory', id: 'gmem-test-1' }).ok, true);
  assert.equal(restoreTrashItem(db, userId, { kind: 'general_file', id: 'gfile-test-1' }).ok, true);

  assert.equal(listNarrativeMemories(db, userId, st.id).length, 1);
  const trashAfter = listTrash(db, userId);
  assert.equal(trashAfter.messages.length, 0);
  assert.equal(trashAfter.narrativeMemories?.length, 0);
  assert.equal(trashAfter.globalMemories?.length, 0);
  assert.equal(trashAfter.generalFiles?.length, 0);
});

test('FASE 3: offline cache persists 4D narrative state and replays queued scene/memory/evolution mutations', async () => {
  const userId = 'user-offline-test';
  const storyId = 'story-offline-1';
  const sampleScene = {
    location: 'Biblioteca Subterrânea',
    currentSceneSummary: 'Pesquisa offline em andamento.',
    previousScenes: [],
    presentCharacters: ['Ana'],
    absentCharacters: ['Jungkook'],
    characterStatuses: [],
    activeRelationships: [],
    pendingEvents: [],
    confirmedFields: {},
    updatedAt: Date.now(),
  };
  await saveStoryNarrativeCache(userId, storyId, {
    memories: [],
    scenePanel: sampleScene,
    evolutions: [],
  });
  const loaded = await loadStoryNarrativeCache(userId, storyId);
  assert.equal(loaded?.scenePanel.location, 'Biblioteca Subterrânea');

  enqueueOfflineMutation(userId, {
    kind: 'save_scene_panel',
    entityId: storyId,
    payload: { storyId, scenePanel: sampleScene },
  });
  enqueueOfflineMutation(userId, {
    kind: 'save_narrative_memory',
    entityId: `${storyId}:m1`,
    payload: { storyId, memory: { dimension: 'geral', content: 'Fato offline' } },
  });
  enqueueOfflineMutation(userId, {
    kind: 'add_character_evolution',
    entityId: `${storyId}:e1`,
    payload: {
      storyId,
      evolution: { characterName: 'Ana', dimension: 'emocional', newState: 'Determinada', status: 'confirmada' },
    },
  });

  const replayed: string[] = [];
  const res = await syncPendingMutations(userId, {
    saveStory: async () => {},
    saveCharacter: async () => {},
    saveProfile: async () => {},
    saveScenePanel: async () => {
      replayed.push('scene');
    },
    saveNarrativeMemory: async () => {
      replayed.push('memory');
    },
    addCharacterEvolution: async () => {
      replayed.push('evolution');
    },
  });

  assert.equal(res.synced, 3);
  assert.equal(res.remaining, 0);
  assert.deepEqual(replayed, ['scene', 'memory', 'evolution']);
});

test('INTEGRITY CHECK: production data/elly.sqlite is intact, owner data preserved, and search index has 0 orphans & FTS parity', () => {
  const realDbPath = path.resolve(process.cwd(), 'data', 'elly.sqlite');
  const realDb = new DatabaseSync(realDbPath, { readOnly: true });
  try {
    const check = realDb.prepare('PRAGMA integrity_check').get() as { integrity_check: string };
    assert.equal(check.integrity_check, 'ok');

    const user = realDb
      .prepare('SELECT email FROM users WHERE email = ?')
      .get('anaportoo.silva@gmail.com') as { email: string } | undefined;
    assert.equal(user?.email, 'anaportoo.silva@gmail.com');

    const realStory = realDb
      .prepare('SELECT id, deleted_at FROM stories WHERE id = ?')
      .get('story-fale-1795552986710') as { id: string; deleted_at: number | null } | undefined;
    assert.equal(realStory?.id, 'story-fale-1795552986710');
    assert.equal(realStory?.deleted_at, null);

    const charCount = (
      realDb.prepare('SELECT COUNT(*) as c FROM characters WHERE deleted_at IS NULL').get() as {
        c: number;
      }
    ).c;
    assert.ok(charCount >= 2, 'Owner characters must remain intact');

    const memCount = (
      realDb
        .prepare('SELECT COUNT(*) as c FROM narrative_memories WHERE deleted_at IS NULL')
        .get() as { c: number }
    ).c;
    assert.ok(memCount >= 4, 'Owner narrative memories must remain intact');

    const orphanCount = (
      realDb
        .prepare(
          "SELECT COUNT(*) as c FROM search_items WHERE story_id IS NOT NULL AND story_id != '' AND story_id NOT IN (SELECT id FROM stories)",
        )
        .get() as { c: number }
    ).c;
    assert.equal(orphanCount, 0, 'Zero orphaned search_items referencing deleted stories');

    const searchItemsCount = (
      realDb.prepare('SELECT COUNT(*) as c FROM search_items').get() as { c: number }
    ).c;
    const searchFtsCount = (
      realDb.prepare('SELECT COUNT(*) as c FROM search_fts').get() as { c: number }
    ).c;
    assert.equal(searchItemsCount, searchFtsCount, 'search_items and search_fts must have 1:1 count parity');
  } finally {
    realDb.close();
  }
});
