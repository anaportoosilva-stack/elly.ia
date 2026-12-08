import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { Character, ScenePanelState, Story } from '../src/types/elly';
import { mergeStoryConflict } from '../src/utils/storyMerge';
import { migrateSchema } from './db';
import {
  addCharacterEvolution,
  cloneStoryNarrativeState,
  getScenePanel,
  listCharacterEvolutions,
  listNarrativeMemories,
  mergeAiExtractedScene,
  saveScenePanelAndSyncStory,
  upsertNarrativeMemory,
} from './memoryExtractor';
import { saveStorySafe } from './storageSafety';
import { rehydrateWorkspaceFromDevice } from './publishSync';

function createTempDb(): { db: DatabaseSync; cleanup: () => void } {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'elly-etapa0-'));
  const dbPath = path.join(dir, 'test.sqlite');
  const db = new DatabaseSync(dbPath);
  migrateSchema(db);
  db.prepare(
    'INSERT INTO users (id, email, name, password_hash, profile_json, created_at) VALUES (?, ?, ?, ?, ?, ?)',
  ).run('user-owner', 'owner@test.com', 'Owner', 'hash', '{}', Date.now());
  return {
    db,
    cleanup: () => {
      db.close();
      fs.rmSync(dir, { recursive: true, force: true });
    },
  };
}

function sampleStory(overrides: Partial<Story> = {}): Story {
  const charA: Character = {
    id: 'c-rafael',
    name: 'Rafael',
    age: '28',
    universe: 'Original',
    category: 'OC',
    favorite: false,
    nickname: 'Rafa',
    characteristics: 'Sério',
    personality: 'Reservado e protetor',
    physicalDescription: 'Alto',
    behaviors: '',
    history: '',
    abilities: '',
    limits: '',
    relationships: 'Ligado a Helena',
    secrets: 'Guarda a carta',
    speechStyle: 'Direto',
    likes: '',
    dislikes: '',
    additionalInfo: '',
    relevantConditions: '',
    vicesAndHabits: '',
    objectivesAndMotivations: '',
    customPrompt: '',
    exclusiveInstructions: 'Nunca demonstrar medo em público.',
    color: '#A855F7',
    tags: [],
    attachments: [],
    controlMode: 'ai',
    narrativeRole: 'main',
    narratorPriority: 1,
    updatedAt: 1000,
  };

  return {
    id: 'story-persist-1',
    kind: 'story',
    title: 'Noite em Seul',
    universe: 'Drama Urbano',
    folder: 'Principais',
    synopsis: 'Teste de persistência integral',
    writingMode: 'Drama',
    canonSystem: 'Livre',
    startingPoint: 'Capítulo 1',
    userCharacter: 'Helena',
    permanentInstructions: 'Manter ritmo cinematográfico.',
    essentialRules: 'Nunca controlar Helena.',
    responseSize: 'longa',
    perspective: 'primeira',
    narrativeStyle: 'Intimista',
    intensity: 3,
    creativeFreedom: 'madura',
    isAdult20: false,
    contentWarnings: '',
    provider: 'openrouter',
    model: 'test-model',
    useDefaultKey: false,
    creativity: 0.85,
    detailLevel: 'profundo',
    narratorColor: '#C084FC',
    tags: [],
    characters: [charA],
    memories: [{ id: 'leg-1', category: 'segredo', content: 'Carta escondida no casaco.', createdAt: 500 }],
    messages: [
      { id: 'm-1', role: 'user', content: '*Abro a porta do terraço.*', createdAt: 600 },
      { id: 'm-2', role: 'assistant', content: '*Viro o rosto ao ouvir os passos.* — Você veio.', createdAt: 700 },
    ],
    chatMode: 'geral',
    chatCustomInstruction: '',
    chatAmigo: false,
    archived: false,
    favorite: false,
    version: 1,
    createdAt: 500,
    updatedAt: 1000,
    ...overrides,
  };
}

test('mergeAiExtractedScene NEVER overwrites confirmed user fields or wipes presentCharacters to []', () => {
  const confirmedScene: ScenePanelState = {
    location: 'Terraço do Hotel em Seul',
    inStoryDate: 'Dia 4 · Inverno',
    climate: 'Chuva fina · Tenso',
    currentSceneSummary: 'Helena confronta Rafael sobre a carta.',
    previousScenes: ['Saguão'],
    presentCharacters: ['Helena', 'Rafael'],
    absentCharacters: ['Miguel'],
    characterStatuses: [],
    activeRelationships: ['Rafael esconde a verdade de Helena'],
    pendingEvents: ['Ligação de Miguel'],
    confirmedFields: {
      location: 'confirmada',
      climate: 'confirmada',
      currentSceneSummary: 'confirmada',
      presentCharacters: 'confirmada',
    },
    narratorMode: 'manual',
    manualNarratorName: 'Rafael',
    lockNarratorForScene: true,
    activeNarratorName: 'Rafael',
    updatedAt: 2000,
  };

  // Simulated noisy AI extraction trying to overwrite confirmed location/summary and wiping presentCharacters to []
  const merged = mergeAiExtractedScene(confirmedScene, {
    location: 'Local Inventado',
    climate: 'Ensolarado',
    currentSceneSummary: 'Resumo genérico errado',
    presentCharacters: [],
    absentCharacters: ['Helena', 'Rafael', 'Miguel'],
  });

  assert.equal(merged.location, 'Terraço do Hotel em Seul');
  assert.equal(merged.climate, 'Chuva fina · Tenso');
  assert.equal(merged.currentSceneSummary, 'Helena confronta Rafael sobre a carta.');
  assert.deepEqual(merged.presentCharacters, ['Helena', 'Rafael']);
  assert.deepEqual(merged.absentCharacters, ['Miguel']);
  assert.equal(merged.narratorMode, 'manual');
  assert.equal(merged.manualNarratorName, 'Rafael');
  assert.equal(merged.lockNarratorForScene, true);
  assert.equal(merged.confirmedFields.currentSceneSummary, 'confirmada');
});

test('mergeStoryConflict preserves newer server messages, local character instructions, and fresher ScenePanel', () => {
  const serverStory = sampleStory({
    version: 5,
    messages: [
      { id: 'm-1', role: 'user', content: 'Turno 1', createdAt: 100 },
      { id: 'm-2', role: 'assistant', content: 'Turno 2', createdAt: 200 },
      { id: 'm-3', role: 'assistant', content: 'Turno 3 salvo no servidor', createdAt: 300 },
    ],
    scenePanel: {
      location: 'Terraço',
      currentSceneSummary: 'Cena salva no painel',
      previousScenes: [],
      presentCharacters: ['Helena', 'Rafael'],
      absentCharacters: ['Miguel'],
      characterStatuses: [],
      activeRelationships: [],
      pendingEvents: [],
      confirmedFields: { location: 'confirmada', presentCharacters: 'confirmada' },
      narratorMode: 'auto',
      updatedAt: 9000,
    },
    updatedAt: 9000,
  });

  const localStory = sampleStory({
    version: 4,
    permanentInstructions: 'Nova instrução permanente editada pela usuária.',
    characters: [
      {
        ...serverStory.characters[0],
        exclusiveInstructions: 'Instrução individual atualizada!',
        narratorPriority: 2,
        updatedAt: 9500,
      },
    ],
    messages: [
      { id: 'm-1', role: 'user', content: 'Turno 1', createdAt: 100 },
      { id: 'm-2', role: 'assistant', content: 'Turno 2', createdAt: 200 },
    ],
    updatedAt: 9500,
  });

  const merged = mergeStoryConflict(localStory, serverStory);
  assert.equal(merged.version, 5);
  assert.equal(merged.messages.length, 3);
  assert.equal(merged.messages[2].id, 'm-3');
  assert.equal(merged.permanentInstructions, 'Nova instrução permanente editada pela usuária.');
  assert.equal(merged.characters[0].exclusiveInstructions, 'Instrução individual atualizada!');
  assert.equal(merged.characters[0].narratorPriority, 2);
  assert.equal(merged.scenePanel?.location, 'Terraço');
  assert.deepEqual(merged.scenePanel?.presentCharacters, ['Helena', 'Rafael']);
});

test('mergeStoryConflict can prefer newer server scalar settings, including intentional empty instruction', () => {
  const serverStory = sampleStory({
    updatedAt: 2000,
    chatCustomInstruction: '',
    chatGoldenRules: [{
      id: 'server-rule', scope: 'chat', text: 'Regra persistida no servidor',
      classification: 'prioritaria', active: true, order: 0, characterIds: [], history: [],
      createdAt: 2000, updatedAt: 2000,
    }],
  });
  const staleDeviceStory = sampleStory({
    updatedAt: 1000,
    chatCustomInstruction: 'Instrução antiga que não pode voltar',
    chatGoldenRules: [{
      id: 'old-rule', scope: 'chat', text: 'Regra antiga',
      classification: 'prioritaria', active: true, order: 0, characterIds: [], history: [],
      createdAt: 1000, updatedAt: 1000,
    }],
  });

  const merged = mergeStoryConflict(staleDeviceStory, serverStory, 'server');
  assert.equal(merged.chatCustomInstruction, '');
  assert.deepEqual(merged.chatGoldenRules?.map((rule) => rule.id), ['old-rule', 'server-rule']);
});

test('mergeStoryConflict preserves server rules when the device snapshot is empty and honors explicit tombstones', () => {
  const serverRule = {
    id: 'server-rule', scope: 'chat' as const, text: 'Regra persistida', classification: 'obrigatoria' as const,
    active: true, order: 0, characterIds: [], history: [], createdAt: 2000, updatedAt: 2000,
  };
  const oldRule = {
    id: 'old-rule', scope: 'chat' as const, text: 'Regra removida', classification: 'obrigatoria' as const,
    active: true, order: 1, characterIds: [], history: [], createdAt: 1000, updatedAt: 1000,
  };
  const serverStory = sampleStory({ chatGoldenRules: [serverRule, oldRule], updatedAt: 3000 });
  const deviceSnapshot = sampleStory({
    chatGoldenRules: [],
    deletedChatGoldenRuleIds: ['old-rule'],
    updatedAt: 1000,
  });

  const merged = mergeStoryConflict(deviceSnapshot, serverStory, 'local');
  assert.deepEqual(merged.chatGoldenRules?.map((rule) => rule.id), ['server-rule']);
  assert.deepEqual(merged.deletedChatGoldenRuleIds, ['old-rule']);
});

test('mergeStoryConflict chooses the newest rule revision and keeps rules isolated by story', () => {
  const localRule = {
    id: 'same-id', scope: 'chat' as const, text: 'Edição local mais nova', classification: 'prioritaria' as const,
    active: true, order: 2, characterIds: [], history: [], createdAt: 1000, updatedAt: 5000,
  };
  const serverRule = { ...localRule, text: 'Edição antiga', updatedAt: 2000 };
  const first = mergeStoryConflict(sampleStory({ chatGoldenRules: [localRule] }), sampleStory({ chatGoldenRules: [serverRule] }));
  const second = mergeStoryConflict(sampleStory({ id: 'other-story', chatGoldenRules: [] }), sampleStory({ id: 'other-story', chatGoldenRules: [serverRule] }));
  assert.equal(first.chatGoldenRules?.[0].text, 'Edição local mais nova');
  assert.equal(second.chatGoldenRules?.[0].id, 'same-id');
  assert.notEqual(first.id, second.id);
});

test('SQLite roundtrip preserves golden rules and custom instruction exactly', () => {
  const { db, cleanup } = createTempDb();
  try {
    const story = sampleStory({
      chatCustomInstruction: 'Responder com continuidade e sem controlar a personagem da usuária.',
      chatGoldenRules: [{
        id: 'rule-roundtrip', scope: 'chat', text: 'Nunca contradizer o que já foi confirmado.',
        classification: 'obrigatoria', active: true, order: 0, characterIds: [], history: [],
        createdAt: 10, updatedAt: 10,
      }],
      storyGoldenRules: [{
        id: 'story-roundtrip', scope: 'story', text: 'A mansão fica em Seul.',
        classification: 'obrigatoria', active: true, order: 0, characterIds: [], history: [],
        createdAt: 11, updatedAt: 11,
      }],
      deletedChatGoldenRuleIds: ['deleted-rule'],
    });
    const saved = saveStorySafe(db, 'user-owner', story);
    assert.equal(saved.ok, true);
    const row = db.prepare('SELECT data_json FROM stories WHERE id = ? AND user_id = ?').get(story.id, 'user-owner') as { data_json: string };
    const reloaded = JSON.parse(row.data_json) as Story;
    assert.equal(reloaded.chatCustomInstruction, story.chatCustomInstruction);
    assert.deepEqual(reloaded.chatGoldenRules, story.chatGoldenRules);
    assert.deepEqual(reloaded.storyGoldenRules, story.storyGoldenRules);
    assert.deepEqual(reloaded.deletedChatGoldenRuleIds, ['deleted-rule']);
  } finally {
    cleanup();
  }
});

test('rehydration after restart does not overwrite newer SQLite rules with an old device snapshot', () => {
  const { db, cleanup } = createTempDb();
  try {
    const persisted = sampleStory({
      chatCustomInstruction: '',
      chatGoldenRules: [{
        id: 'persisted-rule', scope: 'chat', text: 'Regra mantida após reiniciar.',
        classification: 'obrigatoria', active: true, order: 0, characterIds: [], history: [],
        createdAt: 2000, updatedAt: 2000,
      }],
      updatedAt: 2000,
    });
    assert.equal(saveStorySafe(db, 'user-owner', persisted).ok, true);
    const staleSnapshot = sampleStory({
      id: persisted.id,
      updatedAt: 1,
      chatCustomInstruction: 'Texto antigo que não deve ressuscitar.',
      chatGoldenRules: [],
    });
    rehydrateWorkspaceFromDevice(db, 'user-owner', { stories: [staleSnapshot] });
    const row = db.prepare('SELECT data_json FROM stories WHERE id = ? AND user_id = ?').get(persisted.id, 'user-owner') as { data_json: string };
    const reloaded = JSON.parse(row.data_json) as Story;
    assert.equal(reloaded.chatCustomInstruction, '');
    assert.equal(reloaded.chatGoldenRules?.[0].id, 'persisted-rule');
  } finally {
    cleanup();
  }
});

test('SQLite full roundtrip: story + characters + ScenePanel atomic sync + reload + branch cloning', () => {
  const { db, cleanup } = createTempDb();
  try {
    const userId = 'user-owner';
    const initial = sampleStory();
    const saveRes = saveStorySafe(db, userId, initial);
    assert.equal(saveRes.ok, true);

    const customScene: ScenePanelState = {
      location: 'Cobertura em Gangnam',
      inStoryDate: 'Dia 7 · Outono',
      climate: 'Chuvoso · Íntimo',
      currentSceneSummary: 'Conversa definitiva sobre o passado.',
      previousScenes: ['Hotel'],
      presentCharacters: ['Helena', 'Rafael'],
      absentCharacters: ['Miguel'],
      characterStatuses: [],
      activeRelationships: ['Rafael confia parcialmente em Helena'],
      pendingEvents: ['Chegada do advogado amanhã'],
      confirmedFields: {
        location: 'confirmada',
        climate: 'confirmada',
        currentSceneSummary: 'confirmada',
        presentCharacters: 'confirmada',
      },
      narratorMode: 'manual',
      manualNarratorName: 'Rafael',
      lockNarratorForScene: true,
      activeNarratorName: 'Rafael',
      updatedAt: Date.now(),
    };

    const synced = saveScenePanelAndSyncStory(db, userId, initial.id, customScene);
    assert.ok(synced.story);
    assert.equal(synced.story?.scenePanel?.location, 'Cobertura em Gangnam');
    assert.equal(synced.story?.scenePanel?.narratorMode, 'manual');
    assert.equal(synced.story?.scenePanel?.manualNarratorName, 'Rafael');

    // Add 4D memory & character evolution
    upsertNarrativeMemory(db, userId, {
      storyId: initial.id,
      dimension: 'conhecimento',
      characterName: 'Rafael',
      content: 'Rafael sabe onde está a chave do cofre.',
      importance: 'alta',
      status: 'confirmada',
    });
    addCharacterEvolution(db, userId, {
      storyId: initial.id,
      characterName: 'Rafael',
      dimension: 'confianca',
      previousState: 'Desconfiado',
      newState: 'Protetor',
      trustScore: 72,
      status: 'confirmada',
    });

    // Simulate closing and reopening from SQLite
    const reloadedRow = db
      .prepare('SELECT data_json, version FROM stories WHERE id = ? AND user_id = ?')
      .get(initial.id, userId) as { data_json: string; version: number };
    const reloadedStory = JSON.parse(reloadedRow.data_json) as Story;
    const reloadedScene = getScenePanel(db, userId, reloadedStory);

    assert.equal(reloadedStory.messages.length, 2);
    assert.equal(reloadedStory.characters[0].narratorPriority, 1);
    assert.equal(reloadedStory.characters[0].exclusiveInstructions, 'Nunca demonstrar medo em público.');
    assert.equal(reloadedScene.location, 'Cobertura em Gangnam');
    assert.deepEqual(reloadedScene.presentCharacters, ['Helena', 'Rafael']);
    assert.deepEqual(reloadedScene.absentCharacters, ['Miguel']);
    assert.equal(reloadedScene.narratorMode, 'manual');
    assert.equal(reloadedScene.lockNarratorForScene, true);

    // Branch cloning must carry scene_panels, narrative_memories, and character_evolutions
    const branchId = 'story-branch-1';
    const branchStory: Story = {
      ...reloadedStory,
      id: branchId,
      title: 'Noite em Seul (Ramificação)',
      branchedFromStoryId: reloadedStory.id,
      scenePanel: reloadedScene,
      version: 1,
    };
    const branchSave = saveStorySafe(db, userId, branchStory);
    assert.equal(branchSave.ok, true);
    cloneStoryNarrativeState(db, userId, initial.id, branchId);

    const branchScene = getScenePanel(db, userId, branchStory);
    const branchMems = listNarrativeMemories(db, userId, branchId);
    const branchEvos = listCharacterEvolutions(db, userId, branchId);

    assert.equal(branchScene.location, 'Cobertura em Gangnam');
    assert.equal(branchScene.manualNarratorName, 'Rafael');
    assert.equal(branchMems.length, 1);
    assert.equal(branchMems[0].content, 'Rafael sabe onde está a chave do cofre.');
    assert.equal(branchEvos.length, 1);
    assert.equal(branchEvos[0].newState, 'Protetor');
  } finally {
    cleanup();
  }
});
