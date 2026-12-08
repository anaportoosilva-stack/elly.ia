import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { migrateSchema } from '../server/db';
import {
  addCharacterEvolution,
  cloneStoryNarrativeState,
  correctCharacterEvolution,
  listCharacterEvolutions,
} from '../server/memoryExtractor';
import {
  exportUserWorkspaceJson,
  restoreUserWorkspaceJson,
} from '../server/backup';
import {
  buildEvolutionCanonicalKey,
  findMatchingEvolutionTrack,
  formatEvolutionValueTrail,
  getEvolutionAspectLabel,
  normalizeEvolutionDimension,
} from '../src/utils/evolutionTimeline';

function createTempSqliteDb() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'elly-evo-test-'));
  const dbPath = path.join(dir, 'test.sqlite');
  const db = new DatabaseSync(dbPath);
  migrateSchema(db);
  const userId = 'user-evo-test';
  db.prepare(
    `INSERT INTO users (id, email, name, password_hash, profile_json, created_at)
     VALUES (?, 'evo@test.local', 'Ana', 'hash', '{}', ?)`,
  ).run(userId, Date.now());
  return { dir, dbPath, db, userId };
}

test('pure helpers: canonical key normalization & aspect aliases prevent accidental duplicates', () => {
  assert.equal(normalizeEvolutionDimension('Confiança'), 'confianca');
  assert.equal(normalizeEvolutionDimension('Ciúme'), 'ciume');
  assert.equal(normalizeEvolutionDimension('Vínculo emocional'), 'vinculo_emocional');
  assert.equal(normalizeEvolutionDimension('Segredos e revelações'), 'segredo');
  assert.equal(getEvolutionAspectLabel('confianca'), 'Confiança');

  const k1 = buildEvolutionCanonicalKey('Jungkook', 'confianca', 'Ana');
  const k2 = buildEvolutionCanonicalKey('  jungkook ', 'Confiança', ' ana ', 'Confiança');
  assert.equal(k1, k2);

  const kOtherTarget = buildEvolutionCanonicalKey('Jungkook', 'confianca', 'Minho');
  assert.notEqual(k1, kOtherTarget);
});

test('mandatory 7-step flow: 80 -> 10 -> 35 keeps 1 single record, full chronological history, and persists across DB close & reopen', () => {
  const { dir, dbPath, db, userId } = createTempSqliteDb();
  const storyId = 'story-7-step';

  try {
    // 1. Create confianca record (80)
    const step1 = addCharacterEvolution(db, userId, {
      storyId,
      characterName: 'Jungkook',
      targetCharacterName: 'Ana',
      dimension: 'confianca',
      newState: 'Confiança elevada e parceria aberta',
      trustScore: 80,
      triggerReason: 'Compartilharam segredos importantes',
      triggerEvent: 'Pacto no estúdio à noite',
      sceneReference: 'Cena do estúdio',
      inStoryDate: 'Dia 3 · Noite',
      status: 'confirmada',
      createdAt: 1000,
    });

    // 2. Update from 80 to 10
    const step2 = addCharacterEvolution(db, userId, {
      storyId,
      characterName: 'Jungkook',
      targetCharacterName: 'Ana',
      dimension: 'confianca',
      newState: 'Confiança severamente quebrada',
      trustScore: 10,
      triggerReason: 'Sentiu-se traído após descobrir a omissão',
      triggerEvent: 'Confissão de traição feita por Ana',
      sceneReference: 'Discussão no apartamento',
      inStoryDate: 'Dia 5 · Madrugada',
      status: 'confirmada',
      createdAt: 2000,
    });

    // 3. Update from 10 to 35
    const step3 = addCharacterEvolution(db, userId, {
      storyId,
      characterName: 'Jungkook',
      targetCharacterName: 'Ana',
      dimension: 'confianca',
      newState: 'Recuperação parcial e cautelosa',
      trustScore: 35,
      triggerReason: 'Reconheceu sinceridade no pedido de desculpas',
      triggerEvent: 'Conversa franca sob a chuva',
      sceneReference: 'Varanda do prédio',
      inStoryDate: 'Dia 8 · Tarde',
      status: 'confirmada',
      createdAt: 3000,
    });

    // 4. Confirm there is ONLY ONE record
    assert.equal(step2.id, step1.id);
    assert.equal(step3.id, step1.id);
    const listBeforeClose = listCharacterEvolutions(db, userId, storyId);
    assert.equal(listBeforeClose.length, 1);

    // 5. Confirm all 3 stages (80, 10, 35) are present chronologically
    const histBeforeClose = listBeforeClose[0].history || [];
    assert.equal(histBeforeClose.length, 3);
    assert.deepEqual(
      histBeforeClose.map((h) => [h.previousValue ?? null, h.newValue]),
      [
        [null, 80],
        [80, 10],
        [10, 35],
      ],
    );
    assert.equal(histBeforeClose[1].previousState, 'Confiança elevada e parceria aberta');
    assert.equal(histBeforeClose[1].newState, 'Confiança severamente quebrada');
    assert.equal(histBeforeClose[1].triggerEvent, 'Confissão de traição feita por Ana');
    assert.equal(histBeforeClose[2].previousState, 'Confiança severamente quebrada');
    assert.equal(histBeforeClose[2].newState, 'Recuperação parcial e cautelosa');
    assert.equal(formatEvolutionValueTrail(listBeforeClose[0]), '80/100 → 10/100 → 35/100');

    // 6. Close and reopen the database (simulating closing & reopening the story/app)
    db.close();
    const reopened = new DatabaseSync(dbPath);
    try {
      migrateSchema(reopened);
      const listAfterReopen = listCharacterEvolutions(reopened, userId, storyId);

      // 7. Confirm current value remains 35 and full history remains available
      assert.equal(listAfterReopen.length, 1);
      assert.equal(listAfterReopen[0].trustScore, 35);
      assert.equal(listAfterReopen[0].newState, 'Recuperação parcial e cautelosa');
      assert.equal(listAfterReopen[0].history?.length, 3);
      assert.deepEqual(
        listAfterReopen[0].history?.map((h) => h.newValue),
        [80, 10, 35],
      );
      assert.equal(
        findMatchingEvolutionTrack(listAfterReopen, {
          characterName: 'jungkook',
          dimension: 'confianca',
          targetCharacterName: 'ana',
        })?.id,
        step1.id,
      );
    } finally {
      reopened.close();
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('natural oscillation returning to a previous value (80 -> 10 -> 35 -> 80) is allowed in 1 record with 4 steps', () => {
  const { dir, db, userId } = createTempSqliteDb();
  const storyId = 'story-oscillation';

  try {
    addCharacterEvolution(db, userId, {
      storyId,
      characterName: 'Jungkook',
      targetCharacterName: 'Ana',
      dimension: 'confianca',
      newState: 'Confiança plena',
      trustScore: 80,
      status: 'confirmada',
      createdAt: 1000,
    });
    addCharacterEvolution(db, userId, {
      storyId,
      characterName: 'Jungkook',
      targetCharacterName: 'Ana',
      dimension: 'confianca',
      newState: 'Desconfiança extrema',
      trustScore: 10,
      status: 'confirmada',
      createdAt: 2000,
    });
    addCharacterEvolution(db, userId, {
      storyId,
      characterName: 'Jungkook',
      targetCharacterName: 'Ana',
      dimension: 'confianca',
      newState: 'Reaproximação lenta',
      trustScore: 35,
      status: 'confirmada',
      createdAt: 3000,
    });
    const returned = addCharacterEvolution(db, userId, {
      storyId,
      characterName: 'Jungkook',
      targetCharacterName: 'Ana',
      dimension: 'confianca',
      newState: 'Confiança plena',
      trustScore: 80,
      triggerReason: 'Ana provou sua lealdade no momento crítico',
      status: 'confirmada',
      createdAt: 4000,
    });

    const tracks = listCharacterEvolutions(db, userId, storyId);
    assert.equal(tracks.length, 1);
    assert.equal(returned.trustScore, 80);
    assert.equal(returned.history?.length, 4);
    assert.deepEqual(
      returned.history?.map((h) => h.newValue),
      [80, 10, 35, 80],
    );
  } finally {
    db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('manual correction preserves all prior history and marks source as manual_correction', () => {
  const { dir, db, userId } = createTempSqliteDb();
  const storyId = 'story-correction';

  try {
    const initial = addCharacterEvolution(db, userId, {
      storyId,
      characterName: 'Jungkook',
      targetCharacterName: 'Ana',
      dimension: 'ciume',
      newState: 'Ciúme moderado',
      trustScore: 45,
      triggerReason: 'Viu Ana conversando com outro colega',
      status: 'inferida',
      source: 'ai',
      createdAt: 1000,
    });

    const corrected = correctCharacterEvolution(db, userId, storyId, initial.id, {
      newState: 'Ciúme contido e silencioso',
      trustScore: 60,
      triggerReason: 'Ajuste manual da autora para refletir o subtexto da cena',
      triggerEvent: 'Troca de olhares no jantar',
      sceneReference: 'Jantar no restaurante',
      createdAt: 2000,
    });

    assert.ok(corrected);
    assert.equal(corrected.id, initial.id);
    assert.equal(corrected.trustScore, 60);
    assert.equal(corrected.newState, 'Ciúme contido e silencioso');
    assert.equal(corrected.status, 'confirmada');
    assert.equal(corrected.history?.length, 2);
    assert.equal(corrected.history?.[0].source, 'ai');
    assert.equal(corrected.history?.[0].newValue, 45);
    assert.equal(corrected.history?.[1].source, 'manual_correction');
    assert.equal(corrected.history?.[1].previousValue, 45);
    assert.equal(corrected.history?.[1].newValue, 60);
    assert.equal(listCharacterEvolutions(db, userId, storyId).length, 1);
  } finally {
    db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('non-destructive migration consolidates legacy duplicate rows into 1 canonical record with preserved history and archive', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'elly-evo-mig-'));
  const dbPath = path.join(dir, 'legacy.sqlite');
  const db = new DatabaseSync(dbPath);
  const userId = 'user-legacy';
  const storyId = 'story-legacy';

  try {
    // Simulate pre-migration legacy schema with 3 duplicate flat rows for the same (character, dimension, target)
    db.exec(`
      PRAGMA foreign_keys = ON;
      CREATE TABLE users (
        id TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, name TEXT NOT NULL,
        password_hash TEXT NOT NULL, profile_json TEXT NOT NULL, created_at INTEGER NOT NULL
      );
      CREATE TABLE character_evolutions (
        id TEXT PRIMARY KEY,
        story_id TEXT NOT NULL,
        branch_id TEXT,
        user_id TEXT NOT NULL,
        character_id TEXT,
        character_name TEXT NOT NULL,
        target_character_name TEXT,
        message_id TEXT,
        dimension TEXT NOT NULL,
        previous_state TEXT,
        new_state TEXT NOT NULL,
        trigger_reason TEXT,
        trust_score INTEGER,
        status TEXT NOT NULL DEFAULT 'confirmada',
        in_story_date TEXT,
        created_at INTEGER NOT NULL,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );
    `);

    db.prepare(
      `INSERT INTO users (id, email, name, password_hash, profile_json, created_at)
       VALUES (?, 'leg@test.local', 'Ana', 'hash', '{}', 100)`,
    ).run(userId);

    const ins = db.prepare(
      `INSERT INTO character_evolutions (
        id, story_id, user_id, character_name, target_character_name, dimension,
        previous_state, new_state, trigger_reason, trust_score, status, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    ins.run('leg-1', storyId, userId, 'Jungkook', 'Ana', 'confianca', null, 'Alta', 'Início', 80, 'confirmada', 1000);
    ins.run('leg-2', storyId, userId, 'Jungkook', 'Ana', 'confianca', 'Alta', 'Quebrada', 'Traição', 10, 'confirmada', 2000);
    ins.run('leg-3', storyId, userId, 'Jungkook', 'Ana', 'confianca', 'Quebrada', 'Parcial', 'Conversa', 35, 'confirmada', 3000);
    // Separate target must NOT be merged
    ins.run('leg-4', storyId, userId, 'Jungkook', 'Minho', 'confianca', null, 'Rivalidade', 'Disputa', 20, 'confirmada', 2500);

    // Run idempotent migration twice to verify safety
    migrateSchema(db);
    migrateSchema(db);

    const tracks = listCharacterEvolutions(db, userId, storyId);
    assert.equal(tracks.length, 2, '3 duplicates for Ana -> 1 canonical track, plus 1 track for Minho');

    const anaTrack = tracks.find((t) => t.targetCharacterName === 'Ana')!;
    assert.equal(anaTrack.trustScore, 35);
    assert.equal(anaTrack.newState, 'Parcial');
    assert.equal(anaTrack.history?.length, 3);
    assert.deepEqual(
      anaTrack.history?.map((h) => [h.previousValue ?? null, h.newValue]),
      [
        [null, 80],
        [80, 10],
        [10, 35],
      ],
    );

    const archived = db
      .prepare('SELECT COUNT(*) AS c FROM character_evolutions_legacy_archive WHERE user_id = ?')
      .get(userId) as { c: number };
    assert.equal(archived.c, 4, 'All 4 original legacy rows must be safely archived before consolidation');
  } finally {
    db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('backup export/restore and branch cloning preserve full chronological evolution history', () => {
  const { dir, db, userId } = createTempSqliteDb();
  const storyId = 'story-bkp-evo';
  const branchId = 'story-branch-evo';

  try {
    addCharacterEvolution(db, userId, {
      storyId,
      characterName: 'Jungkook',
      targetCharacterName: 'Ana',
      dimension: 'desejo',
      newState: 'Tensão contida',
      trustScore: 70,
      triggerReason: 'Olhar prolongado',
      status: 'confirmada',
      createdAt: 1000,
    });
    addCharacterEvolution(db, userId, {
      storyId,
      characterName: 'Jungkook',
      targetCharacterName: 'Ana',
      dimension: 'desejo',
      newState: 'Desejo explícito',
      trustScore: 95,
      triggerReason: 'Reencontro no corredor',
      status: 'confirmada',
      createdAt: 2000,
    });

    // Clone to branch and verify branch has independent full history
    cloneStoryNarrativeState(db, userId, storyId, branchId);
    const branchTracks = listCharacterEvolutions(db, userId, branchId);
    assert.equal(branchTracks.length, 1);
    assert.equal(branchTracks[0].history?.length, 2);
    assert.deepEqual(branchTracks[0].history?.map((h) => h.newValue), [70, 95]);

    // Export full workspace JSON, delete evolutions, restore, and verify history restored intact
    const exported = exportUserWorkspaceJson(db, userId);
    assert.equal(exported.characterEvolutions?.length, 2); // story + branch
    const origExported = exported.characterEvolutions?.find((e) => e.storyId === storyId);
    assert.equal(origExported?.history?.length, 2);

    db.prepare('DELETE FROM character_evolutions WHERE user_id = ?').run(userId);
    assert.equal(listCharacterEvolutions(db, userId, storyId).length, 0);

    const restored = restoreUserWorkspaceJson(db, userId, exported, {
      backupsDir: path.join(dir, 'backups'),
    });
    assert.equal(restored.evolutionsRestored, 2);

    const afterRestore = listCharacterEvolutions(db, userId, storyId);
    assert.equal(afterRestore.length, 1);
    assert.equal(afterRestore[0].trustScore, 95);
    assert.equal(afterRestore[0].history?.length, 2);
    assert.deepEqual(afterRestore[0].history?.map((h) => h.newValue), [70, 95]);
  } finally {
    db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
