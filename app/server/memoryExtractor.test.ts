import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { migrateSchema } from './db';
import {
  addCharacterEvolution,
  claimNarrativeMemoryJob,
  cloneStoryNarrativeState,
  finishNarrativeMemoryJob,
  listCharacterEvolutions,
  listNarrativeMemories,
  listNarrativeMemoryVersions,
  restoreNarrativeMemoryVersion,
  saveScenePanel,
  softDeleteNarrativeMemory,
  upsertNarrativeMemory,
} from './memoryExtractor';

function setupDb() {
  const database = new DatabaseSync(':memory:');
  migrateSchema(database);
  database
    .prepare('INSERT INTO users (id, email, name, password_hash, profile_json, created_at) VALUES (?, ?, ?, ?, ?, ?)')
    .run('u1', 'owner@test.com', 'Ana', 'hash', '{}', Date.now());
  return database;
}

test('upsertNarrativeMemory deduplicates, detects contradictions, versions edits, and clones cleanly to branches', () => {
  const database = setupDb();

  const first = upsertNarrativeMemory(database, 'u1', {
    storyId: 'st-1',
    dimension: 'conhecimento',
    characterName: 'Jungkook',
    importance: 'alta',
    status: 'confirmada',
    pinned: true,
    witnesses: ['Jungkook'],
    excludedCharacters: ['IU'],
    knowledgePolarity: 'nao_sabe',
    knowledgeState: 'desconhece',
    unresolved: true,
    emotionalImpact: 5,
    tags: ['segredo'],
    content: 'Jungkook desconhece o contrato secreto da gravadora.',
  });
  assert.equal(first.deduplicated, false);

  // Near-identical duplicate is skipped
  const dup = upsertNarrativeMemory(database, 'u1', {
    storyId: 'st-1',
    dimension: 'conhecimento',
    characterName: 'Jungkook',
    content: 'Jungkook desconhece o contrato secreto da gravadora',
  });
  assert.equal(dup.deduplicated, true);

  // Opposing statement flags contradiction without overwriting first memory
  const opposite = upsertNarrativeMemory(database, 'u1', {
    storyId: 'st-1',
    dimension: 'conhecimento',
    characterName: 'Jungkook',
    content: 'Jungkook sempre sabe sobre o contrato secreto da gravadora.',
  });
  assert.equal(opposite.deduplicated, false);
  assert.equal((opposite.item.contradictions || []).length >= 1, true);

  // Edit creates version history & allows non-destructive restore
  const edited = upsertNarrativeMemory(database, 'u1', {
    id: first.item.id,
    storyId: 'st-1',
    content: 'Versão editada do conhecimento.',
  });
  assert.equal(edited.item.version, 2);
  const versions = listNarrativeMemoryVersions(database, 'u1', first.item.id);
  assert.equal(versions.length, 1);

  const restored = restoreNarrativeMemoryVersion(database, 'u1', first.item.id, versions[0].id);
  assert.equal(restored?.content, 'Jungkook desconhece o contrato secreto da gravadora.');
  assert.deepEqual(restored?.witnesses, ['Jungkook']);
  assert.deepEqual(restored?.excludedCharacters, ['IU']);
  assert.equal(restored?.knowledgeState, 'desconhece');
  assert.equal(restored?.knowledgePolarity, 'nao_sabe');
  assert.equal(restored?.emotionalImpact, 5);
  assert.equal(restored?.unresolved, true);

  // Add scene panel + character evolution and clone to branch
  saveScenePanel(database, 'u1', 'st-1', {
    location: 'Auditório do hotel',
    currentSceneSummary: 'Reunião convocada por Thomas Wang',
    previousScenes: [],
    presentCharacters: ['Jungkook', 'Thomas Wang'],
    absentCharacters: ['Gabriella', 'IU'],
    characterStatuses: [],
    activeRelationships: [],
    pendingEvents: [],
    confirmedFields: { location: 'confirmada' },
    updatedAt: 1000,
  });

  addCharacterEvolution(database, 'u1', {
    storyId: 'st-1',
    characterName: 'Jungkook',
    dimension: 'confianca',
    previousState: 'Desconfiado',
    newState: 'Em alerta com a chegada da intérprete',
    trustScore: 35,
    status: 'confirmada',
  });

  cloneStoryNarrativeState(database, 'u1', 'st-1', 'st-branch-1');
  assert.equal(listNarrativeMemories(database, 'u1', 'st-branch-1').length, 2);
  assert.equal(listCharacterEvolutions(database, 'u1', 'st-branch-1').length, 1);

  assert.equal(softDeleteNarrativeMemory(database, 'u1', opposite.item.id), true);
  assert.equal(listNarrativeMemories(database, 'u1', 'st-1').length, 1);
  const deletedVersions = listNarrativeMemoryVersions(database, 'u1', opposite.item.id);
  assert.equal(deletedVersions.length >= 1, true);
  const restoredDeleted = restoreNarrativeMemoryVersion(database, 'u1', opposite.item.id, deletedVersions[0].id);
  assert.equal(restoredDeleted?.content, opposite.item.content);
  assert.equal(listNarrativeMemories(database, 'u1', 'st-1').length, 2);
});

test('fila 4D impede dois claims para o mesmo turno e deduplica após sucesso', () => {
  const database = setupDb();
  const story = {
    id: 'st-queue',
    version: 1,
    messages: [{ id: 'msg-queue-1', role: 'user', content: 'Cena única', createdAt: Date.now() }],
  } as never;

  const first = claimNarrativeMemoryJob(database, 'u1', story);
  const second = claimNarrativeMemoryJob(database, 'u1', story);
  assert.equal(first.claimed, true);
  assert.equal(second.claimed, false);
  assert.equal(second.status, 'running');

  finishNarrativeMemoryJob(database, first.id, { ok: true });
  const afterSuccess = claimNarrativeMemoryJob(database, 'u1', story);
  assert.equal(afterSuccess.claimed, false);
  assert.equal(afterSuccess.status, 'succeeded');

  const row = database
    .prepare('SELECT attempts FROM narrative_memory_jobs WHERE id = ?')
    .get(first.id) as { attempts: number };
  assert.equal(row.attempts, 1);
});
