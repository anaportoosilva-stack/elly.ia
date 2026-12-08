import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { Story } from '../src/types/elly';
import { migrateSchema } from './db';
import { duplicateStoryInDatabase } from './storyDuplication';

function createTempDb(): { db: DatabaseSync; cleanup: () => void } {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'elly-duplicate-'));
  const db = new DatabaseSync(path.join(dir, 'test.sqlite'));
  migrateSchema(db);
  db.prepare(
    'INSERT INTO users (id, email, name, password_hash, profile_json, created_at) VALUES (?, ?, ?, ?, ?, ?)',
  ).run('user-owner', 'owner@test.com', 'Owner', 'hash', '{}', Date.now());
  return { db, cleanup: () => { db.close(); fs.rmSync(dir, { recursive: true, force: true }); } };
}

function sourceStory(): Story {
  const now = 1000;
  return {
    id: 'story-original', kind: 'story', title: 'História original', universe: 'Universo', folder: 'Pasta',
    synopsis: 'Sinopse', writingMode: 'Drama', canonSystem: 'Canon', startingPoint: 'Início', userCharacter: 'Ana',
    permanentInstructions: 'Preservar continuidade', essentialRules: 'Regra geral', responseSize: 'media', perspective: 'terceira',
    narrativeStyle: 'Realista', intensity: 3, creativeFreedom: 'realista', isAdult20: true, contentWarnings: '',
    provider: 'gemini', model: 'modelo', useDefaultKey: false, creativity: 0.8, detailLevel: 'profundo',
    narratorColor: '#fff', thoughtColor: '#ddd', tags: [{ id: 'tag-1', name: 'Canon', instruction: 'Não contradizer', active: true, order: 0 }],
    characters: [
      {
        id: 'char-1', name: 'Helena', age: '28', universe: 'Universo', category: 'OC', favorite: false, nickname: 'Lena',
        characteristics: '', personality: 'Observadora', physicalDescription: '', behaviors: '', history: '', abilities: '', limits: '',
        relationships: '', secrets: 'Um segredo', speechStyle: '', likes: '', dislikes: '', additionalInfo: '', relevantConditions: '',
        vicesAndHabits: '', objectivesAndMotivations: '', customPrompt: '', exclusiveInstructions: 'Fala baixo', color: '#f00',
        tags: [], attachments: [], controlMode: 'ai', narrativeRole: 'main', updatedAt: now,
      },
      {
        id: 'char-2', name: 'Rafael', age: '30', universe: 'Universo', category: 'OC', favorite: false, nickname: 'Rafa',
        characteristics: '', personality: 'Leal', physicalDescription: '', behaviors: '', history: '', abilities: '', limits: '',
        relationships: '', secrets: '', speechStyle: '', likes: '', dislikes: '', additionalInfo: '', relevantConditions: '',
        vicesAndHabits: '', objectivesAndMotivations: '', customPrompt: '', exclusiveInstructions: '', color: '#0f0',
        tags: [], attachments: [], controlMode: 'ai', narrativeRole: 'secondary', updatedAt: now,
      },
    ],
    memories: [{ id: 'memory-1', category: 'segredo', content: 'Helena esconde a carta.', createdAt: now }],
    generalFiles: [],
    chatGoldenRules: [{ id: 'rule-1', scope: 'chat', text: 'Rafael não sabe do segredo.', classification: 'obrigatoria', active: true, order: 0, characterIds: ['char-2'], history: [], createdAt: now, updatedAt: now }],
    storyGoldenRules: [],
    messages: [{ id: 'message-1', role: 'user', content: 'Continue.', mentionedCharacterIds: ['char-1', 'char-2'], createdAt: now }],
    chatMode: 'geral', chatCustomInstruction: 'Seja coerente com a cena.', chatAmigo: false,
    locations: [{
      id: 'location-1', name: 'Mansão', category: 'residencia', description: 'Casa', connectedLocationIds: [], archived: false,
      links: [{ id: 'link-1', characterId: 'char-1', relationType: 'morador', permanence: 'permanente', accessibleEnvironmentIds: [], notes: '', restrictions: '' }],
      knowledge: [{ id: 'knowledge-1', characterId: 'char-2', knowsExists: true, hasVisited: false, knownEnvironmentIds: [], knowsAccessPaths: false, hasAuthorization: false, livesOrWorksThere: false, knownSecretIds: [], neverHeardOf: false, notes: '' }],
      createdAt: now, updatedAt: now,
    }],
    locationSuggestions: [],
    scenePanel: { location: 'Mansão', locationId: 'location-1', currentSceneSummary: 'A carta está escondida.', previousScenes: [], presentCharacters: ['Helena'], absentCharacters: ['Rafael'], characterStatuses: [], activeRelationships: [], pendingEvents: [], confirmedFields: {}, updatedAt: now },
    archived: false, favorite: true, createdAt: now, updatedAt: now,
  };
}

test('duplicateStoryInDatabase copies the complete story with independent IDs and narrative references', () => {
  const { db, cleanup } = createTempDb();
  try {
    const source = sourceStory();
    db.prepare('INSERT INTO stories (id, user_id, kind, data_json, archived, version, deleted_at, updated_at) VALUES (?, ?, ?, ?, 0, 1, NULL, ?)').run(source.id, 'user-owner', source.kind, JSON.stringify(source), source.updatedAt);
    db.prepare('INSERT INTO scene_panels (story_id, user_id, data_json, updated_at) VALUES (?, ?, ?, ?)').run(source.id, 'user-owner', JSON.stringify(source.scenePanel), source.scenePanel?.updatedAt || 1000);
    db.prepare(`INSERT INTO narrative_memories (id, story_id, user_id, dimension, character_id, target_character_id, witnesses_json, excluded_characters_json, knowledge_polarity, knowledge_state, importance, status, pinned, source_message_id, content, tags_json, contradictions_json, version, deleted_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)`)
      .run('nmem-1', source.id, 'user-owner', 'conhecimento', 'char-1', 'char-2', JSON.stringify(['char-1']), JSON.stringify(['char-2']), 'sabe', 'presenciou', 'alta', 'confirmada', 1, 'message-1', 'Helena viu a carta.', '[]', '[]', 1, 1000, 1000);
    db.prepare('INSERT INTO narrative_world_facts (id, user_id, story_id, origin_message_id, statement, category, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)').run('fact-1', 'user-owner', source.id, 'message-1', 'A carta existe.', 'EVENT', 1000);
    db.prepare('INSERT INTO narrative_character_beliefs (id, user_id, story_id, character_id, fact_id, statement, epistemic_status, source_character_id, confidence, is_fabricated, acquired_turn, active, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').run('belief-1', 'user-owner', source.id, 'char-2', 'fact-1', 'A carta foi destruída.', 'acredita_incorretamente', 'char-1', 0.7, 1, 1, 1, 1000);
    db.prepare('INSERT INTO narrative_relationship_states (id, user_id, story_id, source_character_id, target_character_id, affinity, trust, label, valid_from_turn, reason, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').run('rel-1', 'user-owner', source.id, 'char-1', 'char-2', 0.3, 0.4, 'Desconfiança', 1, 'Mentira', 1000);

    const duplicate = duplicateStoryInDatabase(db, 'user-owner', source.id, 'História duplicada');
    assert.notEqual(duplicate.id, source.id);
    assert.equal(duplicate.title, 'História duplicada');
    assert.equal(duplicate.chatCustomInstruction, source.chatCustomInstruction);
    assert.equal(duplicate.chatGoldenRules?.[0].text, source.chatGoldenRules?.[0].text);
    assert.notEqual(duplicate.characters[0].id, source.characters[0].id);
    assert.notEqual(duplicate.messages[0].id, source.messages[0].id);
    assert.equal(duplicate.messages[0].mentionedCharacterIds?.length, 2);
    assert.equal(duplicate.scenePanel?.locationId, duplicate.locations?.[0].id);
    assert.equal(duplicate.locations?.[0].links[0].characterId, duplicate.characters[0].id);
    assert.equal(duplicate.chatGoldenRules?.[0].characterIds?.[0], duplicate.characters[1].id);

    const duplicateMemory = db.prepare('SELECT story_id, character_id, target_character_id, source_message_id FROM narrative_memories WHERE story_id = ?').get(duplicate.id) as Record<string, string>;
    assert.equal(duplicateMemory.story_id, duplicate.id);
    assert.equal(duplicateMemory.character_id, duplicate.characters[0].id);
    assert.equal(duplicateMemory.target_character_id, duplicate.characters[1].id);
    assert.equal(duplicateMemory.source_message_id, duplicate.messages[0].id);

    const originalJson = JSON.parse((db.prepare('SELECT data_json FROM stories WHERE id = ?').get(source.id) as { data_json: string }).data_json) as Story;
    const duplicateJson = JSON.parse((db.prepare('SELECT data_json FROM stories WHERE id = ?').get(duplicate.id) as { data_json: string }).data_json) as Story;
    duplicateJson.chatGoldenRules![0].text = 'Alteração somente na cópia';
    assert.equal(originalJson.chatGoldenRules?.[0].text, 'Rafael não sabe do segredo.');
    assert.notEqual(duplicateJson.chatGoldenRules?.[0].text, originalJson.chatGoldenRules?.[0].text);
    assert.equal((db.prepare('SELECT COUNT(*) AS count FROM narrative_character_beliefs WHERE story_id = ?').get(duplicate.id) as { count: number }).count, 1);
    assert.equal((db.prepare('SELECT COUNT(*) AS count FROM narrative_relationship_states WHERE story_id = ?').get(duplicate.id) as { count: number }).count, 1);
  } finally {
    cleanup();
  }
});

test('duplicateStoryInDatabase never copies pending narrative jobs', () => {
  const { db, cleanup } = createTempDb();
  try {
    const source = sourceStory();
    db.prepare('INSERT INTO stories (id, user_id, kind, data_json, archived, version, deleted_at, updated_at) VALUES (?, ?, ?, ?, 0, 1, NULL, ?)').run(source.id, 'user-owner', source.kind, JSON.stringify(source), source.updatedAt);
    db.prepare('INSERT INTO narrative_memory_jobs (id, user_id, story_id, event_id, job_type, fingerprint, status, available_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').run('job-1', 'user-owner', source.id, 'event-1', 'extract', 'fingerprint-1', 'queued', 1000, 1000, 1000);
    const duplicate = duplicateStoryInDatabase(db, 'user-owner', source.id);
    assert.equal((db.prepare('SELECT COUNT(*) AS count FROM narrative_memory_jobs WHERE story_id = ?').get(duplicate.id) as { count: number }).count, 0);
    assert.equal((db.prepare('SELECT COUNT(*) AS count FROM narrative_memory_jobs WHERE story_id = ?').get(source.id) as { count: number }).count, 1);
  } finally {
    cleanup();
  }
});
