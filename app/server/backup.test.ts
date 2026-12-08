import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { migrateSchema } from './db';
import {
  createVerifiedSqliteBackup,
  exportUserWorkspaceJson,
  listBackups,
  restoreUserWorkspaceJson,
} from './backup';
import { saveStorySafe } from './storageSafety';
import { Story } from '../src/types/elly';

function makeMinimalStory(id: string, title: string): Story {
  return {
    id,
    kind: 'story',
    title,
    universe: 'Original',
    folder: '',
    synopsis: 'Sinopse',
    writingMode: 'Drama',
    canonSystem: 'Original',
    startingPoint: 'Sala',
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
    messages: [{ id: 'm1', role: 'user', content: 'Cena teste', createdAt: 1000 }],
    chatMode: 'geral',
    chatCustomInstruction: '',
    chatAmigo: false,
    archived: false,
    favorite: false,
    createdAt: 1000,
    updatedAt: 1000,
  };
}

test('createVerifiedSqliteBackup creates valid SQLite snapshot and restoreUserWorkspaceJson preserves existing stories', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'elly-bkp-test-'));
  const dbFile = path.join(tmpDir, 'source.sqlite');
  const backupDir = path.join(tmpDir, 'backups');
  const database = new DatabaseSync(dbFile);
  migrateSchema(database);

  try {
    database
      .prepare('INSERT INTO users (id, email, name, password_hash, profile_json, created_at) VALUES (?, ?, ?, ?, ?, ?)')
      .run('u1', 'owner@test.com', 'Ana', 'hash', '{}', Date.now());

    saveStorySafe(database, 'u1', makeMinimalStory('st-existing', 'História Atual'));

    const snap = createVerifiedSqliteBackup(database, 'u1', 'manual', backupDir);
    assert.equal(snap.verified, true);
    assert.equal(snap.sizeBytes > 0, true);
    assert.equal(listBackups(database, 'u1', backupDir).length, 1);

    const exported = exportUserWorkspaceJson(database, 'u1');
    assert.equal(exported.stories.length, 1);

    // Restore bundle containing an existing story with a missing memory and a brand-new story
    const importedExisting = makeMinimalStory('st-existing', 'Título Antigo Que Não Deve Sobrescrever');
    importedExisting.memories = [
      { id: 'mem-from-backup', category: 'segredo', content: 'Memória salva no backup.', createdAt: 2000 },
    ];
    const restoreRes = restoreUserWorkspaceJson(
      database,
      'u1',
      {
        stories: [
          importedExisting,
          makeMinimalStory('st-imported', 'História Recuperada'),
        ],
      },
      { conflictStrategy: 'keep_existing', backupsDir: backupDir },
    );

    assert.equal(restoreRes.safetyBackup.verified, true);
    assert.equal(restoreRes.storiesRestored, 2);

    const rows = database
      .prepare('SELECT id, data_json FROM stories WHERE user_id = ? ORDER BY id ASC')
      .all('u1') as Array<{ id: string; data_json: string }>;
    assert.equal(rows.length, 2);
    const existingRow = rows.find((r) => r.id === 'st-existing');
    const existingStory = JSON.parse(existingRow!.data_json) as Story;
    assert.equal(existingStory.title, 'História Atual');
    assert.equal(existingStory.memories.some((m) => m.id === 'mem-from-backup'), true);
  } finally {
    database.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
