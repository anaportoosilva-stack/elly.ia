import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { migrateSchema } from './db';
import {
  listStoryVersions,
  listTrash,
  restoreStoryVersion,
  restoreTrashItem,
  saveCharacterSafe,
  saveStorySafe,
  softDeleteCharacter,
  softDeleteMessage,
  softDeleteStory,
} from './storageSafety';
import { Character, Story } from '../src/types/elly';

function setupDb() {
  const database = new DatabaseSync(':memory:');
  migrateSchema(database);
  database
    .prepare(
      'INSERT INTO users (id, email, name, password_hash, profile_json, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    )
    .run('u1', 'owner@test.com', 'Ana', 'hash', '{}', Date.now());
  database
    .prepare(
      'INSERT INTO users (id, email, name, password_hash, profile_json, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    )
    .run('u2', 'other@test.com', 'Outro', 'hash', '{}', Date.now());
  return database;
}

function makeStory(id = 'st-1'): Story {
  return {
    id,
    kind: 'story',
    title: 'Noite em Seul',
    universe: 'Original',
    folder: '',
    synopsis: 'Sinopse inicial',
    writingMode: 'Drama',
    canonSystem: 'Original',
    startingPoint: 'Terraço',
    userCharacter: 'Ana',
    permanentInstructions: '',
    essentialRules: '',
    responseSize: 'media',
    perspective: 'primeira',
    narrativeStyle: 'Intenso',
    intensity: 2,
    creativeFreedom: 'madura',
    isAdult20: false,
    contentWarnings: '',
    provider: 'gemini',
    model: 'gemini-3.8-flash',
    useDefaultKey: false,
    creativity: 0.8,
    detailLevel: 'profundo',
    narratorColor: '#C084FC',
    tags: [],
    characters: [],
    memories: [],
    messages: [
      { id: 'm1', role: 'user', content: 'Primeira cena', createdAt: 1000 },
      { id: 'm2', role: 'assistant', content: 'Resposta da cena', createdAt: 2000 },
    ],
    chatMode: 'geral',
    chatCustomInstruction: '',
    chatAmigo: false,
    archived: false,
    favorite: false,
    createdAt: 1000,
    updatedAt: 2000,
  };
}

function makeChar(id = 'ch-1'): Character {
  return {
    id,
    name: 'Lyn',
    age: '25',
    universe: 'Original',
    category: 'OC',
    favorite: false,
    nickname: '',
    characteristics: '',
    personality: 'Observadora',
    physicalDescription: '',
    behaviors: '',
    history: '',
    abilities: '',
    limits: '',
    relationships: '',
    secrets: '',
    speechStyle: '',
    likes: '',
    dislikes: '',
    additionalInfo: '',
    relevantConditions: '',
    vicesAndHabits: '',
    objectivesAndMotivations: '',
    customPrompt: '',
    exclusiveInstructions: '',
    color: '#C084FC',
    tags: [],
    attachments: [],
    updatedAt: 1000,
  };
}

test('saveStorySafe enforces ownership, optimistic version lock, snapshots and non-destructive restore', () => {
  const database = setupDb();
  const s1 = makeStory();

  const created = saveStorySafe(database, 'u1', s1);
  assert.equal(created.ok, true);
  if (!created.ok) return;
  assert.equal(created.version, 1);

  // Foreign user cannot overwrite
  const foreign = saveStorySafe(database, 'u2', s1);
  assert.equal(foreign.ok, false);
  if (!foreign.ok) assert.equal(foreign.reason, 'forbidden');

  // Update with expectedVersion = 1 succeeds and bumps version to 2
  const updated = saveStorySafe(
    database,
    'u1',
    {
      ...created.record,
      messages: [
        ...created.record.messages,
        { id: 'm3', role: 'user', content: 'Nova mensagem importante', createdAt: 3000 },
      ],
    },
    { expectedVersion: 1 },
  );
  assert.equal(updated.ok, true);
  if (!updated.ok) return;
  assert.equal(updated.version, 2);

  // Stale client with expectedVersion = 1 gets conflict instead of silent overwrite
  const stale = saveStorySafe(database, 'u1', created.record, { expectedVersion: 1 });
  assert.equal(stale.ok, false);
  if (!stale.ok) {
    assert.equal(stale.reason, 'stale');
    assert.equal(stale.currentVersion, 2);
  }

  // Restore snapshot v1 without destroying v2 (creates backup snapshot of v2 first!)
  const versions = listStoryVersions(database, 'u1', s1.id);
  assert.equal(versions.length >= 1, true);
  const restored = restoreStoryVersion(database, 'u1', s1.id, versions[0].id);
  assert.ok(restored);
  assert.equal(restored.messages.length, 2);
  const versionsAfterRestore = listStoryVersions(database, 'u1', s1.id);
  assert.equal(versionsAfterRestore.length >= 2, true);
});

test('softDelete and restoreTrashItem recover stories, characters and messages without data loss', () => {
  const database = setupDb();
  const st = saveStorySafe(database, 'u1', makeStory());
  const ch = saveCharacterSafe(database, 'u1', makeChar());
  assert.equal(st.ok && ch.ok, true);

  // Soft delete single message
  const msgDel = softDeleteMessage(database, 'u1', 'st-1', 'm2');
  assert.equal(msgDel.ok, true);
  assert.equal(msgDel.story?.messages.length, 1);

  let trash = listTrash(database, 'u1');
  assert.equal(trash.messages.length, 1);

  const msgRestore = restoreTrashItem(database, 'u1', { kind: 'message', id: trash.messages[0].id });
  assert.equal(msgRestore.ok, true);
  assert.equal(msgRestore.story?.messages.length, 2);

  // Soft delete story & character then restore
  assert.equal(softDeleteStory(database, 'u1', 'st-1'), true);
  assert.equal(softDeleteCharacter(database, 'u1', 'ch-1'), true);
  trash = listTrash(database, 'u1');
  assert.equal(trash.stories.length, 1);
  assert.equal(trash.characters.length, 1);

  assert.equal(restoreTrashItem(database, 'u1', { kind: 'story', id: 'st-1' }).ok, true);
  assert.equal(restoreTrashItem(database, 'u1', { kind: 'character', id: 'ch-1' }).ok, true);
  trash = listTrash(database, 'u1');
  assert.equal(trash.stories.length, 0);
  assert.equal(trash.characters.length, 0);
});
