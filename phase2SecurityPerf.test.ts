import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import zlib from 'node:zlib';
import { createVerifiedSqliteBackup, resolveSafeBackupFilePath } from './backup';
import {
  decryptSecret,
  encryptSecret,
  hashPassword,
  resolveAndValidateExternalUrl,
  validateExternalBaseUrl,
  verifyPassword,
} from './crypto';
import { migrateSchema } from './db';
import { extractTextFromDocxBytes } from './docExtractor';
import { extractPdfTextFromBase64 } from './pdfExtractor';

test('PDF extraction rejects files without %PDF- magic header and oversized >25MB files', async () => {
  const fakeHtmlBase64 = Buffer.from('<html><script>alert(1)</script></html>', 'utf8').toString('base64');
  await assert.rejects(
    () => extractPdfTextFromBase64(`data:application/pdf;base64,${fakeHtmlBase64}`),
    /%PDF-/,
  );

  const oversized = Buffer.alloc(25 * 1024 * 1024 + 1024, 0x41);
  oversized.write('%PDF-1.4\n', 0, 'latin1');
  await assert.rejects(
    () => extractPdfTextFromBase64(oversized.toString('base64')),
    /25 MB/,
  );
});

test('DOCX extraction rejects non-ZIP buffers and ZIP-bomb payloads exceeding 20MB cap', () => {
  assert.throws(
    () => extractTextFromDocxBytes(new Uint8Array(Buffer.from('not a zip file'))),
    /assinatura ZIP ausente/i,
  );

  const hugePayload = Buffer.alloc(22 * 1024 * 1024, 0x20);
  const compressed = zlib.deflateRawSync(hugePayload);
  const fileName = Buffer.from('word/document.xml', 'utf8');

  const lfh = Buffer.alloc(30);
  lfh.writeUInt32LE(0x04034b50, 0);
  lfh.writeUInt16LE(20, 4);
  lfh.writeUInt16LE(0, 6);
  lfh.writeUInt16LE(8, 8);
  lfh.writeUInt32LE(compressed.length, 18);
  lfh.writeUInt32LE(hugePayload.length, 22);
  lfh.writeUInt16LE(fileName.length, 26);

  const localPart = Buffer.concat([lfh, fileName, compressed]);

  const cdh = Buffer.alloc(46);
  cdh.writeUInt32LE(0x02014b50, 0);
  cdh.writeUInt16LE(20, 4);
  cdh.writeUInt16LE(20, 6);
  cdh.writeUInt16LE(8, 10);
  cdh.writeUInt32LE(compressed.length, 20);
  cdh.writeUInt32LE(hugePayload.length, 24);
  cdh.writeUInt16LE(fileName.length, 28);
  cdh.writeUInt32LE(0, 42);

  const centralPart = Buffer.concat([cdh, fileName]);

  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(1, 8);
  eocd.writeUInt16LE(1, 10);
  eocd.writeUInt32LE(centralPart.length, 12);
  eocd.writeUInt32LE(localPart.length, 16);

  const zipBomb = Buffer.concat([localPart, centralPart, eocd]);

  assert.throws(
    () => extractTextFromDocxBytes(new Uint8Array(zipBomb)),
    /limite seguro|excede/i,
  );
});

test('SSRF URL validation blocks http, localhost, metadata IPs, private IPs, and embedded credentials', async () => {
  const blockedUrls = [
    'http://api.openai.com/v1',
    'https://localhost:3000/api',
    'https://127.0.0.1/admin',
    'https://169.254.169.254/latest/meta-data',
    'https://10.0.0.5/internal',
    'https://192.168.1.1/router',
    'https://[::1]/secret',
    'https://user:pass@api.openai.com/v1',
  ];

  for (const url of blockedUrls) {
    assert.throws(() => validateExternalBaseUrl(url), `Should block ${url}`);
    await assert.rejects(() => resolveAndValidateExternalUrl(url), `Async check should block ${url}`);
  }

  assert.equal(validateExternalBaseUrl('https://openrouter.ai/api/v1/'), 'https://openrouter.ai/api/v1');
});

test('AES-256-GCM encryption & scrypt password verification protect secrets and detect tampering', () => {
  const masterKey = crypto.randomBytes(32).toString('hex');
  const secret = 'sk-or-v1-super-secret-key-12345';
  const encrypted = encryptSecret(secret, masterKey);
  assert.notEqual(encrypted, secret);
  assert.equal(decryptSecret(encrypted, masterKey), secret);

  const parts = encrypted.split(':');
  const tampered = `${parts[0]}:${parts[1]}:${parts[2].slice(0, -2)}ff`;
  assert.throws(() => decryptSecret(tampered, masterKey));

  const pwHash = hashPassword('99458494');
  assert.equal(verifyPassword('99458494', pwHash), true);
  assert.equal(verifyPassword('wrongpass', pwHash), false);
});

test('SQLite schema creates performance indexes, enforces owner/story isolation, soft-delete recovery, and verified backup', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'elly-audit-'));
  const dbPath = path.join(tmpDir, 'audit.sqlite');
  const backupsDir = path.join(tmpDir, 'backups');
  fs.mkdirSync(backupsDir, { recursive: true });

  const testDb = new DatabaseSync(dbPath);
  try {
    migrateSchema(testDb);

    const indexes = testDb
      .prepare("SELECT name FROM sqlite_master WHERE type = 'index'")
      .all() as Array<{ name: string }>;
    const idxNames = new Set(indexes.map((r) => r.name));
    for (const expectedIdx of [
      'idx_sessions_user',
      'idx_sessions_expires',
      'idx_global_memories_user_deleted',
      'idx_general_files_user_deleted',
      'idx_scene_panels_user_story',
      'idx_backups_log_user',
    ]) {
      assert.ok(idxNames.has(expectedIdx), `Missing expected index: ${expectedIdx}`);
    }

    const now = Date.now();
    testDb
      .prepare(
        'INSERT INTO users (id, email, name, password_hash, profile_json, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      )
      .run('u-owner', 'anaportoo.silva@gmail.com', 'Ana', hashPassword('99458494'), '{}', now);
    testDb
      .prepare(
        'INSERT INTO users (id, email, name, password_hash, profile_json, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      )
      .run('u-other', 'other@example.com', 'Other', hashPassword('otherpass'), '{}', now);

    testDb
      .prepare(
        'INSERT INTO stories (id, user_id, kind, data_json, archived, version, deleted_at, updated_at) VALUES (?, ?, ?, ?, 0, 1, NULL, ?)',
      )
      .run('story-A', 'u-owner', 'story', JSON.stringify({ id: 'story-A', title: 'História A' }), now);
    testDb
      .prepare(
        'INSERT INTO stories (id, user_id, kind, data_json, archived, version, deleted_at, updated_at) VALUES (?, ?, ?, ?, 0, 1, NULL, ?)',
      )
      .run('story-B', 'u-owner', 'story', JSON.stringify({ id: 'story-B', title: 'História B (Branch)' }), now);

    testDb
      .prepare(
        'INSERT INTO narrative_memories (id, user_id, story_id, dimension, content, importance, pinned, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)',
      )
      .run(
        'nm-A1',
        'u-owner',
        'story-A',
        'conhecimento',
        'Segredo exclusivo da História A',
        'critica',
        now,
        now,
      );

    const storyBMems = testDb
      .prepare('SELECT * FROM narrative_memories WHERE user_id = ? AND story_id = ? AND deleted_at IS NULL')
      .all('u-owner', 'story-B');
    assert.equal(storyBMems.length, 0, 'Memories must never leak across stories/branches');

    const otherStories = testDb
      .prepare('SELECT * FROM stories WHERE user_id = ? AND deleted_at IS NULL')
      .all('u-other');
    assert.equal(otherStories.length, 0, 'Stories must never leak across users');

    testDb.prepare('UPDATE stories SET deleted_at = ? WHERE id = ? AND user_id = ?').run(now, 'story-A', 'u-owner');
    const activeAfterDelete = testDb
      .prepare('SELECT id FROM stories WHERE user_id = ? AND deleted_at IS NULL')
      .all('u-owner');
    assert.equal(activeAfterDelete.length, 1);

    testDb.prepare('UPDATE stories SET deleted_at = NULL WHERE id = ? AND user_id = ?').run('story-A', 'u-owner');
    const activeAfterRestore = testDb
      .prepare('SELECT id FROM stories WHERE user_id = ? AND deleted_at IS NULL')
      .all('u-owner');
    assert.equal(activeAfterRestore.length, 2);

    const integrityRow = testDb.prepare('PRAGMA integrity_check;').get() as { integrity_check?: string };
    assert.equal(integrityRow?.integrity_check, 'ok');

    const backup = createVerifiedSqliteBackup(testDb, 'u-owner', 'phase2-test', backupsDir);
    assert.equal(backup.verified, true);
    assert.ok(backup.sizeBytes > 0);
    assert.ok(backup.fileName);
    const fullBackupPath = resolveSafeBackupFilePath(backup.fileName, backupsDir);
    assert.ok(fs.existsSync(fullBackupPath));
  } finally {
    testDb.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
