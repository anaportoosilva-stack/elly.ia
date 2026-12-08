import {
  Character,
  CharacterEvolutionEntry,
  GeneralFileItem,
  NarrativeMemoryItem,
  ScenePanelState,
  Story,
  UserAccount,
  UserProfile,
} from '../types/elly';
import {
  buildEvolutionCanonicalKey,
  getEvolutionHistory,
} from './evolutionTimeline';
import { mergeCharacterConflict, mergeStoryConflict } from './storyMerge';

export interface PublishVaultTombstones {
  stories: Record<string, number>;
  characters: Record<string, number>;
}

export interface FullPublishVault {
  version: 1;
  userEmail: string;
  userId?: string;
  userName?: string;
  profile?: UserProfile;
  profileUpdatedAt?: number;
  stories: Story[];
  characters: Character[];
  globalMemories: Array<{ id: string; content: string; createdAt: number }>;
  generalFiles: GeneralFileItem[];
  narrativeMemories: NarrativeMemoryItem[];
  scenePanels: Array<{ storyId: string; state: ScenePanelState; updatedAt: number }>;
  characterEvolutions: CharacterEvolutionEntry[];
  tombstones: PublishVaultTombstones;
  updatedAt: number;
}

export interface DeviceRehydrationPayload {
  userEmail?: string;
  profile?: UserProfile;
  profileUpdatedAt?: number;
  stories: Story[];
  characters: Character[];
  globalMemories: Array<{ id: string; content: string; createdAt: number }>;
  generalFiles: GeneralFileItem[];
  narrativeMemories: NarrativeMemoryItem[];
  scenePanels: Array<{ storyId: string; state: ScenePanelState; updatedAt: number }>;
  characterEvolutions: CharacterEvolutionEntry[];
  tombstones?: PublishVaultTombstones;
  updatedAt: number;
}

export interface RehydrateSummary {
  changed: boolean;
  storiesMerged: number;
  charactersMerged: number;
  memoriesMerged: number;
  evolutionsMerged: number;
  scenePanelsMerged: number;
  filesMerged: number;
  globalMemoriesMerged: number;
  profileMerged: boolean;
}

const IDB_NAME = 'elly_offline_db_v1';
const IDB_STORE = 'kv';
const VAULT_KEY = 'elly_publish_vault_v1';
const TOMBSTONES_KEY = 'elly_publish_tombstones_v1';
const LEGACY_SNAPSHOT_PREFIX = 'elly_workspace_snapshot_v2:';
const LEGACY_NARRATIVE_PREFIX = 'elly_narrative_cache_v1:';

function idbAvailable(): boolean {
  return typeof window !== 'undefined' && typeof window.indexedDB !== 'undefined';
}

function openIdb(): Promise<IDBDatabase | null> {
  if (!idbAvailable()) return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbGetAllEntries(): Promise<Array<{ key: string; value: unknown }>> {
  const db = await openIdb();
  if (!db) return [];
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const store = tx.objectStore(IDB_STORE);
      const keysReq = store.getAllKeys();
      const valsReq = store.getAll();
      let keys: IDBValidKey[] = [];
      let vals: unknown[] = [];
      let done = 0;
      const finish = () => {
        done += 1;
        if (done === 2) {
          const out: Array<{ key: string; value: unknown }> = [];
          for (let i = 0; i < keys.length; i++) {
            out.push({ key: String(keys[i]), value: vals[i] });
          }
          resolve(out);
        }
      };
      keysReq.onsuccess = () => {
        keys = keysReq.result || [];
        finish();
      };
      valsReq.onsuccess = () => {
        vals = valsReq.result || [];
        finish();
      };
      keysReq.onerror = () => resolve([]);
      valsReq.onerror = () => resolve([]);
    } catch {
      resolve([]);
    } finally {
      setTimeout(() => db.close(), 50);
    }
  });
}

async function idbSet(key: string, value: unknown): Promise<void> {
  const db = await openIdb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    } finally {
      setTimeout(() => db.close(), 50);
    }
  });
}

async function idbGet<T>(key: string): Promise<T | null> {
  const db = await openIdb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(key);
      req.onsuccess = () => resolve((req.result as T) ?? null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    } finally {
      setTimeout(() => db.close(), 50);
    }
  });
}

async function idbDelete(key: string): Promise<void> {
  const db = await openIdb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    } finally {
      setTimeout(() => db.close(), 50);
    }
  });
}

export function loadLocalTombstones(): PublishVaultTombstones {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(TOMBSTONES_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<PublishVaultTombstones>;
        return {
          stories: parsed.stories && typeof parsed.stories === 'object' ? parsed.stories : {},
          characters:
            parsed.characters && typeof parsed.characters === 'object' ? parsed.characters : {},
        };
      }
    }
  } catch {
    // ignore
  }
  return { stories: {}, characters: {} };
}

function writeLocalTombstones(tombstones: PublishVaultTombstones): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(TOMBSTONES_KEY, JSON.stringify(tombstones));
    }
  } catch {
    // ignore
  }
}

export async function recordLocalDeletionTombstone(
  kind: 'story' | 'character',
  id: string,
): Promise<void> {
  if (!id) return;
  const now = Date.now();
  const tombstones = loadLocalTombstones();
  if (kind === 'story') {
    tombstones.stories[id] = now;
  } else {
    tombstones.characters[id] = now;
  }
  writeLocalTombstones(tombstones);

  // Also prune the deleted item immediately from the saved publish vault so it cannot resurrect
  const existingVault = await idbGet<FullPublishVault>(VAULT_KEY);
  if (existingVault) {
    const nextVault: FullPublishVault = {
      ...existingVault,
      stories:
        kind === 'story'
          ? (existingVault.stories || []).filter((s) => s.id !== id)
          : existingVault.stories || [],
      characters:
        kind === 'character'
          ? (existingVault.characters || []).filter((c) => c.id !== id)
          : existingVault.characters || [],
      narrativeMemories:
        kind === 'story'
          ? (existingVault.narrativeMemories || []).filter((m) => m.storyId !== id)
          : existingVault.narrativeMemories || [],
      scenePanels:
        kind === 'story'
          ? (existingVault.scenePanels || []).filter((sp) => sp.storyId !== id)
          : existingVault.scenePanels || [],
      characterEvolutions:
        kind === 'story'
          ? (existingVault.characterEvolutions || []).filter((e) => e.storyId !== id)
          : existingVault.characterEvolutions || [],
      tombstones,
      updatedAt: now,
    };
    await idbSet(VAULT_KEY, nextVault);
  }
}

export async function clearLocalDeletionTombstone(
  kind: 'story' | 'character',
  id: string,
): Promise<void> {
  if (!id) return;
  const tombstones = loadLocalTombstones();
  const bucket = kind === 'story' ? tombstones.stories : tombstones.characters;
  let localChanged = false;
  if (Object.prototype.hasOwnProperty.call(bucket, id)) {
    delete bucket[id];
    localChanged = true;
    writeLocalTombstones(tombstones);
  }

  // Also clear tombstone inside the IndexedDB publish vault and compact localStorage vault mirror
  const existingVault = await idbGet<FullPublishVault>(VAULT_KEY);
  if (existingVault?.tombstones) {
    const vaultBucket =
      kind === 'story'
        ? existingVault.tombstones.stories || {}
        : existingVault.tombstones.characters || {};
    if (Object.prototype.hasOwnProperty.call(vaultBucket, id) || localChanged) {
      const nextStoriesTomb = { ...(existingVault.tombstones.stories || {}) };
      const nextCharsTomb = { ...(existingVault.tombstones.characters || {}) };
      if (kind === 'story') {
        delete nextStoriesTomb[id];
      } else {
        delete nextCharsTomb[id];
      }
      const nextVault: FullPublishVault = {
        ...existingVault,
        tombstones: {
          stories: nextStoriesTomb,
          characters: nextCharsTomb,
        },
        updatedAt: Date.now(),
      };
      await idbSet(VAULT_KEY, nextVault);
    }
  }

  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const rawMirror = window.localStorage.getItem(VAULT_KEY);
      if (rawMirror) {
        const parsedMirror = JSON.parse(rawMirror) as Partial<FullPublishVault>;
        const mirrorBucket =
          kind === 'story'
            ? parsedMirror.tombstones?.stories
            : parsedMirror.tombstones?.characters;
        if (mirrorBucket && Object.prototype.hasOwnProperty.call(mirrorBucket, id)) {
          delete mirrorBucket[id];
          window.localStorage.setItem(VAULT_KEY, JSON.stringify(parsedMirror));
        }
      }
    }
  } catch {
    // ignore storage errors
  }
}

/**
 * Pure merger combining multiple device snapshots/vaults into a single canonical DeviceRehydrationPayload.
 * Never loses messages, stories, characters, 4D memories, scene panels, or chronological evolution history.
 */
export function mergeDevicePayloads(
  sources: Array<Partial<DeviceRehydrationPayload>>,
  targetEmail?: string,
): DeviceRehydrationPayload {
  const normEmail = targetEmail?.trim().toLowerCase();
  const storiesById = new Map<string, Story>();
  const charsById = new Map<string, Character>();
  const globalMemById = new Map<string, { id: string; content: string; createdAt: number }>();
  const filesById = new Map<string, GeneralFileItem>();
  const narrMemById = new Map<string, NarrativeMemoryItem>();
  const scenesByStory = new Map<string, { storyId: string; state: ScenePanelState; updatedAt: number }>();
  const evoByKey = new Map<string, CharacterEvolutionEntry>();
  const tombstones: PublishVaultTombstones = { stories: {}, characters: {} };

  let bestProfile: UserProfile | undefined;
  let bestProfileTs = 0;
  let maxUpdatedAt = 0;

  for (const src of sources) {
    if (!src) continue;
    if (normEmail && src.userEmail && src.userEmail.trim().toLowerCase() !== normEmail) {
      continue;
    }
    maxUpdatedAt = Math.max(maxUpdatedAt, Number(src.updatedAt || 0));

    if (src.tombstones) {
      for (const [sid, ts] of Object.entries(src.tombstones.stories || {})) {
        tombstones.stories[sid] = Math.max(tombstones.stories[sid] || 0, Number(ts || 0));
      }
      for (const [cid, ts] of Object.entries(src.tombstones.characters || {})) {
        tombstones.characters[cid] = Math.max(tombstones.characters[cid] || 0, Number(ts || 0));
      }
    }

    if (src.profile) {
      const pTs = Number(src.profileUpdatedAt || src.updatedAt || 0);
      if (!bestProfile || pTs >= bestProfileTs) {
        bestProfile = src.profile;
        bestProfileTs = pTs;
      }
    }

    for (const st of src.stories || []) {
      if (!st || !st.id || !st.title) continue;
      const existing = storiesById.get(st.id);
      if (!existing) {
        storiesById.set(st.id, st);
      } else {
        // Merge safely so messages and newer fields from either source survive
        const merged =
          Number(st.updatedAt || 0) >= Number(existing.updatedAt || 0)
            ? mergeStoryConflict(st, existing)
            : mergeStoryConflict(existing, st);
        storiesById.set(st.id, merged);
      }
    }

    for (const ch of src.characters || []) {
      if (!ch || !ch.id || !ch.name) continue;
      const existing = charsById.get(ch.id);
      if (!existing) {
        charsById.set(ch.id, ch);
      } else {
        const merged =
          Number(ch.updatedAt || 0) >= Number(existing.updatedAt || 0)
            ? mergeCharacterConflict(ch, existing)
            : mergeCharacterConflict(existing, ch);
        charsById.set(ch.id, merged);
      }
    }

    for (const gm of src.globalMemories || []) {
      if (!gm || !gm.content) continue;
      const key = gm.id || gm.content.trim().toLowerCase();
      if (!globalMemById.has(key)) {
        globalMemById.set(key, gm);
      }
    }

    for (const gf of src.generalFiles || []) {
      if (!gf || !gf.id || !gf.name) continue;
      const existing = filesById.get(gf.id);
      if (!existing) {
        filesById.set(gf.id, gf);
      } else {
        // Prefer the copy that retains dataUrl (IndexedDB copy over compact localStorage copy)
        filesById.set(gf.id, {
          ...existing,
          ...gf,
          dataUrl: gf.dataUrl || existing.dataUrl,
          textContent: gf.textContent || existing.textContent,
        });
      }
    }

    for (const nm of src.narrativeMemories || []) {
      if (!nm || !nm.id || !nm.storyId || !nm.content) continue;
      const existing = narrMemById.get(nm.id);
      if (!existing || Number(nm.updatedAt || 0) >= Number(existing.updatedAt || 0)) {
        narrMemById.set(nm.id, nm);
      }
    }

    for (const sp of src.scenePanels || []) {
      if (!sp || !sp.storyId || !sp.state) continue;
      const ts = Number(sp.updatedAt || sp.state.updatedAt || 0);
      const existing = scenesByStory.get(sp.storyId);
      if (!existing || ts >= existing.updatedAt) {
        scenesByStory.set(sp.storyId, { storyId: sp.storyId, state: sp.state, updatedAt: ts });
      }
    }

    for (const ev of src.characterEvolutions || []) {
      if (!ev || !ev.storyId || !ev.characterName || !ev.newState) continue;
      const cKey = `${ev.storyId}::${buildEvolutionCanonicalKey(
        ev.characterName,
        ev.dimension,
        ev.targetCharacterName,
        ev.aspectLabel,
      )}`;
      const existing = evoByKey.get(cKey);
      if (!existing) {
        evoByKey.set(cKey, ev);
      } else {
        // Union chronological history steps from both sources
        const stepMap = new Map<string, ReturnType<typeof getEvolutionHistory>[number]>();
        for (const h of [...getEvolutionHistory(existing), ...getEvolutionHistory(ev)]) {
          const hKey = h.id || `${h.createdAt}:${h.newState}:${h.newValue ?? ''}`;
          stepMap.set(hKey, h);
        }
        const mergedHistory = Array.from(stepMap.values()).sort(
          (a, b) => (a.createdAt || 0) - (b.createdAt || 0),
        );
        const latestStep = mergedHistory[mergedHistory.length - 1];
        const newer =
          Number(ev.updatedAt || ev.createdAt || 0) >=
          Number(existing.updatedAt || existing.createdAt || 0)
            ? ev
            : existing;
        evoByKey.set(cKey, {
          ...newer,
          newState: latestStep?.newState || newer.newState,
          trustScore:
            latestStep?.newValue !== undefined ? latestStep.newValue : newer.trustScore,
          previousState: latestStep?.previousState ?? newer.previousState,
          triggerReason: latestStep?.triggerReason ?? newer.triggerReason,
          triggerEvent: latestStep?.triggerEvent ?? newer.triggerEvent,
          sceneReference: latestStep?.sceneReference ?? newer.sceneReference,
          inStoryDate: latestStep?.inStoryDate ?? newer.inStoryDate,
          updatedAt: Math.max(
            Number(existing.updatedAt || existing.createdAt || 0),
            Number(ev.updatedAt || ev.createdAt || 0),
            Number(latestStep?.createdAt || 0),
          ),
          history: mergedHistory,
        });
      }
    }
  }

  // Filter out items whose deletion tombstone is strictly newer than their updatedAt
  const stories = Array.from(storiesById.values()).filter((st) => {
    const delTs = tombstones.stories[st.id] || 0;
    return delTs <= Number(st.updatedAt || st.createdAt || 0);
  });
  const characters = Array.from(charsById.values()).filter((ch) => {
    const delTs = tombstones.characters[ch.id] || 0;
    return delTs <= Number(ch.updatedAt || 0);
  });

  return {
    userEmail: normEmail,
    profile: bestProfile,
    profileUpdatedAt: bestProfileTs || undefined,
    stories,
    characters,
    globalMemories: Array.from(globalMemById.values()),
    generalFiles: Array.from(filesById.values()),
    narrativeMemories: Array.from(narrMemById.values()),
    scenePanels: Array.from(scenesByStory.values()),
    characterEvolutions: Array.from(evoByKey.values()),
    tombstones,
    updatedAt: maxUpdatedAt || Date.now(),
  };
}

function parseEntryAsDeviceSource(
  key: string,
  rawVal: unknown,
): Partial<DeviceRehydrationPayload> | null {
  if (!rawVal || typeof rawVal !== 'object') return null;

  if (key === VAULT_KEY) {
    const v = rawVal as Partial<FullPublishVault>;
    return {
      userEmail: v.userEmail,
      profile: v.profile,
      profileUpdatedAt: v.profileUpdatedAt || v.updatedAt,
      stories: Array.isArray(v.stories) ? v.stories : [],
      characters: Array.isArray(v.characters) ? v.characters : [],
      globalMemories: Array.isArray(v.globalMemories) ? v.globalMemories : [],
      generalFiles: Array.isArray(v.generalFiles) ? v.generalFiles : [],
      narrativeMemories: Array.isArray(v.narrativeMemories) ? v.narrativeMemories : [],
      scenePanels: Array.isArray(v.scenePanels) ? v.scenePanels : [],
      characterEvolutions: Array.isArray(v.characterEvolutions) ? v.characterEvolutions : [],
      tombstones: v.tombstones,
      updatedAt: Number(v.updatedAt || 0),
    };
  }

  if (key.startsWith(LEGACY_SNAPSHOT_PREFIX)) {
    const snap = rawVal as {
      user?: UserAccount;
      stories?: Story[];
      characters?: Character[];
      generalFiles?: GeneralFileItem[];
      globalMemories?: Array<{ id: string; content: string; createdAt: number }>;
      updatedAt?: number;
    };
    return {
      userEmail: snap.user?.email,
      profile: snap.user?.profile,
      profileUpdatedAt: Number(snap.updatedAt || 0),
      stories: Array.isArray(snap.stories) ? snap.stories : [],
      characters: Array.isArray(snap.characters) ? snap.characters : [],
      globalMemories: Array.isArray(snap.globalMemories) ? snap.globalMemories : [],
      generalFiles: Array.isArray(snap.generalFiles) ? snap.generalFiles : [],
      updatedAt: Number(snap.updatedAt || 0),
    };
  }

  if (key.startsWith(LEGACY_NARRATIVE_PREFIX)) {
    // Key format: elly_narrative_cache_v1:<userId>:<storyId>
    const rest = key.slice(LEGACY_NARRATIVE_PREFIX.length);
    const firstColon = rest.indexOf(':');
    const storyId = firstColon >= 0 ? rest.slice(firstColon + 1) : '';
    const cache = rawVal as {
      memories?: NarrativeMemoryItem[];
      scenePanel?: ScenePanelState;
      evolutions?: CharacterEvolutionEntry[];
      updatedAt?: number;
    };
    return {
      narrativeMemories: Array.isArray(cache.memories) ? cache.memories : [],
      scenePanels:
        storyId && cache.scenePanel
          ? [
              {
                storyId,
                state: cache.scenePanel,
                updatedAt: Number(cache.scenePanel.updatedAt || cache.updatedAt || 0),
              },
            ]
          : [],
      characterEvolutions: Array.isArray(cache.evolutions) ? cache.evolutions : [],
      updatedAt: Number(cache.updatedAt || 0),
    };
  }

  return null;
}

/**
 * Scans BOTH IndexedDB (`elly_offline_db_v1`) and `localStorage` for ALL vaults and legacy caches,
 * including data created BEFORE an app republish (even if the server userId changed).
 */
export async function collectAllLocalDeviceData(
  userEmail?: string,
): Promise<DeviceRehydrationPayload | null> {
  const sources: Array<Partial<DeviceRehydrationPayload>> = [];

  // 1. Scan localStorage first (fallback / compact copies)
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      for (let i = 0; i < window.localStorage.length; i++) {
        const key = window.localStorage.key(i);
        if (!key) continue;
        if (
          key === VAULT_KEY ||
          key.startsWith(LEGACY_SNAPSHOT_PREFIX) ||
          key.startsWith(LEGACY_NARRATIVE_PREFIX)
        ) {
          const raw = window.localStorage.getItem(key);
          if (!raw) continue;
          try {
            const parsed = JSON.parse(raw);
            const src = parseEntryAsDeviceSource(key, parsed);
            if (src) sources.push(src);
          } catch {
            // ignore malformed JSON
          }
        }
      }
    }
  } catch {
    // ignore storage access errors
  }

  // 2. Scan IndexedDB (full-fidelity copies including attachments, all messages, all 4D data)
  const idbEntries = await idbGetAllEntries();
  for (const { key, value } of idbEntries) {
    if (
      key === VAULT_KEY ||
      key.startsWith(LEGACY_SNAPSHOT_PREFIX) ||
      key.startsWith(LEGACY_NARRATIVE_PREFIX)
    ) {
      const src = parseEntryAsDeviceSource(key, value);
      if (src) sources.push(src);
    }
  }

  const localTombstones = loadLocalTombstones();
  if (
    Object.keys(localTombstones.stories).length > 0 ||
    Object.keys(localTombstones.characters).length > 0
  ) {
    sources.push({ tombstones: localTombstones, updatedAt: Date.now() });
  }

  if (sources.length === 0) return null;

  const merged = mergeDevicePayloads(sources, userEmail);
  const hasAnyContent =
    merged.stories.length > 0 ||
    merged.characters.length > 0 ||
    merged.globalMemories.length > 0 ||
    merged.generalFiles.length > 0 ||
    merged.narrativeMemories.length > 0 ||
    merged.scenePanels.length > 0 ||
    merged.characterEvolutions.length > 0;

  return hasAnyContent ? merged : null;
}

/**
 * Persists a complete Publish Vault into IndexedDB (and compact metadata into localStorage)
 * so every story, message, character, 4D memory, scene panel, evolution history, and file
 * survives app republishes and Cloud Run container restarts.
 */
export async function saveFullPublishVault(input: {
  user: UserAccount;
  stories: Story[];
  characters: Character[];
  globalMemories: Array<{ id: string; content: string; createdAt: number }>;
  generalFiles: GeneralFileItem[];
  narrativeMemories?: NarrativeMemoryItem[];
  scenePanels?: Array<{ storyId: string; state: ScenePanelState; updatedAt: number }>;
  characterEvolutions?: CharacterEvolutionEntry[];
}): Promise<void> {
  if (!input.user?.email) return;
  const existing = await idbGet<FullPublishVault>(VAULT_KEY);
  const tombstones = loadLocalTombstones();
  const now = Date.now();

  const nextVault: FullPublishVault = {
    version: 1,
    userEmail: input.user.email.trim().toLowerCase(),
    userId: input.user.id,
    userName: input.user.name,
    profile: input.user.profile,
    profileUpdatedAt: now,
    stories: input.stories,
    characters: input.characters,
    globalMemories: input.globalMemories,
    generalFiles: input.generalFiles,
    narrativeMemories: Array.isArray(input.narrativeMemories)
      ? input.narrativeMemories
      : Array.isArray(existing?.narrativeMemories)
        ? existing.narrativeMemories
        : [],
    scenePanels: Array.isArray(input.scenePanels)
      ? input.scenePanels
      : Array.isArray(existing?.scenePanels)
        ? existing.scenePanels
        : [],
    characterEvolutions: Array.isArray(input.characterEvolutions)
      ? input.characterEvolutions
      : Array.isArray(existing?.characterEvolutions)
        ? existing.characterEvolutions
        : [],
    tombstones,
    updatedAt: now,
  };

  await idbSet(VAULT_KEY, nextVault);

  // Also keep a compact localStorage mirror (without heavy base64 dataUrls) as secondary backup
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const compact: FullPublishVault = {
        ...nextVault,
        stories: nextVault.stories.map((st) => ({
          ...st,
          messages: (st.messages || []).slice(-120).map((m) => ({
            ...m,
            attachments: m.attachments?.map((a) => ({ ...a, dataUrl: undefined })),
          })),
        })),
        generalFiles: nextVault.generalFiles.map((gf) => ({ ...gf, dataUrl: undefined })),
      };
      window.localStorage.setItem(VAULT_KEY, JSON.stringify(compact));
    }
  } catch {
    // ignore quota errors; full copy is safely in IndexedDB
  }
}

export async function updateStoryInPublishVault(
  storyId: string,
  narrative: {
    memories: NarrativeMemoryItem[];
    scenePanel: ScenePanelState;
    evolutions: CharacterEvolutionEntry[];
  },
): Promise<void> {
  if (!storyId) return;
  const existing = await idbGet<FullPublishVault>(VAULT_KEY);
  if (!existing) return;

  const existingMemories = Array.isArray(existing.narrativeMemories)
    ? existing.narrativeMemories
    : [];
  const existingScenes = Array.isArray(existing.scenePanels) ? existing.scenePanels : [];
  const existingEvos = Array.isArray(existing.characterEvolutions)
    ? existing.characterEvolutions
    : [];

  const otherMemories = existingMemories.filter((m) => m.storyId !== storyId);
  const otherScenes = existingScenes.filter((sp) => sp.storyId !== storyId);
  const otherEvos = existingEvos.filter((e) => e.storyId !== storyId);

  const nextVault: FullPublishVault = {
    ...existing,
    narrativeMemories: [...otherMemories, ...(Array.isArray(narrative.memories) ? narrative.memories : [])],
    scenePanels: [
      ...otherScenes,
      {
        storyId,
        state: narrative.scenePanel,
        updatedAt: narrative.scenePanel.updatedAt || Date.now(),
      },
    ],
    characterEvolutions: [
      ...otherEvos,
      ...(Array.isArray(narrative.evolutions) ? narrative.evolutions : []),
    ],
    updatedAt: Date.now(),
  };

  await idbSet(VAULT_KEY, nextVault);
}

export async function clearPublishVaultCompletely(): Promise<void> {
  await idbDelete(VAULT_KEY);
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(VAULT_KEY);
      window.localStorage.removeItem(TOMBSTONES_KEY);
    }
  } catch {
    // ignore
  }
}
