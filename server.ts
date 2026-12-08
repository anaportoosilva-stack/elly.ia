import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import path from 'node:path';
import express, { NextFunction, Request, Response } from 'express';
import { createServer as createViteServer } from 'vite';
import { CATALOG_MODELS, DEFAULT_USER_PROFILE } from './src/data/presets';
import { getDefaultModelForProvider } from './src/utils/apiKeyDetect';
import {
  BranchComparisonItem,
  BranchDiffReport,
  Character,
  CharacterEvolutionDimension,
  GeneralFileItem,
  GlobalSearchEntityType,
  ProviderId,
  ProviderKeySummary,
  ScenePanelState,
  Story,
  TrashItemKind,
  UserProfile,
} from './src/types/elly';
import {
  executeAiStreamWithFailover,
  executeAiWithFailover,
  fetchProviderModels,
  formatAiError,
  classifyAiFailure,
  ProviderCredentialCandidate,
  testProviderKey,
} from './server/aiProviders';
import {
  createVerifiedSqliteBackup,
  exportUserWorkspaceJson,
  FullWorkspaceBackupBundle,
  listBackups,
  resolveSafeBackupFilePath,
  restoreUserWorkspaceJson,
} from './server/backup';
import {
  fetchPublicFigureProfile,
  searchPublicFigures,
} from './server/celebritySearch';
import { extractDocumentFromBase64 } from './server/docExtractor';
import { extractPdfTextFromBase64 } from './server/pdfExtractor';
import {
  backfillAllSearchIndexes,
  deleteCharacterFromIndex,
  deleteStoryFromIndex,
  queryGlobalSearch,
  reindexStoryNarrativeData,
  reindexUserCharacter,
  reindexUserStory,
} from './server/globalSearch';
import {
  addCharacterEvolution,
  claimNarrativeMemoryJob,
  cloneStoryNarrativeState,
  correctCharacterEvolution,
  deleteCharacterEvolution,
  extractNarrativeUpdatesWithAi,
  finishNarrativeMemoryJob,
  buildEpistemicNarrativeContext,
  getScenePanel,
  listCharacterEvolutions,
  listNarrativeMemories,
  listNarrativeMemoryVersions,
  listOpenRecoveryErrors,
  processPendingNarrativeMemoryJobs,
  resolveRecoveryError,
  restoreNarrativeMemoryVersion,
  saveScenePanel,
  saveScenePanelAndSyncStory,
  softDeleteNarrativeMemory,
  upsertNarrativeMemory,
} from './server/memoryExtractor';
import { loginRateLimiter } from './server/rateLimit';
import { analyzeSimplifiedMaterialWithChunking } from './server/simplifiedExtractor';
import {
  listCharacterVersions,
  listStoryVersions,
  listTrash,
  permanentlyDeleteStory,
  permanentlyEmptyStoryTrash,
  restoreCharacterVersion,
  restoreStoryVersion,
  restoreTrashItem,
  saveCharacterSafe,
  saveGeneralFileSafe,
  saveStorySafe,
  softDeleteAllGlobalMemories,
  softDeleteCharacter,
  softDeleteGeneralFile,
  softDeleteGlobalMemory,
  softDeleteMessage,
  softDeleteStory,
} from './server/storageSafety';
import {
  decryptSecret,
  encryptSecret,
  hashToken,
  maskApiKey,
  resolveAndValidateExternalUrl,
  verifyPassword,
} from './server/crypto';
import {
  checkpointDatabase,
  db,
  getOrCreateMasterKey,
} from './server/db';
import {
  deleteDurableProviderKey,
  deleteDurableProviderKeysByProvider,
  deleteDurableSession,
  deleteDurableUser,
  durableStoreConfigured,
  DurableProviderKeyRecord,
  getDurableConfig,
  getDurableSession,
  getDurableUserByEmail,
  initializeDurableStore,
  listDurableProviderKeys,
  setDurableConfig,
  touchDurableSession,
  upsertDurableProviderKey,
  upsertDurableSession,
  upsertDurableUser,
} from './server/durableStore';
import {
  buildFullSyncSnapshot,
  rehydrateWorkspaceFromDevice,
} from './server/publishSync';
import { duplicateStoryInDatabase } from './server/storyDuplication';
import type { DeviceRehydrationPayload } from './src/utils/publishVault';

const app = express();
app.set('trust proxy', true);

// HTTPS: redireciona HTTP -> HTTPS e envia HSTS. Ativo com FORCE_HTTPS=true (ou em produção, salvo FORCE_HTTPS=false).
// Atrás de proxy/Cloud Run, req.secure vem de X-Forwarded-Proto. O health check nunca é redirecionado.
const FORCE_HTTPS =
  process.env.FORCE_HTTPS === 'true' ||
  (process.env.NODE_ENV === 'production' && process.env.FORCE_HTTPS !== 'false');
app.use((req, res, next) => {
  if (req.secure) {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    next();
    return;
  }
  const hostName = (req.headers.host || '').split(':')[0];
  const isLocal = hostName === 'localhost' || hostName === '127.0.0.1' || hostName === '[::1]';
  if (!FORCE_HTTPS || isLocal || req.path === '/_app/health') {
    next();
    return;
  }
  const host = (req.headers['x-forwarded-host'] as string) || req.headers.host || '';
  res.redirect(308, `https://${host}${req.originalUrl}`);
});

app.use(express.json({ limit: '100mb' }));
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'geolocation=(), camera=()');
  next();
});

app.get('/_app/health', (_req, res) => {
  res.status(200).json({ status: 'ok' });
});

let MASTER_KEY = getOrCreateMasterKey();
const COOKIE_NAME = 'elly_session';
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 365; // 1 year, renewed while the user remains active
const SESSION_RENEW_THRESHOLD_MS = 1000 * 60 * 60 * 24 * 30; // Renew sliding window when < 30 days remain

interface AuthUser {
  id: string;
  email: string;
  name: string;
  profile: UserProfile;
}

interface AuthenticatedRequest extends Request {
  authUser?: AuthUser;
}

function parseCookies(req: Request): Record<string, string> {
  const header = req.headers.cookie;
  if (!header) return {};
  const result: Record<string, string> = {};
  for (const part of header.split(';')) {
    const eq = part.indexOf('=');
    if (eq === -1) continue;
    const key = part.slice(0, eq).trim();
    const val = decodeURIComponent(part.slice(eq + 1).trim());
    result[key] = val;
  }
  return result;
}

function extractRequestToken(req: Request): { token: string; usedCookie: boolean } {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return { token: authHeader.slice(7).trim(), usedCookie: false };
  }
  const cookies = parseCookies(req);
  if (cookies[COOKIE_NAME]) {
    return { token: cookies[COOKIE_NAME], usedCookie: true };
  }
  return { token: '', usedCookie: false };
}

function setSessionCookie(req: Request, res: Response, token: string): void {
  // The public Preview is HTTPS even when the app receives an internal HTTP hop.
  // A forwarded host identifies that public proxy context; do not use Partitioned,
  // because it separates the embedded Preview cookie from the standalone PWA cookie.
  const isPublicHttps =
    req.secure ||
    req.headers['x-forwarded-proto'] === 'https' ||
    Boolean(req.headers['x-forwarded-host']);
  const attrs = [
    `${COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}`,
  ];
  if (isPublicHttps) {
    attrs.push('Secure', 'SameSite=None');
  } else {
    attrs.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', attrs.join('; '));
}

function clearSessionCookie(req: Request, res: Response): void {
  const isPublicHttps =
    req.secure ||
    req.headers['x-forwarded-proto'] === 'https' ||
    Boolean(req.headers['x-forwarded-host']);
  const attrs = [`${COOKIE_NAME}=`, 'Path=/', 'HttpOnly', 'Max-Age=0'];
  if (isPublicHttps) {
    attrs.push('Secure', 'SameSite=None');
  } else {
    attrs.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', attrs.join('; '));
}

function createUserSession(userId: string): string {
  const token = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashToken(token);
  db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)').run(
    tokenHash,
    userId,
    Date.now() + SESSION_TTL_MS,
  );
  return token;
}

// Keep legacy deprecated Gemini model aliases cleanly separated from active Gemini 4 models
const LEGACY_GEMINI_MODELS = new Set([
  'gemini-2.5-flash',
  'gemini-2.5-flash-lite',
  'gemini-2.5-pro',
  'gemini-2.0-flash',
  'gemini-1.5-flash',
  'gemini-1.5-pro',
  'gemini-pro',
]);

function sanitizeUserProfile(profile: UserProfile): UserProfile {
  const provider = profile.defaultProvider || 'gemini';
  const rawModel = (profile.defaultModel || '').trim();
  const isLegacy = !rawModel || LEGACY_GEMINI_MODELS.has(rawModel);
  const defaultModel =
    provider === 'gemini'
      ? isLegacy
        ? 'gemini-3.8-flash'
        : rawModel
      : rawModel && !rawModel.startsWith('gemini-') && !LEGACY_GEMINI_MODELS.has(rawModel)
        ? rawModel
        : getDefaultModelForProvider(provider);
  return {
    ...DEFAULT_USER_PROFILE,
    ...profile,
    defaultProvider: provider,
    defaultModel,
    useDefaultGeminiKey: false,
  };
}

function sanitizeStory(story: Story): Story {
  const provider = story.provider || 'gemini';
  const rawModel = (story.model || '').trim();
  const isLegacy = !rawModel || LEGACY_GEMINI_MODELS.has(rawModel);
  const model =
    provider === 'gemini'
      ? isLegacy
        ? 'gemini-3.8-flash'
        : rawModel
      : rawModel && !rawModel.startsWith('gemini-') && !LEGACY_GEMINI_MODELS.has(rawModel)
        ? rawModel
        : getDefaultModelForProvider(provider);
  return {
    ...story,
    provider,
    model,
    useDefaultKey: false,
  };
}

const DEFAULT_ALLOWED_OWNER_EMAIL = 'anaportoo.silva@gmail.com';
const DEFAULT_OWNER_ID = 'user-2d93dc58-60d7-4649-8ac7-5f3971a02c15';
const DEFAULT_OWNER_BOOTSTRAP_HASH =
  '5cf2cae5cd5545bb74a4b7b1ac2642b7:dda07ca4ed8e3b7034b6e2161aa853f18d99dcb2ebdd71cde9816cdd6d242ad6c3619594271d7e2e255f52e2f84078656bd863826224d16f58962521471d9a5e';

function ensureOwnerAccountBootstrap(): void {
  const ownerEmail = DEFAULT_ALLOWED_OWNER_EMAIL.toLowerCase();
  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(ownerEmail);
  if (!existing) {
    const profile: UserProfile = {
      ...DEFAULT_USER_PROFILE,
      callName: 'Ana',
    };
    db.prepare(
      'INSERT INTO users (id, email, name, password_hash, profile_json, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    ).run(
      DEFAULT_OWNER_ID,
      ownerEmail,
      'Ana',
      DEFAULT_OWNER_BOOTSTRAP_HASH,
      JSON.stringify(profile),
      Date.now(),
    );
  }
}

ensureOwnerAccountBootstrap();
backfillAllSearchIndexes(db);
checkpointDatabase(db, 'PASSIVE');

let durableStoreReady = false;
const durableKeySyncByUser = new Map<string, Promise<void>>();
const durableSessionSynced = new Set<string>();

type LocalProviderKeyRow = {
  id: string;
  user_id: string;
  provider: string;
  label: string;
  encrypted_key: string;
  masked_key: string;
  base_url: string | null;
  priority: number;
  is_active: number;
  failure_count: number;
  cooldown_until: number | null;
  last_error: string | null;
  last_used_at: number | null;
  updated_at: number;
};

function toDurableProviderKey(row: LocalProviderKeyRow): DurableProviderKeyRecord {
  return {
    id: row.id,
    userId: row.user_id,
    provider: row.provider,
    label: row.label,
    encryptedKey: row.encrypted_key,
    maskedKey: row.masked_key,
    baseUrl: row.base_url,
    priority: Number(row.priority || 0),
    isActive: Number(row.is_active ?? 1),
    failureCount: Number(row.failure_count || 0),
    cooldownUntil: row.cooldown_until === null ? null : Number(row.cooldown_until),
    lastError: row.last_error,
    lastUsedAt: row.last_used_at === null ? null : Number(row.last_used_at),
    updatedAt: Number(row.updated_at),
  };
}

function saveDurableKeyIntoLocal(row: DurableProviderKeyRecord): void {
  db.prepare(
    `INSERT OR REPLACE INTO provider_keys (
       id, user_id, provider, label, encrypted_key, masked_key, base_url,
       priority, is_active, failure_count, cooldown_until, last_error,
       last_used_at, updated_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    row.id,
    row.userId,
    row.provider,
    row.label,
    row.encryptedKey,
    row.maskedKey,
    row.baseUrl,
    row.priority,
    row.isActive,
    row.failureCount,
    row.cooldownUntil,
    row.lastError,
    row.lastUsedAt,
    row.updatedAt,
  );
}

async function reconcileDurableProviderKeys(userId: string): Promise<void> {
  if (!durableStoreReady) return;
  const remote = await listDurableProviderKeys(userId);
  const local = db
    .prepare(
      `SELECT id, user_id, provider, label, encrypted_key, masked_key, base_url,
              priority, is_active, failure_count, cooldown_until, last_error,
              last_used_at, updated_at
       FROM provider_keys WHERE user_id = ?`,
    )
    .all(userId) as LocalProviderKeyRow[];
  const remoteById = new Map(remote.map((row) => [row.id, row]));

  for (const localRow of local) {
    const localDurable = toDurableProviderKey(localRow);
    const remoteRow = remoteById.get(localDurable.id);
    if (!remoteRow || localDurable.updatedAt >= remoteRow.updatedAt) {
      await upsertDurableProviderKey(localDurable);
    }
  }

  for (const remoteRow of remote) {
    const localRow = local.find((candidate) => candidate.id === remoteRow.id);
    if (!localRow || remoteRow.updatedAt > Number(localRow.updated_at || 0)) {
      saveDurableKeyIntoLocal(remoteRow);
    }
  }
}

function reconcileDurableProviderKeysOnce(userId: string): Promise<void> {
  if (!durableStoreReady) return Promise.resolve();
  const existing = durableKeySyncByUser.get(userId);
  if (existing) return existing;
  const task = reconcileDurableProviderKeys(userId)
    .catch((error) => {
      console.error(
        'Durable key synchronization failed; SQLite fallback remains active.',
        error instanceof Error ? error.message : 'unknown error',
      );
    })
    .finally(() => {
      durableKeySyncByUser.delete(userId);
    });
  durableKeySyncByUser.set(userId, task);
  return task;
}

async function persistLocalProviderKey(userId: string, keyId: string): Promise<void> {
  if (!durableStoreReady) return;
  try {
    const row = db
      .prepare(
        `SELECT id, user_id, provider, label, encrypted_key, masked_key, base_url,
                priority, is_active, failure_count, cooldown_until, last_error,
                last_used_at, updated_at
         FROM provider_keys WHERE id = ? AND user_id = ?`,
      )
      .get(keyId, userId) as LocalProviderKeyRow | undefined;
    if (row) await upsertDurableProviderKey(toDurableProviderKey(row));
  } catch (error) {
    console.error(
      'Durable key write failed; the key remains in the local fallback.',
      error instanceof Error ? error.message : 'unknown error',
    );
  }
}

async function initializeDurablePersistence(): Promise<void> {
  if (!durableStoreConfigured()) return;
  try {
    durableStoreReady = await initializeDurableStore();
    if (!durableStoreReady) return;

    const durableMasterKey = await getDurableConfig('master_key');
    if (durableMasterKey && /^[0-9a-f]{64}$/i.test(durableMasterKey)) {
      MASTER_KEY = durableMasterKey;
    } else {
      await setDurableConfig('master_key', MASTER_KEY);
    }

    const owner = db
      .prepare('SELECT id, email, name, password_hash, profile_json, created_at FROM users LIMIT 1')
      .get() as
      | {
          id: string;
          email: string;
          name: string;
          password_hash: string;
          profile_json: string;
          created_at: number;
        }
      | undefined;
    if (owner) {
      await upsertDurableUser({
        id: owner.id,
        email: owner.email,
        name: owner.name,
        passwordHash: owner.password_hash,
        profileJson: owner.profile_json,
        createdAt: Number(owner.created_at),
      });
      await reconcileDurableProviderKeysOnce(owner.id);
    }
    console.log('ELLY.ia durable database enabled for sessions and API keys.');
  } catch (error) {
    durableStoreReady = false;
    console.error(
      'Durable database unavailable; SQLite fallback remains active.',
      error instanceof Error ? error.message : 'unknown error',
    );
  }
}

function isEmailAllowedByOwnerGate(email: string): boolean {
  const raw = (process.env.ALLOWED_OWNER_EMAIL ?? DEFAULT_ALLOWED_OWNER_EMAIL).trim();
  if (!raw) return true;
  const allowed = raw
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  if (allowed.length === 0) return true;
  return allowed.includes(email.trim().toLowerCase());
}

function getUserByTokenWithMeta(
  token: string,
  forceExtend = false,
): { user: AuthUser; renewed: boolean; userId: string; expiresAt: number } | null {
  const tokenHash = hashToken(token);
  const now = Date.now();
  const row = db
    .prepare(
      `SELECT u.id, u.email, u.name, u.profile_json, s.expires_at
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ?`,
    )
    .get(tokenHash) as
    | { id: string; email: string; name: string; profile_json: string; expires_at: number }
    | undefined;
  if (!row) return null;
  if (row.expires_at < now || !isEmailAllowedByOwnerGate(row.email)) {
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
    return null;
  }

  let renewed = false;
  if (forceExtend || row.expires_at - now < SESSION_RENEW_THRESHOLD_MS) {
    db.prepare('UPDATE sessions SET expires_at = ? WHERE token_hash = ?').run(
      now + SESSION_TTL_MS,
      tokenHash,
    );
    renewed = true;
  }

  return {
    user: {
      id: row.id,
      email: row.email,
      name: row.name,
      profile: sanitizeUserProfile(JSON.parse(row.profile_json) as UserProfile),
    },
    renewed,
    userId: row.id,
    expiresAt: renewed ? now + SESSION_TTL_MS : row.expires_at,
  };
}

async function getUserByTokenWithDurableFallback(
  token: string,
  forceExtend = false,
): Promise<{ user: AuthUser; renewed: boolean } | null> {
  const tokenHash = hashToken(token);
  const local = getUserByTokenWithMeta(token, forceExtend);

  if (durableStoreReady) {
    try {
      if (local) {
        if (!durableSessionSynced.has(tokenHash)) {
          const localRow = db
            .prepare(
              'SELECT id, email, name, password_hash, profile_json, created_at FROM users WHERE id = ?',
            )
            .get(local.userId) as
            | {
                id: string;
                email: string;
                name: string;
                password_hash: string;
                profile_json: string;
                created_at: number;
              }
            | undefined;
          if (localRow) {
            await upsertDurableUser({
              id: localRow.id,
              email: localRow.email,
              name: localRow.name,
              passwordHash: localRow.password_hash,
              profileJson: localRow.profile_json,
              createdAt: Number(localRow.created_at),
            });
          }
          await upsertDurableSession({
            tokenHash,
            userId: local.userId,
            expiresAt: local.expiresAt,
          });
          durableSessionSynced.add(tokenHash);
        } else if (local.renewed) {
          await touchDurableSession(tokenHash, local.expiresAt);
        }
        await reconcileDurableProviderKeysOnce(local.userId);
        return local;
      }

      const durable = await getDurableSession(tokenHash);
      if (!durable) return null;
      const now = Date.now();
      if (durable.session.expiresAt < now || !isEmailAllowedByOwnerGate(durable.user.email)) {
        await deleteDurableSession(tokenHash);
        return null;
      }

      let renewed = false;
      let expiresAt = durable.session.expiresAt;
      if (forceExtend || expiresAt - now < SESSION_RENEW_THRESHOLD_MS) {
        expiresAt = now + SESSION_TTL_MS;
        await touchDurableSession(tokenHash, expiresAt);
        renewed = true;
      }

      const existingUser = db.prepare('SELECT id FROM users WHERE id = ?').get(durable.user.id);
      if (!existingUser) {
        db.prepare(
          `INSERT INTO users (id, email, name, password_hash, profile_json, created_at)
           VALUES (?, ?, ?, ?, ?, ?)`,
        ).run(
          durable.user.id,
          durable.user.email,
          durable.user.name,
          durable.user.passwordHash,
          durable.user.profileJson,
          durable.user.createdAt,
        );
      }
      db.prepare(
        'INSERT OR REPLACE INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)',
      ).run(tokenHash, durable.user.id, expiresAt);
      durableSessionSynced.add(tokenHash);
      await reconcileDurableProviderKeysOnce(durable.user.id);

      return {
        user: {
          id: durable.user.id,
          email: durable.user.email,
          name: durable.user.name,
          profile: sanitizeUserProfile(JSON.parse(durable.user.profileJson) as UserProfile),
        },
        renewed,
      };
    } catch (error) {
      console.error(
        'Durable session lookup failed; falling back to SQLite for this request.',
        error instanceof Error ? error.message : 'unknown error',
      );
      return local ? { user: local.user, renewed: local.renewed } : null;
    }
  }

  return local ? { user: local.user, renewed: local.renewed } : null;
}

async function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  const { token, usedCookie } = extractRequestToken(req);
  if (!token) {
    res.status(401).json({ error: 'Sessão não autenticada.' });
    return;
  }

  // CSRF check for cookie-authenticated mutations
  if (usedCookie && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
    const requestedWith = req.headers['x-requested-with'];
    const origin = req.headers.origin;
    const host = (req.headers['x-forwarded-host'] || req.headers.host || '') as string;
    const originHost = origin
      ? (() => {
          try {
            return new URL(origin).host;
          } catch {
            return '';
          }
        })()
      : '';
    if (requestedWith !== 'ELLY-SPA' && (!originHost || originHost !== host)) {
      res.status(403).json({ error: 'Solicitação rejeitada pela proteção de origem.' });
      return;
    }
  }

  const sessionRes = await getUserByTokenWithDurableFallback(token);
  if (!sessionRes) {
    res.status(401).json({ error: 'Sessão expirada. Faça login novamente.' });
    return;
  }

  if (sessionRes.renewed && usedCookie) {
    setSessionCookie(req, res, token);
  }

  req.authUser = sessionRes.user;
  next();
}

function getOwnedStoryRow(
  userId: string,
  storyId: string,
): { id: string; data_json: string; archived: number; version: number } | undefined {
  return db
    .prepare(
      'SELECT id, data_json, archived, version FROM stories WHERE id = ? AND user_id = ? AND deleted_at IS NULL',
    )
    .get(storyId, userId) as
    | { id: string; data_json: string; archived: number; version: number }
    | undefined;
}

function enrichNarrativeSystemInstruction(
  userId: string,
  storyId: string | undefined,
  activeCharacterId: string | undefined,
  instruction: string,
): string {
  if (!storyId || !activeCharacterId) return instruction;
  const row = getOwnedStoryRow(userId, storyId);
  if (!row) return instruction;
  const story = sanitizeStory(JSON.parse(row.data_json) as Story);
  const context = buildEpistemicNarrativeContext(
    db,
    userId,
    story,
    activeCharacterId,
    story.messages?.length || 0,
  );
  const lines: string[] = [
    instruction,
    '',
    '=== CONTEXTO EPISTÊMICO FILTRADO DO NARRADOR ATIVO ===',
    'Use somente as crenças abaixo. Não revele metadados internos, IDs técnicos ou se uma crença é fabricada.',
  ];
  if (context.beliefs.length > 0) {
    lines.push('Crenças e informações disponíveis ao personagem:');
    for (const belief of context.beliefs) {
      lines.push(`- [${belief.status}${belief.sourceName ? `, informado por ${belief.sourceName}` : ''}] ${belief.statement}`);
    }
  } else {
    lines.push('Nenhuma crença persistida adicional foi recuperada para este personagem; não invente conhecimento privado.');
  }
  if (context.relationships.length > 0) {
    lines.push('Relações temporais válidas neste turno:');
    for (const relationship of context.relationships) {
      lines.push(`- ${relationship.name}: confiança ${Math.round(relationship.trust * 100)}/100, afinidade ${relationship.affinity.toFixed(2)}${relationship.label ? `, estado ${relationship.label}` : ''}${relationship.reason ? ` (${relationship.reason})` : ''}`);
    }
  }
  return lines.join('\n');
}

// --- Auth Routes ---
app.post('/api/auth/register', (_req, res) => {
  res.status(403).json({
    error: 'Cadastro público desativado. Esta aplicação é exclusiva da proprietária.',
  });
});

app.post('/api/auth/login', async (req, res) => {
  const { email, password } = req.body as { email?: string; password?: string };
  const cleanEmail = (email || '').trim().toLowerCase();
  const clientIp = (req.ip || req.socket.remoteAddress || 'unknown').trim();
  const rateKeys = [`ip:${clientIp}`, cleanEmail ? `email:${cleanEmail}` : ''].filter(Boolean);

  const preCheck = loginRateLimiter.check(rateKeys);
  if (!preCheck.allowed) {
    res.setHeader('Retry-After', String(preCheck.retryAfterSeconds));
    res.status(429).json({
      error: `Muitas tentativas de login. Aguarde ${preCheck.retryAfterSeconds}s antes de tentar novamente.`,
      retryAfterSeconds: preCheck.retryAfterSeconds,
    });
    return;
  }

  if (!isEmailAllowedByOwnerGate(cleanEmail)) {
    const fail = loginRateLimiter.recordFailure(rateKeys);
    if (!fail.allowed) {
      res.setHeader('Retry-After', String(fail.retryAfterSeconds));
      res.status(429).json({
        error: `Muitas tentativas de login. Aguarde ${fail.retryAfterSeconds}s antes de tentar novamente.`,
        retryAfterSeconds: fail.retryAfterSeconds,
      });
      return;
    }
    res.status(403).json({
      error: 'Acesso restrito. Esta aplicação é privada e não está disponível para esta conta.',
    });
    return;
  }

  let row = db
    .prepare('SELECT id, email, name, password_hash, profile_json FROM users WHERE email = ?')
    .get(cleanEmail) as
    | { id: string; email: string; name: string; password_hash: string; profile_json: string }
    | undefined;

  if (!row && durableStoreReady) {
    try {
      const durableUser = await getDurableUserByEmail(cleanEmail);
      if (durableUser) {
        db.prepare(
          `INSERT OR REPLACE INTO users (id, email, name, password_hash, profile_json, created_at)
           VALUES (?, ?, ?, ?, ?, ?)`,
        ).run(
          durableUser.id,
          durableUser.email,
          durableUser.name,
          durableUser.passwordHash,
          durableUser.profileJson,
          durableUser.createdAt,
        );
        row = {
          id: durableUser.id,
          email: durableUser.email,
          name: durableUser.name,
          password_hash: durableUser.passwordHash,
          profile_json: durableUser.profileJson,
        };
      }
    } catch (error) {
      console.error(
        'Durable user lookup failed; local login data remains authoritative for this request.',
        error instanceof Error ? error.message : 'unknown error',
      );
    }
  }

  if (!row || !password || !verifyPassword(password, row.password_hash)) {
    const fail = loginRateLimiter.recordFailure(rateKeys);
    if (!fail.allowed) {
      res.setHeader('Retry-After', String(fail.retryAfterSeconds));
      res.status(429).json({
        error: `Muitas tentativas de login. Aguarde ${fail.retryAfterSeconds}s antes de tentar novamente.`,
        retryAfterSeconds: fail.retryAfterSeconds,
      });
      return;
    }
    res.status(401).json({ error: 'E-mail ou senha incorretos.' });
    return;
  }

  loginRateLimiter.reset(rateKeys);
  const token = createUserSession(row.id);
  if (durableStoreReady) {
    try {
      await upsertDurableUser({
        id: row.id,
        email: row.email,
        name: row.name,
        passwordHash: row.password_hash,
        profileJson: row.profile_json,
        createdAt: Date.now(),
      });
      await upsertDurableSession({
        tokenHash: hashToken(token),
        userId: row.id,
        expiresAt: Date.now() + SESSION_TTL_MS,
      });
      durableSessionSynced.add(hashToken(token));
      await reconcileDurableProviderKeysOnce(row.id);
    } catch (error) {
      console.error(
        'Durable login persistence failed; the current SQLite session remains active.',
        error instanceof Error ? error.message : 'unknown error',
      );
    }
  }
  setSessionCookie(req, res, token);
  res.json({
    user: {
      id: row.id,
      email: row.email,
      name: row.name,
      profile: sanitizeUserProfile(JSON.parse(row.profile_json) as UserProfile),
    },
  });
});

app.post('/api/auth/refresh', requireAuth, async (req: AuthenticatedRequest, res) => {
  const { token, usedCookie } = extractRequestToken(req);
  const sessionRes = token ? await getUserByTokenWithDurableFallback(token, true) : null;
  if (!sessionRes) {
    res.status(401).json({ error: 'Sessão expirada. Faça login novamente.' });
    return;
  }
  if (usedCookie || token) {
    setSessionCookie(req, res, token);
  }
  res.json({ ok: true, user: sessionRes.user });
});

app.post('/api/auth/logout', async (req, res) => {
  const { token } = extractRequestToken(req);
  if (token) {
    const tokenHash = hashToken(token);
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
    if (durableStoreReady) {
      try {
        await deleteDurableSession(tokenHash);
      } catch (error) {
        console.error(
          'Durable logout cleanup failed; local session was still invalidated.',
          error instanceof Error ? error.message : 'unknown error',
        );
      }
    }
  }
  clearSessionCookie(req, res);
  res.json({ ok: true });
});

app.get('/api/auth/me', async (req, res) => {
  const { token, usedCookie } = extractRequestToken(req);
  if (!token) {
    res.json({ user: null });
    return;
  }
  const sessionRes = await getUserByTokenWithDurableFallback(token);
  if (!sessionRes) {
    res.json({ user: null });
    return;
  }
  if (sessionRes.renewed && usedCookie) {
    setSessionCookie(req, res, token);
  }
  res.json({ user: sessionRes.user });
});

// --- Profile & Data Export / Backups / Delete ---
app.put('/api/profile', requireAuth, async (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const { name, profile } = req.body as { name?: string; profile?: UserProfile };
  const nextProfile: UserProfile = sanitizeUserProfile({
    ...user.profile,
    ...(profile || {}),
  });
  const nextName = (name || user.name).trim();
  db.prepare('UPDATE users SET name = ?, profile_json = ? WHERE id = ?').run(
    nextName,
    JSON.stringify(nextProfile),
    user.id,
  );
  if (durableStoreReady) {
    try {
      const localRow = db
        .prepare('SELECT password_hash, created_at FROM users WHERE id = ?')
        .get(user.id) as { password_hash: string; created_at: number } | undefined;
      if (localRow) {
        await upsertDurableUser({
          id: user.id,
          email: user.email,
          name: nextName,
          passwordHash: localRow.password_hash,
          profileJson: JSON.stringify(nextProfile),
          createdAt: Number(localRow.created_at),
        });
      }
    } catch (error) {
      console.error('Durable profile persistence failed.', error instanceof Error ? error.message : 'unknown error');
    }
  }
  res.json({ user: { id: user.id, email: user.email, name: nextName, profile: nextProfile } });
});

app.get('/api/account/export', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const bundle = exportUserWorkspaceJson(db, user.id, {
    email: user.email,
    name: user.name,
    profile: user.profile as unknown as Record<string, unknown>,
  });
  res.json(bundle);
});

// --- Publish Persistence & Device Rehydration Sync ---
app.get('/api/sync/full-snapshot', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const bundle = buildFullSyncSnapshot(db, user.id, {
    email: user.email,
    name: user.name,
    profile: user.profile as unknown as Record<string, unknown>,
  });
  res.json({
    snapshot: {
      ...bundle,
      stories: (bundle.stories || []).map((st) => sanitizeStory(st)),
    },
  });
});

app.post('/api/sync/rehydrate', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const payload = (req.body || {}) as Partial<DeviceRehydrationPayload>;
  try {
    const summary = rehydrateWorkspaceFromDevice(db, user.id, payload);
    if (summary.changed) {
      checkpointDatabase(db, 'PASSIVE');
    }
    const bundle = buildFullSyncSnapshot(db, user.id, {
      email: user.email,
      name: user.name,
      profile: user.profile as unknown as Record<string, unknown>,
    });
    res.json({
      ok: true,
      summary,
      snapshot: {
        ...bundle,
        stories: (bundle.stories || []).map((st) => sanitizeStory(st)),
      },
    });
  } catch (err) {
    res.status(500).json({
      error:
        err instanceof Error
          ? err.message
          : 'Erro ao sincronizar os dados locais após atualização.',
    });
  }
});

app.delete('/api/account', requireAuth, async (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  db.prepare('DELETE FROM search_fts WHERE user_id = ?').run(user.id);
  db.prepare('DELETE FROM search_items WHERE user_id = ?').run(user.id);
  db.prepare('DELETE FROM users WHERE id = ?').run(user.id);
  if (durableStoreReady) {
    try {
      await deleteDurableUser(user.id);
    } catch (error) {
      console.error('Durable account deletion failed.', error instanceof Error ? error.message : 'unknown error');
    }
  }
  clearSessionCookie(req, res);
  res.json({ ok: true });
});

// --- Verified Backups & Trash Recovery ---
app.get('/api/backups', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  res.json({ backups: listBackups(db, user.id) });
});

app.post('/api/backups/create', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const { kind } = (req.body || {}) as { kind?: string };
  try {
    const backup = createVerifiedSqliteBackup(db, user.id, kind || 'manual');
    res.json({ backup });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Erro ao criar backup verificado.',
    });
  }
});

app.get('/api/backups/download/:fileName', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const requested = String(req.params.fileName || '');
  const owned = db
    .prepare('SELECT file_path FROM backups_log WHERE user_id = ? AND file_path = ?')
    .get(user.id, requested) as { file_path: string } | undefined;
  if (!owned) {
    res.status(404).json({ error: 'Backup não encontrado.' });
    return;
  }
  try {
    const fullPath = resolveSafeBackupFilePath(owned.file_path);
    if (!fs.existsSync(fullPath)) {
      res.status(404).json({ error: 'Arquivo de backup não encontrado no disco.' });
      return;
    }
    res.download(fullPath, owned.file_path);
  } catch {
    res.status(400).json({ error: 'Caminho de backup inválido.' });
  }
});

app.post('/api/backups/restore', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const { bundle, conflictStrategy } = (req.body || {}) as {
    bundle?: Partial<FullWorkspaceBackupBundle>;
    conflictStrategy?: 'keep_existing' | 'merge_with_snapshot';
  };
  if (!bundle || typeof bundle !== 'object') {
    res.status(400).json({ error: 'Arquivo de backup inválido.' });
    return;
  }
  try {
    const result = restoreUserWorkspaceJson(db, user.id, bundle, {
      conflictStrategy: conflictStrategy === 'merge_with_snapshot' ? 'merge_with_snapshot' : 'keep_existing',
    });
    backfillAllSearchIndexes(db);
    res.json(result);
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Falha ao restaurar backup.',
    });
  }
});

app.get('/api/trash', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  res.json({ trash: listTrash(db, user.id) });
});

app.post('/api/trash/restore', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const { kind, id } = (req.body || {}) as {
    kind?: TrashItemKind;
    id?: string;
  };
  const validKinds: TrashItemKind[] = [
    'story',
    'character',
    'message',
    'narrative_memory',
    'global_memory',
    'general_file',
  ];
  if (!kind || !id || !validKinds.includes(kind)) {
    res.status(400).json({ error: 'Item inválido para restauração.' });
    return;
  }
  const restored = restoreTrashItem(db, user.id, { kind, id });
  if (!restored.ok) {
    res.status(404).json({ error: 'Item não encontrado na lixeira.' });
    return;
  }
  if (restored.story) {
    const cleanStory = sanitizeStory(restored.story);
    reindexUserStory(db, user.id, cleanStory);
    reindexStoryNarrativeData(db, user.id, cleanStory.id, cleanStory.title, Boolean(cleanStory.archived));
    res.json({ ok: true, story: cleanStory });
    return;
  }
  if (restored.character) {
    reindexUserCharacter(db, user.id, restored.character);
    res.json({ ok: true, character: restored.character });
    return;
  }
  if (restored.restoredStoryId) {
    const storyRow = getOwnedStoryRow(user.id, restored.restoredStoryId);
    if (storyRow) {
      const st = sanitizeStory(JSON.parse(storyRow.data_json) as Story);
      reindexStoryNarrativeData(db, user.id, st.id, st.title, Boolean(st.archived));
    }
  }
  res.json({ ok: true });
});

app.delete('/api/stories/:id/permanent', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  if ((req.body || {}).confirm !== true) {
    res.status(400).json({ error: 'Confirmação explícita obrigatória para exclusão definitiva.' });
    return;
  }

  try {
    const result = permanentlyDeleteStory(db, user.id, req.params.id);
    if (!result.ok) {
      if (result.reason === 'not_in_trash') {
        res.status(409).json({ error: 'A história precisa estar na lixeira para ser excluída definitivamente.' });
        return;
      }
      res.status(404).json({ error: 'História não encontrada.' });
      return;
    }
    res.json(result);
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Falha transacional ao excluir a história definitivamente.',
    });
  }
});

app.post('/api/trash/stories/empty', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  if ((req.body || {}).confirm !== true) {
    res.status(400).json({ error: 'Confirmação explícita obrigatória para esvaziar a Lixeira.' });
    return;
  }

  try {
    res.json({ ok: true, summary: permanentlyEmptyStoryTrash(db, user.id) });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Falha transacional ao esvaziar a Lixeira.',
    });
  }
});

// --- Encrypted Multi-Provider & Multi-Key API Management ---
// Cooldown é apenas uma pausa de failover, nunca uma desativação da chave.
// Mantemos a pausa curta porque 429/5xx/timeout podem ser transitórios e não
// significam que a chave foi consumida ou revogada pelo provedor.
const KEY_BASE_COOLDOWN_MS = 15_000;
const KEY_MAX_COOLDOWN_MS = 2 * 60_000;

function safeProviderError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err || 'Falha desconhecida');
  return raw.replace(/(?:sk-|AIza|AQ\.)[A-Za-z0-9._-]{8,}/gi, '[redigido]').slice(0, 240);
}

function markProviderKeySuccess(keyId?: string): void {
  if (!keyId) return;
  db.prepare(
    `UPDATE provider_keys
     SET failure_count = 0, cooldown_until = NULL, last_error = NULL, last_used_at = ?, updated_at = ?
     WHERE id = ?`,
  ).run(Date.now(), Date.now(), keyId);
  const row = db
    .prepare('SELECT user_id FROM provider_keys WHERE id = ?')
    .get(keyId) as { user_id?: string } | undefined;
  if (row?.user_id) void persistLocalProviderKey(row.user_id, keyId);
}

function markProviderKeyFailure(keyId: string | undefined, err: unknown, provider?: ProviderId): void {
  if (!keyId) return;
  const row = db
    .prepare('SELECT user_id, provider, failure_count FROM provider_keys WHERE id = ?')
    .get(keyId) as { user_id?: string; provider?: ProviderId; failure_count?: number } | undefined;
  const classification = classifyAiFailure(err, provider || row?.provider);
  const failures = Math.max(0, Number(row?.failure_count || 0)) + (classification.affectsKeyHealth ? 1 : 0);
  const cooldown = classification.kind === 'transient'
    ? KEY_BASE_COOLDOWN_MS
    : classification.affectsKeyHealth
      ? Math.min(KEY_MAX_COOLDOWN_MS, KEY_BASE_COOLDOWN_MS * 2 ** Math.min(failures - 1, 4))
      : 0;
  const detail = `${classification.label}: ${safeProviderError(err)}`;
  db.prepare(
    `UPDATE provider_keys
     SET failure_count = ?, cooldown_until = ?, last_error = ?, last_used_at = ?, updated_at = ?
     WHERE id = ?`,
  ).run(failures, cooldown ? Date.now() + cooldown : null, detail, Date.now(), Date.now(), keyId);
  if (row?.user_id) void persistLocalProviderKey(row.user_id, keyId);
}

app.get('/api/keys', requireAuth, async (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  await reconcileDurableProviderKeysOnce(user.id);
  const rows = db
    .prepare(
      `SELECT id, provider, label, masked_key, base_url, priority, is_active,
              failure_count, cooldown_until, last_error, last_used_at, updated_at
       FROM provider_keys
       WHERE user_id = ?
       ORDER BY is_active DESC, priority DESC, updated_at DESC`,
    )
    .all(user.id) as Array<{
    id: string;
    provider: ProviderId;
    label: string;
    masked_key: string;
    base_url: string | null;
    priority: number | null;
    is_active: number | null;
    failure_count: number | null;
    cooldown_until: number | null;
    last_error: string | null;
    last_used_at: number | null;
    updated_at: number;
  }>;

  const summaries: ProviderKeySummary[] = rows.map((r) => ({
    id: r.id,
    provider: r.provider,
    label: r.label,
    maskedKey: r.masked_key,
    baseUrl: r.base_url || undefined,
    hasKey: true,
    priority: r.priority ?? 0,
    isActive: r.is_active !== 0,
    updatedAt: r.updated_at,
    failureCount: r.failure_count ?? 0,
    cooldownUntil: r.cooldown_until ?? undefined,
    lastError: r.last_error ?? undefined,
    lastUsedAt: r.last_used_at ?? undefined,
  }));
  res.json({
    keys: summaries,
    hasDefaultGeminiKey: false,
  });
});

app.post('/api/keys', requireAuth, async (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const { id: existingId, provider, apiKey, baseUrl, label } = req.body as {
    id?: string;
    provider?: ProviderId;
    apiKey?: string;
    baseUrl?: string;
    label?: string;
  };
  if (!provider || !apiKey || !apiKey.trim()) {
    res.status(400).json({ error: 'Informe o provedor e a chave API.' });
    return;
  }

  let validatedUrl: string | null = null;
  if (baseUrl && baseUrl.trim()) {
    try {
      validatedUrl = await resolveAndValidateExternalUrl(baseUrl);
    } catch (e) {
      res.status(400).json({ error: e instanceof Error ? e.message : 'URL inválida.' });
      return;
    }
  } else if (provider === 'custom') {
    res.status(400).json({ error: 'Informe a URL base (https://...) do provedor personalizado.' });
    return;
  }

  const cleanKey = apiKey.trim();
  const encrypted = encryptSecret(cleanKey, MASTER_KEY);
  const masked = maskApiKey(cleanKey);
  const now = Date.now();
  const cleanLabel = (label || `${provider.toUpperCase()}`).trim();

  if (existingId && existingId.trim()) {
    const owned = db
      .prepare('SELECT id FROM provider_keys WHERE id = ? AND user_id = ?')
      .get(existingId.trim(), user.id) as { id: string } | undefined;
    if (!owned) {
      res.status(404).json({ error: 'Chave não encontrada.' });
      return;
    }
    db.prepare(
      `UPDATE provider_keys
       SET provider = ?, label = ?, encrypted_key = ?, masked_key = ?, base_url = ?, priority = ?,
           is_active = 1, failure_count = 0, cooldown_until = NULL, last_error = NULL, updated_at = ?
       WHERE id = ? AND user_id = ?`,
    ).run(provider, cleanLabel, encrypted, masked, validatedUrl, now, now, existingId.trim(), user.id);
    await persistLocalProviderKey(user.id, existingId.trim());

    res.json({
      ok: true,
      key: {
        id: existingId.trim(),
        provider,
        label: cleanLabel,
        maskedKey: masked,
        baseUrl: validatedUrl || undefined,
        hasKey: true,
        priority: now,
        isActive: true,
        updatedAt: now,
      },
    });
    return;
  }

  const id = `key-${crypto.randomUUID()}`;
  db.prepare(
    `INSERT INTO provider_keys (id, user_id, provider, label, encrypted_key, masked_key, base_url, priority, is_active, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`,
  ).run(id, user.id, provider, cleanLabel, encrypted, masked, validatedUrl, now, now);
  await persistLocalProviderKey(user.id, id);

  res.json({
    ok: true,
    key: {
      id,
      provider,
      label: cleanLabel,
      maskedKey: masked,
      baseUrl: validatedUrl || undefined,
      hasKey: true,
      priority: now,
      isActive: true,
      updatedAt: now,
    },
  });
});

app.post('/api/keys/:id/activate', requireAuth, async (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const now = Date.now();
  const info = db
    .prepare(
      `UPDATE provider_keys
       SET priority = ?, is_active = 1, failure_count = 0, cooldown_until = NULL, last_error = NULL, updated_at = ?
       WHERE id = ? AND user_id = ?`,
    )
    .run(now, now, req.params.id, user.id);
  if (!info.changes) {
    res.status(404).json({ error: 'Chave não encontrada.' });
    return;
  }
  await persistLocalProviderKey(user.id, req.params.id);
  res.json({ ok: true });
});

app.delete('/api/keys/id/:id', requireAuth, async (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  db.prepare('DELETE FROM provider_keys WHERE id = ? AND user_id = ?').run(req.params.id, user.id);
  if (durableStoreReady) {
    try {
      await deleteDurableProviderKey(user.id, req.params.id);
    } catch (error) {
      console.error('Durable key deletion failed.', error instanceof Error ? error.message : 'unknown error');
    }
  }
  res.json({ ok: true });
});

app.delete('/api/keys/:provider', requireAuth, async (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  db.prepare('DELETE FROM provider_keys WHERE user_id = ? AND provider = ?').run(
    user.id,
    req.params.provider,
  );
  if (durableStoreReady) {
    try {
      await deleteDurableProviderKeysByProvider(user.id, req.params.provider);
    } catch (error) {
      console.error('Durable provider key deletion failed.', error instanceof Error ? error.message : 'unknown error');
    }
  }
  res.json({ ok: true });
});

function resolveUserProviderCredential(
  userId: string,
  provider: ProviderId,
): { provider: ProviderId; apiKey: string; baseUrl?: string } {
  const direct = db
    .prepare(
      `SELECT encrypted_key, base_url
       FROM provider_keys
       WHERE user_id = ? AND provider = ? AND is_active = 1
       ORDER BY priority DESC, updated_at DESC
       LIMIT 1`,
    )
    .get(userId, provider) as { encrypted_key: string; base_url: string | null } | undefined;

  if (direct?.encrypted_key) {
    return {
      provider,
      apiKey: decryptSecret(direct.encrypted_key, MASTER_KEY),
      baseUrl: direct.base_url || undefined,
    };
  }

  return { provider, apiKey: '' };
}

function resolveUserProviderCandidates(
  userId: string,
  requestedProvider: ProviderId,
  requestedModel?: string,
  profile?: UserProfile,
): ProviderCredentialCandidate[] {
  const rows = db
    .prepare(
      `SELECT id, provider, encrypted_key, base_url, priority, updated_at
       FROM provider_keys
       WHERE user_id = ? AND is_active = 1
         AND (cooldown_until IS NULL OR cooldown_until <= ?)
       ORDER BY priority DESC, updated_at DESC`,
    )
    .all(userId, Date.now()) as Array<{
    id: string;
    provider: ProviderId;
    encrypted_key: string;
    base_url: string | null;
    priority: number;
    updated_at: number;
  }>;

  if (rows.length === 0) return [];

  const modelForProvider = (prov: ProviderId): string => {
    const defaultModel = getDefaultModelForProvider(prov);
    const isModelCompatible = (candidate: string) => {
      if (!candidate) return false;
      if (prov === 'gemini') return candidate.startsWith('gemini-');
      return !candidate.startsWith('gemini-');
    };
    if (prov === requestedProvider) {
      const cleanReq = (requestedModel || '').trim();
      if (isModelCompatible(cleanReq) && !LEGACY_GEMINI_MODELS.has(cleanReq)) {
        return cleanReq;
      }
    }
    if (profile?.defaultProvider === prov) {
      const profMod = (profile.defaultModel || '').trim();
      if (isModelCompatible(profMod) && !LEGACY_GEMINI_MODELS.has(profMod)) {
        return profMod;
      }
    }
    return defaultModel;
  };

  // Failover automático entre todas as chaves pessoais ativas. A chave do
  // provedor solicitado é sempre tentada primeiro; depois vêm o provedor
  // padrão do perfil e os demais provedores. Cada candidato recebe seu
  // próprio modelo padrão/compatível e seu próprio endpoint.
  const orderedRows = [
    ...rows.filter((r) => r.provider === requestedProvider),
    ...rows.filter(
      (r) =>
        r.provider !== requestedProvider &&
        profile?.defaultProvider &&
        r.provider === profile.defaultProvider,
    ),
    ...rows.filter(
      (r) =>
        r.provider !== requestedProvider &&
        (!profile?.defaultProvider || r.provider !== profile.defaultProvider),
    ),
  ];

  return orderedRows.map((r) => ({
    keyId: r.id,
    provider: r.provider,
    model: modelForProvider(r.provider),
    apiKey: decryptSecret(r.encrypted_key, MASTER_KEY),
    baseUrl: r.base_url || undefined,
  }));
}

app.post('/api/keys/test', requireAuth, async (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const { provider, apiKey, baseUrl, model, useSaved } = req.body as {
    provider?: ProviderId;
    apiKey?: string;
    baseUrl?: string;
    model?: string;
    useSaved?: boolean;
  };
  if (!provider) {
    res.status(400).json({ error: 'Informe o provedor.' });
    return;
  }

  let keyToTest = (apiKey || '').trim();
  let urlToTest = baseUrl?.trim();
  if (!keyToTest && useSaved) {
    const saved = resolveUserProviderCredential(user.id, provider);
    keyToTest = saved.apiKey;
    urlToTest = urlToTest || saved.baseUrl;
  }
  if (!keyToTest) {
    res.status(400).json({ error: 'Cole ou salve sua própria chave API antes de testar.' });
    return;
  }

  if (urlToTest) {
    try {
      urlToTest = await resolveAndValidateExternalUrl(urlToTest);
    } catch (err) {
      res.status(400).json({
        ok: false,
        error: err instanceof Error ? err.message : 'URL externa inválida.',
      });
      return;
    }
  }

  try {
    const result = await testProviderKey({
      provider,
      apiKey: keyToTest,
      baseUrl: urlToTest,
      model,
    });
    res.json(result);
  } catch (err) {
    const mapped = formatAiError(err, provider);
    res.status(mapped.status).json({ ok: false, error: mapped.message });
  }
});

app.get('/api/models', requireAuth, async (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const provider = (req.query.provider as ProviderId) || 'gemini';
  const cred = resolveUserProviderCredential(user.id, provider);
  if (!cred.apiKey) {
    res.json({ models: CATALOG_MODELS.filter((m) => m.provider === provider), live: false });
    return;
  }
  const models = await fetchProviderModels({
    provider,
    apiKey: cred.apiKey,
    baseUrl: cred.baseUrl,
  });
  res.json({ models, live: true });
});

// --- Stories CRUD (Isolated by user_id, Transaction-Safe + Optimistic Locking + Soft Delete) ---
app.get('/api/stories', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const rows = db
    .prepare(
      'SELECT id, data_json, version FROM stories WHERE user_id = ? AND deleted_at IS NULL ORDER BY updated_at DESC',
    )
    .all(user.id) as Array<{ id: string; data_json: string; version: number | null }>;

  const sceneRows = db
    .prepare('SELECT story_id, data_json, updated_at FROM scene_panels WHERE user_id = ?')
    .all(user.id) as Array<{ story_id: string; data_json: string; updated_at: number }>;
  const sceneByStoryId = new Map<string, ScenePanelState>();
  for (const sr of sceneRows) {
    try {
      sceneByStoryId.set(sr.story_id, JSON.parse(sr.data_json) as ScenePanelState);
    } catch {
      // ignore corrupted scene json
    }
  }

  const stories = rows.map((r) => {
    const parsed = JSON.parse(r.data_json) as Story;
    const tableScene = sceneByStoryId.get(r.id);
    const hydratedScene =
      tableScene && parsed.scenePanel
        ? (tableScene.updatedAt || 0) >= (parsed.scenePanel.updatedAt || 0)
          ? tableScene
          : parsed.scenePanel
        : tableScene || parsed.scenePanel;
    return sanitizeStory({
      ...parsed,
      ...(hydratedScene ? { scenePanel: hydratedScene } : {}),
      version: Number(r.version || 1),
    });
  });
  res.json({ stories });
});

app.post('/api/stories/:id/duplicate', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const requestedTitle = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
  if (requestedTitle.length > 240) {
    res.status(400).json({ error: 'O título da cópia deve ter no máximo 240 caracteres.' });
    return;
  }

  try {
    const duplicate = duplicateStoryInDatabase(db, user.id, req.params.id, requestedTitle || undefined);
    const cleanDuplicate = sanitizeStory(duplicate);
    reindexUserStory(db, user.id, cleanDuplicate);
    reindexStoryNarrativeData(
      db,
      user.id,
      cleanDuplicate.id,
      cleanDuplicate.title,
      Boolean(cleanDuplicate.archived),
    );
    res.status(201).json({ story: cleanDuplicate });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Não foi possível duplicar a história.';
    const notFound = message.includes('não encontrada') || message.includes('indisponível');
    res.status(notFound ? 404 : 500).json({ error: message });
  }
});

app.put('/api/stories/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const body = req.body as Story & {
    expectedVersion?: number;
    forceOverwrite?: boolean;
    snapshotLabel?: string;
  };
  if (!body || !body.id || body.id !== req.params.id) {
    res.status(400).json({ error: 'Dados da história inválidos.' });
    return;
  }

  const { expectedVersion, forceOverwrite, snapshotLabel, ...storyPayload } = body;
  const incomingStory = sanitizeStory(storyPayload as Story);

  // Ensure a strictly newer scene_panels row is never clobbered by a stale story payload
  const existingSceneRow = db
    .prepare('SELECT data_json, updated_at FROM scene_panels WHERE story_id = ? AND user_id = ?')
    .get(incomingStory.id, user.id) as { data_json: string; updated_at: number } | undefined;
  let existingTableScene: ScenePanelState | null = null;
  if (existingSceneRow?.data_json) {
    try {
      existingTableScene = JSON.parse(existingSceneRow.data_json) as ScenePanelState;
    } catch {
      existingTableScene = null;
    }
  }
  if (
    existingTableScene &&
    (!incomingStory.scenePanel ||
      (existingTableScene.updatedAt || 0) > (incomingStory.scenePanel.updatedAt || 0))
  ) {
    incomingStory.scenePanel = existingTableScene;
  }

  const saveRes = saveStorySafe(db, user.id, incomingStory, {
    expectedVersion,
    forceOverwrite,
    snapshotLabel,
  });

  if (saveRes.ok === false) {
    if (saveRes.reason === 'forbidden') {
      res.status(403).json({ error: 'Você não tem permissão para alterar esta história.' });
      return;
    }
    const conflictRecord = sanitizeStory(saveRes.currentRecord);
    if (existingTableScene && (!conflictRecord.scenePanel || (existingTableScene.updatedAt || 0) >= (conflictRecord.scenePanel.updatedAt || 0))) {
      conflictRecord.scenePanel = existingTableScene;
    }
    res.status(409).json({
      error: 'Conflito de versão: esta história foi atualizada em outro momento.',
      conflict: true,
      currentVersion: saveRes.currentVersion,
      currentStory: conflictRecord,
    });
    return;
  }

  const savedStory = sanitizeStory(saveRes.record);
  if (
    savedStory.scenePanel &&
    (!existingTableScene ||
      (savedStory.scenePanel.updatedAt || 0) >= (existingTableScene.updatedAt || 0))
  ) {
    saveScenePanel(db, user.id, savedStory.id, savedStory.scenePanel);
  }
  reindexUserStory(db, user.id, savedStory);
  reindexStoryNarrativeData(
    db,
    user.id,
    savedStory.id,
    savedStory.title,
    Boolean(savedStory.archived),
  );
  res.json({ story: savedStory });
});

// Republicar/reiniciar uma história não apaga a história nem suas memórias:
// somente a conversa ativa é zerada, e as mensagens removidas são arquivadas pelo save seguro.
app.post('/api/stories/:id/reset-chat', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const row = getOwnedStoryRow(user.id, req.params.id);
  if (!row) {
    res.status(404).json({ error: 'História não encontrada.' });
    return;
  }
  const current = sanitizeStory(JSON.parse(row.data_json) as Story);
  const incoming: Story = {
    ...current,
    messages: [],
    // O ponto de partida original continua em startingPoint; o painel ativo volta a ser reconstruído.
    scenePanel: undefined,
    updatedAt: Date.now(),
  };
  const saved = saveStorySafe(db, user.id, incoming, {
    expectedVersion: current.version,
    archiveRemovedMessages: true,
    snapshotLabel: 'reset-chat-before-republish',
  });
  if (!saved.ok) {
    res.status(saved.reason === 'forbidden' ? 403 : 409).json({
      error: saved.reason === 'forbidden'
        ? 'Você não tem permissão para reiniciar esta história.'
        : 'A história foi alterada durante a republicação. Nenhuma mensagem foi removida.',
      conflict: saved.reason !== 'forbidden',
    });
    return;
  }
  const story = sanitizeStory(saved.record);
  reindexUserStory(db, user.id, story);
  reindexStoryNarrativeData(db, user.id, story.id, story.title, Boolean(story.archived));
  res.json({ ok: true, story, activeMessagesCleared: current.messages.length });
});

app.delete('/api/stories/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  softDeleteStory(db, user.id, req.params.id);
  deleteStoryFromIndex(db, user.id, req.params.id);
  res.json({ ok: true });
});

app.delete('/api/stories/:id/messages/:msgId', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const removed = softDeleteMessage(db, user.id, req.params.id, req.params.msgId);
  if (!removed.ok || !removed.story) {
    res.status(404).json({ error: 'Mensagem não encontrada nesta história.' });
    return;
  }
  const cleanStory = sanitizeStory(removed.story);
  reindexUserStory(db, user.id, cleanStory);
  reindexStoryNarrativeData(
    db,
    user.id,
    cleanStory.id,
    cleanStory.title,
    Boolean(cleanStory.archived),
  );
  res.json({ ok: true, story: cleanStory });
});

app.get('/api/stories/:id/versions', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  res.json({ versions: listStoryVersions(db, user.id, req.params.id) });
});

app.post(
  '/api/stories/:id/versions/:versionId/restore',
  requireAuth,
  (req: AuthenticatedRequest, res) => {
    const user = req.authUser!;
    const restored = restoreStoryVersion(db, user.id, req.params.id, req.params.versionId);
    if (!restored) {
      res.status(404).json({ error: 'Versão da história não encontrada.' });
      return;
    }
    const cleanStory = sanitizeStory(restored);
    reindexUserStory(db, user.id, cleanStory);
    reindexStoryNarrativeData(
      db,
      user.id,
      cleanStory.id,
      cleanStory.title,
      Boolean(cleanStory.archived),
    );
    res.json({ story: cleanStory });
  },
);

// --- 4D Narrative Memory, Scene Panel, Character Evolutions & Branches ---
app.get('/api/stories/:id/narrative-state', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const row = getOwnedStoryRow(user.id, req.params.id);
  if (!row) {
    res.status(404).json({ error: 'História não encontrada.' });
    return;
  }
  const story = sanitizeStory(JSON.parse(row.data_json) as Story);
  const memories = listNarrativeMemories(db, user.id, story.id);
  const scenePanel = getScenePanel(db, user.id, story);
  const evolutions = listCharacterEvolutions(db, user.id, story.id);
  res.json({ memories, scenePanel, evolutions });
});

app.post('/api/stories/:id/memories', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const row = getOwnedStoryRow(user.id, req.params.id);
  if (!row) {
    res.status(404).json({ error: 'História não encontrada.' });
    return;
  }
  const story = JSON.parse(row.data_json) as Story;
  const body = req.body as Record<string, unknown>;
  const content = typeof body.content === 'string' ? body.content.trim() : '';
  if (!content) {
    res.status(400).json({ error: 'Conteúdo da memória é obrigatório.' });
    return;
  }
  const saved = upsertNarrativeMemory(db, user.id, {
    ...(body as Record<string, unknown>),
    storyId: story.id,
    content,
  });
  reindexStoryNarrativeData(db, user.id, story.id, story.title, row.archived === 1);
  res.json({ memory: saved.item, deduplicated: saved.deduplicated });
});

app.get(
  '/api/stories/:id/memories/:memoryId/versions',
  requireAuth,
  (req: AuthenticatedRequest, res) => {
    const user = req.authUser!;
    if (!getOwnedStoryRow(user.id, req.params.id)) {
      res.status(404).json({ error: 'História não encontrada.' });
      return;
    }
    res.json({ versions: listNarrativeMemoryVersions(db, user.id, req.params.memoryId) });
  },
);

app.post(
  '/api/stories/:id/memories/:memoryId/restore',
  requireAuth,
  (req: AuthenticatedRequest, res) => {
    const user = req.authUser!;
    const row = getOwnedStoryRow(user.id, req.params.id);
    if (!row) {
      res.status(404).json({ error: 'História não encontrada.' });
      return;
    }
    const story = JSON.parse(row.data_json) as Story;
    const { versionId } = (req.body || {}) as { versionId?: string };
    if (!versionId) {
      res.status(400).json({ error: 'Informe a versão da memória.' });
      return;
    }
    const restored = restoreNarrativeMemoryVersion(db, user.id, req.params.memoryId, versionId);
    if (!restored) {
      res.status(404).json({ error: 'Versão da memória não encontrada.' });
      return;
    }
    reindexStoryNarrativeData(db, user.id, story.id, story.title, row.archived === 1);
    res.json({ memory: restored });
  },
);

app.delete(
  '/api/stories/:id/memories/:memoryId',
  requireAuth,
  (req: AuthenticatedRequest, res) => {
    const user = req.authUser!;
    const row = getOwnedStoryRow(user.id, req.params.id);
    if (!row) {
      res.status(404).json({ error: 'História não encontrada.' });
      return;
    }
    const story = JSON.parse(row.data_json) as Story;
    const ok = softDeleteNarrativeMemory(db, user.id, req.params.memoryId);
    if (!ok) {
      res.status(404).json({ error: 'Memória não encontrada.' });
      return;
    }
    reindexStoryNarrativeData(db, user.id, story.id, story.title, row.archived === 1);
    res.json({ ok: true });
  },
);

app.put('/api/stories/:id/scene', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const row = getOwnedStoryRow(user.id, req.params.id);
  if (!row) {
    res.status(404).json({ error: 'História não encontrada.' });
    return;
  }
  const story = JSON.parse(row.data_json) as Story;
  const incoming = req.body as ScenePanelState;
  if (!incoming || typeof incoming !== 'object') {
    res.status(400).json({ error: 'Dados do painel de cena inválidos.' });
    return;
  }
  const synced = saveScenePanelAndSyncStory(db, user.id, story.id, incoming);
  reindexStoryNarrativeData(db, user.id, story.id, story.title, row.archived === 1);
  res.json({
    scenePanel: synced.scenePanel,
    story: synced.story ? sanitizeStory(synced.story) : undefined,
  });
});

app.post('/api/stories/:id/evolutions', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const row = getOwnedStoryRow(user.id, req.params.id);
  if (!row) {
    res.status(404).json({ error: 'História não encontrada.' });
    return;
  }
  const story = JSON.parse(row.data_json) as Story;
  const body = req.body as {
    characterName?: string;
    targetCharacterName?: string;
    characterId?: string;
    dimension?: CharacterEvolutionDimension;
    aspectLabel?: string;
    previousState?: string;
    newState?: string;
    triggerReason?: string;
    triggerEvent?: string;
    sceneReference?: string;
    trustScore?: number;
    inStoryDate?: string;
    messageId?: string;
    status?: 'confirmada' | 'inferida';
  };
  if (!body.characterName?.trim() || !body.newState?.trim()) {
    res.status(400).json({ error: 'Informe personagem e novo estado de evolução.' });
    return;
  }
  const beforeCount = listCharacterEvolutions(db, user.id, row.id).length;
  const created = addCharacterEvolution(db, user.id, {
    storyId: row.id,
    characterId: body.characterId,
    characterName: body.characterName.trim(),
    targetCharacterName: body.targetCharacterName?.trim() || undefined,
    dimension: body.dimension || 'emocional',
    aspectLabel: body.aspectLabel?.trim() || undefined,
    previousState: body.previousState,
    newState: body.newState.trim(),
    triggerReason: body.triggerReason,
    triggerEvent: body.triggerEvent,
    sceneReference: body.sceneReference,
    trustScore: body.trustScore,
    inStoryDate: body.inStoryDate,
    messageId: body.messageId,
    status: body.status || 'confirmada',
    source: body.status === 'inferida' ? 'ai' : 'manual',
  });
  const afterCount = listCharacterEvolutions(db, user.id, row.id).length;
  reindexStoryNarrativeData(db, user.id, story.id, story.title, row.archived === 1);
  res.json({ evolution: created, updated: afterCount === beforeCount });
});

app.patch(
  '/api/stories/:id/evolutions/:evolutionId',
  requireAuth,
  (req: AuthenticatedRequest, res) => {
    const user = req.authUser!;
    const row = getOwnedStoryRow(user.id, req.params.id);
    if (!row) {
      res.status(404).json({ error: 'História não encontrada.' });
      return;
    }
    const story = JSON.parse(row.data_json) as Story;
    const body = req.body as {
      newState?: string;
      trustScore?: number | null;
      triggerReason?: string;
      triggerEvent?: string;
      sceneReference?: string;
      inStoryDate?: string;
    };
    if (!body.newState?.trim()) {
      res.status(400).json({ error: 'Informe o estado corrigido para salvar a correção manual.' });
      return;
    }
    const updated = correctCharacterEvolution(
      db,
      user.id,
      row.id,
      req.params.evolutionId,
      {
        newState: body.newState.trim(),
        trustScore: body.trustScore,
        triggerReason: body.triggerReason,
        triggerEvent: body.triggerEvent,
        sceneReference: body.sceneReference,
        inStoryDate: body.inStoryDate,
      },
    );
    if (!updated) {
      res.status(404).json({ error: 'Registro de evolução não encontrado.' });
      return;
    }
    reindexStoryNarrativeData(db, user.id, story.id, story.title, row.archived === 1);
    res.json({ evolution: updated });
  },
);

app.delete(
  '/api/stories/:id/evolutions/:evolutionId',
  requireAuth,
  (req: AuthenticatedRequest, res) => {
    const user = req.authUser!;
    const row = getOwnedStoryRow(user.id, req.params.id);
    if (!row) {
      res.status(404).json({ error: 'História não encontrada.' });
      return;
    }
    const story = JSON.parse(row.data_json) as Story;
    const ok = deleteCharacterEvolution(db, user.id, req.params.evolutionId);
    if (ok) {
      reindexStoryNarrativeData(db, user.id, story.id, story.title, row.archived === 1);
    }
    res.json({ ok });
  },
);

app.post('/api/stories/:id/extract-narrative', requireAuth, async (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const row = getOwnedStoryRow(user.id, req.params.id);
  if (!row) {
    res.status(404).json({ error: 'História não encontrada.' });
    return;
  }
  const story = sanitizeStory(JSON.parse(row.data_json) as Story);
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  const candidates = resolveUserProviderCandidates(
    user.id,
    story.provider,
    story.model,
    user.profile,
  );
  if (candidates.length === 0) {
    res.json({
      ok: false,
      skippedNoKey: true,
      error: 'Nenhuma chave de IA ativa configurada para atualizar a Memória 4D.',
      addedMemories: [],
      addedEvolutions: [],
      updatedScene: null,
    });
    return;
  }
  const job = claimNarrativeMemoryJob(db, user.id, story);
  if (!job.claimed) {
    if (job.status === 'succeeded') {
      res.json({
        ok: true,
        deduplicated: true,
        jobId: job.id,
        addedMemories: [],
        addedEvolutions: [],
        updatedScene: null,
      });
      return;
    }
    res.status(202).json({
      ok: false,
      queued: true,
      jobId: job.id,
      status: job.status,
      addedMemories: [],
      addedEvolutions: [],
      updatedScene: null,
    });
    return;
  }
  const result = await extractNarrativeUpdatesWithAi({
    database: db,
    userId: user.id,
    story,
    candidates,
    totalTimeoutMs: 35_000,
  });
  finishNarrativeMemoryJob(db, job.id, result);
  if (!result.ok && result.retryable) {
    res.setHeader('Retry-After', '2');
    res.status(503).json({ ...result, jobId: job.id });
    return;
  }
  if (
    result.addedMemories.length > 0 ||
    result.addedEvolutions.length > 0 ||
    result.updatedScene
  ) {
    reindexStoryNarrativeData(db, user.id, story.id, story.title, row.archived === 1);
  }
  res.json({ ...result, jobId: job.id });
});

app.get('/api/recovery-errors', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const storyId = typeof req.query.storyId === 'string' ? req.query.storyId : undefined;
  res.json({ errors: listOpenRecoveryErrors(db, user.id, storyId) });
});

app.post('/api/recovery-errors/:id/resolve', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const ok = resolveRecoveryError(db, user.id, req.params.id);
  res.json({ ok });
});

app.post('/api/stories/:id/branches', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const row = getOwnedStoryRow(user.id, req.params.id);
  if (!row) {
    res.status(404).json({ error: 'História base não encontrada.' });
    return;
  }
  const parent = sanitizeStory(JSON.parse(row.data_json) as Story);
  const { title, branchFromMessageIndex, editedMessageId, editedMessageContent } = (req.body || {}) as {
    title?: string;
    branchFromMessageIndex?: number;
    editedMessageId?: string;
    editedMessageContent?: string;
  };

  const now = Date.now();
  const cutoff =
    typeof branchFromMessageIndex === 'number' && branchFromMessageIndex >= 0
      ? branchFromMessageIndex + 1
      : parent.messages.length;
  const slicedMessages = (parent.messages || []).slice(0, cutoff).map((m) => {
    if (editedMessageId && m.id === editedMessageId && typeof editedMessageContent === 'string' && editedMessageContent.trim()) {
      const clean = editedMessageContent.trim();
      return {
        ...m,
        content: clean,
        variations: m.variations && m.variations.length > 0 ? [...m.variations.slice(0, -1), clean] : [clean],
        activeVariationIndex: m.variations && m.variations.length > 0 ? m.variations.length - 1 : 0,
      };
    }
    return { ...m };
  });

  const parentScene = getScenePanel(db, user.id, parent);
  const branchStory: Story = {
    ...parent,
    id: `story-branch-${crypto.randomUUID()}`,
    title: (title || `${parent.title} (Ramificação)`).trim(),
    branchedFromStoryId: parent.id,
    messages: slicedMessages,
    scenePanel: { ...parentScene, updatedAt: now },
    archived: false,
    version: 1,
    createdAt: now,
    updatedAt: now,
  };

  const saved = saveStorySafe(db, user.id, branchStory, {
    snapshotLabel: 'Criação de ramificação',
  });
  if (!saved.ok) {
    res.status(500).json({ error: 'Falha ao salvar ramificação.' });
    return;
  }

  cloneStoryNarrativeState(db, user.id, parent.id, saved.record.id);
  saveScenePanel(db, user.id, saved.record.id, { ...parentScene, updatedAt: now });
  const cleanBranch = sanitizeStory(saved.record);
  reindexUserStory(db, user.id, cleanBranch);
  reindexStoryNarrativeData(db, user.id, cleanBranch.id, cleanBranch.title, false);
  res.json({ story: cleanBranch });
});

function loadStoryFamily(userId: string, storyId: string): Story[] {
  const allRows = db
    .prepare(
      'SELECT data_json, version FROM stories WHERE user_id = ? AND deleted_at IS NULL ORDER BY updated_at DESC',
    )
    .all(userId) as Array<{ data_json: string; version: number | null }>;
  const allStories = allRows.map((r) =>
    sanitizeStory({ ...(JSON.parse(r.data_json) as Story), version: Number(r.version || 1) }),
  );
  const byId = new Map(allStories.map((s) => [s.id, s]));
  const current = byId.get(storyId);
  if (!current) return [];

  // Walk up to root ancestor safely
  let root = current;
  const visited = new Set<string>([root.id]);
  while (root.branchedFromStoryId && byId.has(root.branchedFromStoryId)) {
    const parent = byId.get(root.branchedFromStoryId)!;
    if (visited.has(parent.id)) break;
    visited.add(parent.id);
    root = parent;
  }

  // BFS all descendants from root
  const familyIds = new Set<string>([root.id]);
  let expanded = true;
  while (expanded) {
    expanded = false;
    for (const s of allStories) {
      if (s.branchedFromStoryId && familyIds.has(s.branchedFromStoryId) && !familyIds.has(s.id)) {
        familyIds.add(s.id);
        expanded = true;
      }
    }
  }

  return allStories.filter((s) => familyIds.has(s.id));
}

function toBranchComparisonItem(
  userId: string,
  story: Story,
  referenceBase?: Story,
): BranchComparisonItem {
  const memories = listNarrativeMemories(db, userId, story.id);
  const evolutions = listCharacterEvolutions(db, userId, story.id);
  const scene = getScenePanel(db, userId, story);

  const baseMsgs = referenceBase?.messages || story.messages || [];
  const targetMsgs = story.messages || [];
  let shared = 0;
  const minLen = Math.min(baseMsgs.length, targetMsgs.length);
  while (shared < minLen && baseMsgs[shared]?.id === targetMsgs[shared]?.id) {
    shared += 1;
  }

  return {
    id: story.id,
    title: story.title,
    branchedFromStoryId: story.branchedFromStoryId,
    messageCount: targetMsgs.length,
    activeCharacters: (story.characters || []).filter((c) => !c.archived).map((c) => c.name),
    memoryCount: memories.length,
    evolutionCount: evolutions.length,
    sceneSummary: scene.currentSceneSummary || scene.location || '',
    sharedMessagesCount: shared,
    divergentTurns: Math.max(0, targetMsgs.length - shared),
    updatedAt: story.updatedAt,
  };
}

app.get('/api/stories/:id/branches', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const family = loadStoryFamily(user.id, req.params.id);
  const base = family.find((s) => s.id === req.params.id);
  if (!base) {
    res.status(404).json({ error: 'História não encontrada.' });
    return;
  }
  const branches = family.map((s) => toBranchComparisonItem(user.id, s, base));
  res.json({ branches });
});

app.get(
  '/api/stories/:id/branches/:targetId/compare',
  requireAuth,
  (req: AuthenticatedRequest, res) => {
    const user = req.authUser!;
    const baseRow = getOwnedStoryRow(user.id, req.params.id);
    const targetRow = getOwnedStoryRow(user.id, req.params.targetId);
    if (!baseRow || !targetRow) {
      res.status(404).json({ error: 'História ou ramificação não encontrada.' });
      return;
    }

    const baseStory = sanitizeStory(JSON.parse(baseRow.data_json) as Story);
    const targetStory = sanitizeStory(JSON.parse(targetRow.data_json) as Story);

    const baseMems = listNarrativeMemories(db, user.id, baseStory.id);
    const targetMems = listNarrativeMemories(db, user.id, targetStory.id);
    const baseSet = new Set(baseMems.map((m) => m.content.trim().toLowerCase()));
    const targetSet = new Set(targetMems.map((m) => m.content.trim().toLowerCase()));

    const onlyInTargetMemories = targetMems
      .filter((m) => !baseSet.has(m.content.trim().toLowerCase()))
      .map((m) => `[${m.dimension}] ${m.content}`);
    const onlyInBaseMemories = baseMems
      .filter((m) => !targetSet.has(m.content.trim().toLowerCase()))
      .map((m) => `[${m.dimension}] ${m.content}`);

    const baseEvo = listCharacterEvolutions(db, user.id, baseStory.id);
    const targetEvo = listCharacterEvolutions(db, user.id, targetStory.id);
    const baseEvoKeys = new Set(
      baseEvo.map(
        (e) =>
          `${e.characterName.toLowerCase()}::${e.dimension}::${(e.targetCharacterName || '').toLowerCase()}::${e.newState.toLowerCase()}::${e.trustScore ?? ''}`,
      ),
    );
    const evolutionDifferences = targetEvo
      .filter(
        (e) =>
          !baseEvoKeys.has(
            `${e.characterName.toLowerCase()}::${e.dimension}::${(e.targetCharacterName || '').toLowerCase()}::${e.newState.toLowerCase()}::${e.trustScore ?? ''}`,
          ),
      )
      .map(
        (e) =>
          `${e.characterName}${e.targetCharacterName ? ` → ${e.targetCharacterName}` : ''} (${e.dimension}${typeof e.trustScore === 'number' ? ` ${e.trustScore}/100` : ''}): ${e.previousState ? `${e.previousState} -> ` : ''}${e.newState}`,
      );

    const baseScene = getScenePanel(db, user.id, baseStory);
    const targetScene = getScenePanel(db, user.id, targetStory);

    const report: BranchDiffReport = {
      base: toBranchComparisonItem(user.id, baseStory, baseStory),
      target: toBranchComparisonItem(user.id, targetStory, baseStory),
      onlyInTargetMemories,
      onlyInBaseMemories,
      evolutionDifferences,
      sceneLocationDiff: {
        base: baseScene.location,
        target: targetScene.location,
      },
    };
    res.json({ report });
  },
);

// --- Characters CRUD (Isolated by user_id, Transaction-Safe + Soft Delete + Versions) ---
app.get('/api/characters', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const rows = db
    .prepare(
      'SELECT data_json, version FROM characters WHERE user_id = ? AND deleted_at IS NULL ORDER BY updated_at DESC',
    )
    .all(user.id) as Array<{ data_json: string; version: number | null }>;
  const characters = rows.map((r) => ({
    ...(JSON.parse(r.data_json) as Character),
    version: Number(r.version || 1),
  }));
  res.json({ characters });
});

app.put('/api/characters/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const body = req.body as Character & {
    expectedVersion?: number;
    forceOverwrite?: boolean;
    snapshotLabel?: string;
  };
  if (!body || !body.id || body.id !== req.params.id) {
    res.status(400).json({ error: 'Dados do personagem inválidos.' });
    return;
  }

  const { expectedVersion, forceOverwrite, snapshotLabel, ...charPayload } = body;
  const saveRes = saveCharacterSafe(db, user.id, charPayload as Character, {
    expectedVersion,
    forceOverwrite,
    snapshotLabel,
  });

  if (saveRes.ok === false) {
    if (saveRes.reason === 'forbidden') {
      res.status(403).json({ error: 'Você não tem permissão para alterar este personagem.' });
      return;
    }
    res.status(409).json({
      error: 'Conflito de versão: este personagem foi atualizado em outro momento.',
      conflict: true,
      currentVersion: saveRes.currentVersion,
      currentCharacter: saveRes.currentRecord,
    });
    return;
  }

  reindexUserCharacter(db, user.id, saveRes.record);
  res.json({ character: saveRes.record });
});

app.delete('/api/characters/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  softDeleteCharacter(db, user.id, req.params.id);
  deleteCharacterFromIndex(db, user.id, req.params.id);
  res.json({ ok: true });
});

app.get('/api/characters/:id/versions', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  res.json({ versions: listCharacterVersions(db, user.id, req.params.id) });
});

app.post(
  '/api/characters/:id/versions/:versionId/restore',
  requireAuth,
  (req: AuthenticatedRequest, res) => {
    const user = req.authUser!;
    const restored = restoreCharacterVersion(db, user.id, req.params.id, req.params.versionId);
    if (!restored) {
      res.status(404).json({ error: 'Versão do personagem não encontrada.' });
      return;
    }
    reindexUserCharacter(db, user.id, restored);
    res.json({ character: restored });
  },
);

// --- Global Smart Search (SQLite FTS5, strictly scoped to authenticated user) ---
app.get('/api/search', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const q = typeof req.query.q === 'string' ? req.query.q : '';
  const rawType = typeof req.query.type === 'string' ? req.query.type : 'all';
  const allowedTypes: GlobalSearchEntityType[] = [
    'all',
    'character',
    'story',
    'message',
    'personality',
    'memory',
    'event',
    'scene',
  ];
  const type: GlobalSearchEntityType = allowedTypes.includes(rawType as GlobalSearchEntityType)
    ? (rawType as GlobalSearchEntityType)
    : 'all';
  const sort = req.query.sort === 'date' ? 'date' : 'relevance';
  const limit = Number(req.query.limit || 20);
  const offset = Number(req.query.offset || 0);

  const response = queryGlobalSearch(db, user.id, {
    query: q,
    type,
    sort,
    limit: Number.isFinite(limit) ? limit : 20,
    offset: Number.isFinite(offset) ? offset : 0,
  });
  res.json(response);
});

// --- Public Figure Reference Search (Verified Open Sources) ---
app.get('/api/celebrity/search', requireAuth, async (req: AuthenticatedRequest, res) => {
  const query = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  if (!query) {
    res.json({ candidates: [] });
    return;
  }
  try {
    const candidates = await searchPublicFigures(query);
    res.json({ candidates });
  } catch {
    res.status(502).json({ error: 'Não foi possível consultar fontes públicas no momento.' });
  }
});

app.get('/api/celebrity/profile', requireAuth, async (req: AuthenticatedRequest, res) => {
  const query = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  const title = typeof req.query.title === 'string' ? req.query.title.trim() : undefined;
  const lang = req.query.lang === 'en' ? 'en' : 'pt';
  const qid = typeof req.query.qid === 'string' ? req.query.qid.trim() : undefined;
  if (!query && !title) {
    res.status(400).json({ error: 'Informe um nome para consultar.' });
    return;
  }
  try {
    const profile = await fetchPublicFigureProfile({
      query: query || title || '',
      title,
      lang,
      qid,
    });
    res.json({ profile });
  } catch {
    res.status(502).json({ error: 'Erro ao consultar informações públicas da referência.' });
  }
});

// --- Global Account Memories ---
app.get('/api/memories', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const memories = db
    .prepare(
      'SELECT id, content, created_at as createdAt FROM global_memories WHERE user_id = ? AND deleted_at IS NULL ORDER BY created_at DESC',
    )
    .all(user.id);
  res.json({ memories });
});

app.post('/api/memories', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const { content } = req.body as { content?: string };
  if (!content || !content.trim()) {
    res.status(400).json({ error: 'Conteúdo da memória vazio.' });
    return;
  }
  const item = { id: `gmem-${crypto.randomUUID()}`, content: content.trim(), createdAt: Date.now() };
  db.prepare('INSERT INTO global_memories (id, user_id, content, created_at) VALUES (?, ?, ?, ?)').run(
    item.id,
    user.id,
    item.content,
    item.createdAt,
  );
  res.json({ memory: item });
});

app.delete('/api/memories', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  softDeleteAllGlobalMemories(db, user.id);
  res.json({ ok: true });
});

app.delete('/api/memories/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  softDeleteGlobalMemory(db, user.id, req.params.id);
  res.json({ ok: true });
});

// --- General Account Files (Arquivos Gerais) ---
app.get('/api/files', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const rows = db
    .prepare(
      'SELECT data_json FROM general_files WHERE user_id = ? AND deleted_at IS NULL ORDER BY updated_at DESC',
    )
    .all(user.id) as Array<{ data_json: string }>;
  const files = rows.map((r) => JSON.parse(r.data_json) as GeneralFileItem);
  res.json({ files });
});

app.put('/api/files/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const file = req.body as GeneralFileItem;
  if (!file || !file.id || file.id !== req.params.id || !file.name) {
    res.status(400).json({ error: 'Dados do arquivo inválidos.' });
    return;
  }
  const lowerName = file.name.trim().toLowerCase();
  const lowerMime = (file.mimeType || '').trim().toLowerCase();
  const blockedMime =
    lowerMime.includes('html') ||
    lowerMime.includes('svg') ||
    lowerMime.includes('javascript') ||
    lowerMime.includes('x-msdownload');
  const blockedExt = /\.(html?|svg|js|mjs|cjs|exe|bat|sh|cmd|dll)$/i.test(lowerName);
  if (blockedMime || blockedExt) {
    res.status(400).json({
      error: 'Tipo de arquivo bloqueado por segurança. Envie PDF, DOCX, DOC, TXT, MD ou imagens padrão (PNG/JPG/WEBP).',
    });
    return;
  }
  const saveRes = saveGeneralFileSafe(db, user.id, file);
  if (saveRes.ok === false) {
    res.status(403).json({ error: 'Você não tem permissão para alterar este arquivo.' });
    return;
  }
  res.json({ file: saveRes.record });
});

app.delete('/api/files/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  softDeleteGeneralFile(db, user.id, req.params.id);
  res.json({ ok: true });
});

app.post('/api/files/extract-pdf', requireAuth, async (req: AuthenticatedRequest, res) => {
  const { name, dataUrl } = req.body as { name?: string; dataUrl?: string };
  if (!dataUrl || typeof dataUrl !== 'string') {
    res.status(400).json({ error: 'Conteúdo do PDF não enviado.' });
    return;
  }
  try {
    const extracted = await extractPdfTextFromBase64(dataUrl);
    res.json({
      name: name || 'documento.pdf',
      text: extracted.text,
      totalPages: extracted.totalPages,
      isLikelyScanned: extracted.isLikelyScanned,
    });
  } catch (err) {
    res.status(422).json({
      error: err instanceof Error ? err.message : 'Não foi possível ler o texto deste PDF.',
    });
  }
});

app.post('/api/files/extract-document', requireAuth, async (req: AuthenticatedRequest, res) => {
  const { name, mimeType, dataUrl } = req.body as {
    name?: string;
    mimeType?: string;
    dataUrl?: string;
  };
  if (!dataUrl || typeof dataUrl !== 'string') {
    res.status(400).json({ error: 'Conteúdo do arquivo não enviado.' });
    return;
  }
  try {
    const extracted = await extractDocumentFromBase64({
      name: name || 'documento',
      mimeType,
      dataUrl,
    });
    res.json(extracted);
  } catch (err) {
    res.status(422).json({
      error: err instanceof Error ? err.message : 'Não foi possível extrair texto deste arquivo.',
    });
  }
});

// --- AI Generation Routes (Multi-Provider + Multi-Key Failover, 46s Deadline Guard, Safety-Preserving) ---
app.post('/api/ai/generate', requireAuth, async (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const {
    provider,
    model,
    systemInstruction,
    storyId,
    activeCharacterId,
    history,
    temperature,
    maxTokens,
  } = req.body as {
    provider?: ProviderId;
    model?: string;
    useDefaultKey?: boolean;
    systemInstruction?: string;
    storyId?: string;
    activeCharacterId?: string;
    history?: Array<{
      role: 'user' | 'assistant';
      content: string;
      attachments?: Story['messages'][0]['attachments'];
    }>;
    temperature?: number;
    maxTokens?: number;
  };

  const requestedProvider: ProviderId = provider || user.profile.defaultProvider || 'gemini';
  const candidates = resolveUserProviderCandidates(
    user.id,
    requestedProvider,
    model,
    user.profile,
  );

  if (candidates.length === 0) {
    res.status(400).json({
      error: 'Nenhuma chave API configurada. Adicione sua chave em Perfil > Chave.',
    });
    return;
  }

  try {
    const out = await executeAiWithFailover({
      candidates,
      systemInstruction: enrichNarrativeSystemInstruction(user.id, storyId, activeCharacterId, systemInstruction || 'Você é a ELLY.ia.'),
      history: history || [],
      temperature,
      maxTokens,
      qualityMode: 'narrative',
      totalTimeoutMs: 90_000,
      onCandidateError: (candidate, error) => markProviderKeyFailure(candidate.keyId, error, candidate.provider),
    });
    markProviderKeySuccess(out.keyId);
    res.json({ text: out.text, provider: out.provider, model: out.model });
  } catch (err) {
    const mapped = formatAiError(err, candidates[0]?.provider || requestedProvider);
    res.status(mapped.status).json({ error: `${mapped.message} (Provedor: ${candidates[0]?.provider || requestedProvider}; modelo: ${candidates[0]?.model || model || 'automático'})` });
  }
});

app.post('/api/ai/stream', requireAuth, async (req: AuthenticatedRequest, res) => {
  const backendStartPerf = performance.now();
  const backendReceivedAt = Date.now();
  const user = req.authUser!;
  const {
    provider,
    model,
    systemInstruction,
    storyId,
    activeCharacterId,
    history,
    temperature,
    maxTokens,
  } = req.body as {
    provider?: ProviderId;
    model?: string;
    useDefaultKey?: boolean;
    systemInstruction?: string;
    storyId?: string;
    activeCharacterId?: string;
    history?: Array<{
      role: 'user' | 'assistant';
      content: string;
      attachments?: Story['messages'][0]['attachments'];
    }>;
    temperature?: number;
    maxTokens?: number;
  };

  const providerStartPerf = performance.now();
  const requestedProvider: ProviderId = provider || user.profile.defaultProvider || 'gemini';
  const providerSelectMs = Math.round((performance.now() - providerStartPerf) * 100) / 100;

  const keyStartPerf = performance.now();
  const candidates = resolveUserProviderCandidates(
    user.id,
    requestedProvider,
    model,
    user.profile,
  );
  const keySelectMs = Math.round((performance.now() - keyStartPerf) * 100) / 100;

  if (candidates.length === 0) {
    res.status(400).json({
      error: 'Nenhuma chave API configurada. Adicione sua chave em Perfil > Chave.',
    });
    return;
  }

  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.setHeader(
    'Server-Timing',
    `provider;dur=${providerSelectMs}, key;dur=${keySelectMs}`,
  );
  res.flushHeaders?.();

  const controller = new AbortController();
  res.on('close', () => {
    if (!res.writableFinished) {
      controller.abort();
    }
  });

  const sendSse = (payload: Record<string, unknown>) => {
    if (res.writableEnded) return;
    res.write(`data: ${JSON.stringify(payload)}\n\n`);
  };

  // Keep SSE connection alive while deep-reasoning models think before emitting first token
  const keepaliveTimer = setInterval(() => {
    if (!res.writableEnded && !controller.signal.aborted) {
      res.write(': keepalive\n\n');
    }
  }, 12_000);

  try {
    const out = await executeAiStreamWithFailover({
      candidates,
      systemInstruction: enrichNarrativeSystemInstruction(user.id, storyId, activeCharacterId, systemInstruction || 'Você é a ELLY.ia.'),
      history: history || [],
      temperature,
      maxTokens,
      signal: controller.signal,
      qualityMode: 'narrative',
      totalTimeoutMs: 120_000,
      onChunk: (delta) => {
        sendSse({ delta });
      },
      onCandidateError: (candidate, error) => markProviderKeyFailure(candidate.keyId, error, candidate.provider),
    });
    markProviderKeySuccess(out.keyId);
    if (!controller.signal.aborted) {
      const totalBackendMs = Math.round((performance.now() - backendStartPerf) * 100) / 100;
      sendSse({
        done: true,
        text: out.text,
        provider: out.provider,
        model: out.model,
        timings: {
          backendReceivedAt,
          providerSelectMs,
          keySelectMs,
          connectionMs: out.metrics?.connectionMs ?? 0,
          firstTokenBackendMs: out.metrics?.firstTokenMs ?? 0,
          totalBackendMs,
        },
      });
    }
  } catch (err) {
    if (!controller.signal.aborted) {
      const mapped = formatAiError(err, candidates[0]?.provider || requestedProvider);
      sendSse({
        error: `${mapped.message} (Provedor: ${candidates[0]?.provider || requestedProvider}; modelo: ${candidates[0]?.model || model || 'automático'})`,
        status: mapped.status,
      });
    }
  } finally {
    clearInterval(keepaliveTimer);
    if (!res.writableEnded) {
      res.end();
    }
  }
});

app.post('/api/ai/analyze-briefing', requireAuth, async (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const { briefing, attachments, provider, model } = req.body as {
    briefing?: string;
    attachments?: Story['messages'][0]['attachments'];
    provider?: ProviderId;
    model?: string;
    useDefaultKey?: boolean;
  };

  if (!briefing || !briefing.trim()) {
    res.status(400).json({ error: 'Cole o briefing da sua história primeiro.' });
    return;
  }

  const requestedProvider: ProviderId = provider || user.profile.defaultProvider || 'gemini';
  const candidates = resolveUserProviderCandidates(
    user.id,
    requestedProvider,
    model,
    user.profile,
  );

  if (candidates.length === 0) {
    res.status(400).json({
      error: 'Configure sua chave de IA em Perfil > Chave para iniciar a História Direta.',
    });
    return;
  }

  try {
    const systemPrompt =
      'Você é a ELLY.ia. Leia todo o briefing, a lista de personagens criados/vinculados (incluindo suas fichas e tags comportamentais), a História Geral explicando como cada personagem está interligado no momento atual do começo da história, e todos os arquivos gerais anexados. Comece imediatamente a primeira cena da história de forma envolvente e fiel às interligações atuais, mantendo as falas dos personagens marcadas com `Nome:` e NUNCA controlando a personagem da usuária.';
    const out = await executeAiWithFailover({
      candidates,
      systemInstruction: systemPrompt,
      history: [{ role: 'user', content: briefing, attachments }],
      temperature: 0.85,
      totalTimeoutMs: 46_000,
    });
    res.json({ text: out.text, provider: out.provider, model: out.model });
  } catch (err) {
    const mapped = formatAiError(err, candidates[0]?.provider || requestedProvider);
    res.status(mapped.status).json({ error: `${mapped.message} (Provedor: ${candidates[0]?.provider || requestedProvider}; modelo: ${candidates[0]?.model || model || 'automático'})` });
  }
});

app.post('/api/ai/analyze-simplified-story', requireAuth, async (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const {
    files,
    pastedPrompt,
    additionalPrompt,
    intensity,
    isAdult20,
    showWarnings,
    provider,
    model,
  } = req.body as {
    files?: Story['messages'][0]['attachments'];
    pastedPrompt?: string;
    additionalPrompt?: string;
    intensity?: 1 | 2 | 3 | 4;
    isAdult20?: boolean;
    showWarnings?: boolean;
    provider?: ProviderId;
    model?: string;
  };

  const safeFiles = Array.isArray(files) ? files : [];
  const safePrompt = (pastedPrompt || '').trim();
  const safeAdditional = (additionalPrompt || '').trim();

  if (safeFiles.length === 0 && !safePrompt) {
    res.status(400).json({ error: 'Envie ao menos um arquivo ou cole um prompt em texto para análise.' });
    return;
  }

  const requestedProvider: ProviderId = provider || user.profile.defaultProvider || 'gemini';
  const candidates = resolveUserProviderCandidates(
    user.id,
    requestedProvider,
    model,
    user.profile,
  );

  if (candidates.length === 0) {
    res.status(400).json({
      error: 'Nenhuma chave API configurada. Adicione sua chave em Perfil > Chave para analisar os materiais.',
    });
    return;
  }

  try {
    const out = await analyzeSimplifiedMaterialWithChunking({
      candidates,
      files: safeFiles,
      pastedPrompt: safePrompt,
      additionalPrompt: safeAdditional,
      intensity: intensity || 2,
      isAdult20: Boolean(isAdult20),
      showWarnings: showWarnings !== false,
      totalTimeoutMs: 46_000,
    });
    res.json({
      config: out.config,
      provider: out.usedProvider,
      model: out.usedModel,
    });
  } catch (err) {
    const mapped = formatAiError(err, candidates[0]?.provider || requestedProvider);
    res.status(mapped.status).json({ error: `${mapped.message} (Provedor: ${candidates[0]?.provider || requestedProvider}; modelo: ${candidates[0]?.model || model || 'automático'})` });
  }
});

app.post('/api/ai/summarize', requireAuth, async (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const { messagesText, provider, model } = req.body as {
    messagesText?: string;
    provider?: ProviderId;
    model?: string;
    useDefaultKey?: boolean;
  };

  const requestedProvider: ProviderId = provider || user.profile.defaultProvider || 'gemini';
  const candidates = resolveUserProviderCandidates(
    user.id,
    requestedProvider,
    model,
    user.profile,
  );

  if (candidates.length === 0) {
    res.status(400).json({ error: 'Nenhuma chave de IA disponível para gerar o resumo.' });
    return;
  }

  try {
    const out = await executeAiWithFailover({
      candidates,
      systemInstruction:
        'Resuma os acontecimentos, relações, segredos, promessas, conflitos, mudanças emocionais e decisões da usuária em tópicos curtos e objetivos para memória de longo prazo da história.',
      history: [{ role: 'user', content: messagesText || '' }],
      temperature: 0.4,
      totalTimeoutMs: 46_000,
    });
    res.json({ summary: out.text });
  } catch (err) {
    const mapped = formatAiError(err, candidates[0]?.provider || requestedProvider);
    res.status(mapped.status).json({ error: `${mapped.message} (Provedor: ${candidates[0]?.provider || requestedProvider}; modelo: ${candidates[0]?.model || model || 'automático'})` });
  }
});

// --- Vite / Static Frontend Setup ---
async function startServer() {
  await initializeDurablePersistence();
  const isProd = process.env.NODE_ENV === 'production';
  const parsedPort = Number.parseInt(process.env.PORT || '3000', 10);
  const PORT = Number.isFinite(parsedPort) && parsedPort > 0 ? parsedPort : 3000;

  if (!isProd) {
    // HMR is disabled in this environment; serve a lightweight /@vite/client shim
    // with full CSS injection (updateStyle/removeStyle) and no-op HMR context so
    // the browser never attempts broken WebSocket connections to port 24678.
    const viteClientNoWsShim = `
const sheetsMap = new Map();
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
  sheetsMap.set(id, style);
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    style.remove();
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
export function injectQuery(url, queryToInject) {
  if (!url || (url[0] !== '.' && url[0] !== '/')) return url;
  const pathname = url.replace(/[?#].*$/, '');
  const { search, hash } = new URL(url, 'http://vite.dev');
  return pathname + '?' + queryToInject + (search ? '&' + search.slice(1) : '') + (hash || '');
}
export class ErrorOverlay extends HTMLElement {
  close() { this.remove(); }
}
`;
    app.get('/@vite/client', (_req, res) => {
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache');
      res.send(viteClientNoWsShim);
    });

    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build not found');
      }
    });
  }

  // TLS direto: defina SSL_CERT_PATH e SSL_KEY_PATH (ex.: Let's Encrypt ou `npm run cert:dev`).
  // Sem eles, o app fala HTTP e espera um proxy/plataforma que termine o HTTPS.
  const sslCertPath = process.env.SSL_CERT_PATH;
  const sslKeyPath = process.env.SSL_KEY_PATH;
  const useTls = Boolean(sslCertPath && sslKeyPath);
  let server: http.Server | https.Server;
  if (useTls) {
    server = https.createServer(
      { cert: fs.readFileSync(sslCertPath as string), key: fs.readFileSync(sslKeyPath as string) },
      app,
    );
    server.listen(PORT, '0.0.0.0', () => {
      console.log(`ELLY.ia server running on https://0.0.0.0:${PORT}`);
    });
    // Porta HTTP opcional que apenas redireciona para o HTTPS (ex.: HTTP_REDIRECT_PORT=80).
    const redirectPort = Number.parseInt(process.env.HTTP_REDIRECT_PORT || '', 10);
    if (Number.isFinite(redirectPort) && redirectPort > 0) {
      http
        .createServer((req, res) => {
          const host = (req.headers.host || '').replace(/:\d+$/, '');
          const target = `https://${host}${PORT === 443 ? '' : `:${PORT}`}${req.url || '/'}`;
          res.writeHead(308, { Location: target });
          res.end();
        })
        .listen(redirectPort, '0.0.0.0', () => {
          console.log(`ELLY.ia redirecionando http://0.0.0.0:${redirectPort} -> HTTPS`);
        });
    }
  } else {
    server = app.listen(PORT, '0.0.0.0', () => {
      console.log(`ELLY.ia server running on http://0.0.0.0:${PORT}`);
    });
  }

  let memoryWorkerBusy = false;
  const runMemoryWorker = async () => {
    if (memoryWorkerBusy) return;
    memoryWorkerBusy = true;
    try {
      await processPendingNarrativeMemoryJobs({
        database: db,
        resolveStory: (userId, storyId) => {
          const row = getOwnedStoryRow(userId, storyId);
          return row ? sanitizeStory(JSON.parse(row.data_json) as Story) : undefined;
        },
        resolveCandidates: (userId, story) => {
          const owner = db.prepare('SELECT profile_json FROM users WHERE id = ?').get(userId) as { profile_json?: string } | undefined;
          if (!owner) return [];
          const profile = sanitizeUserProfile(JSON.parse(owner.profile_json || '{}') as UserProfile);
          return resolveUserProviderCandidates(userId, story.provider, story.model, profile);
        },
        limit: 2,
      });
    } catch (error) {
      console.error('[ELLY.ia][memory-worker] retomada falhou:', error instanceof Error ? error.message : error);
    } finally {
      memoryWorkerBusy = false;
    }
  };
  void runMemoryWorker();
  const memoryWorkerTimer = setInterval(() => void runMemoryWorker(), 15_000);
  memoryWorkerTimer.unref();

  const gracefulShutdown = () => {
    clearInterval(memoryWorkerTimer);
    checkpointDatabase(db, 'PASSIVE');
    server.close(() => {
      checkpointDatabase(db, 'TRUNCATE');
      process.exit(0);
    });
    setTimeout(() => process.exit(0), 2500).unref();
  };
  process.once('SIGTERM', gracefulShutdown);
  process.once('SIGINT', gracefulShutdown);
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
