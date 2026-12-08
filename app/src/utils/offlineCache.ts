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
import { updateStoryInPublishVault } from './publishVault';

export interface StoryNarrativeCacheSnapshot {
  memories: NarrativeMemoryItem[];
  scenePanel: ScenePanelState;
  evolutions: CharacterEvolutionEntry[];
  updatedAt: number;
}

export interface WorkspaceSnapshot {
  user: UserAccount;
  stories: Story[];
  characters: Character[];
  generalFiles: GeneralFileItem[];
  globalMemories: Array<{ id: string; content: string; createdAt: number }>;
  updatedAt: number;
}

export type OfflineMutationKind =
  | 'save_story'
  | 'save_character'
  | 'save_profile'
  | 'save_scene_panel'
  | 'save_narrative_memory'
  | 'add_character_evolution'
  | 'add_global_memory'
  | 'save_general_file';

export interface PendingOfflineMutation {
  id: string;
  kind: OfflineMutationKind;
  entityId: string;
  payload: unknown;
  createdAt: number;
}

const SNAPSHOT_PREFIX = 'elly_workspace_snapshot_v2:';
const NARRATIVE_PREFIX = 'elly_narrative_cache_v1:';
const LAST_USER_KEY = 'elly_last_user_id_v2';
const QUEUE_PREFIX = 'elly_offline_queue_v2:';

const memoryFallback = new Map<string, string>();

function readRaw(key: string): string | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage.getItem(key);
    }
  } catch {
    // ignore storage quota errors
  }
  return memoryFallback.get(key) ?? null;
}

function writeRaw(key: string, value: string): void {
  memoryFallback.set(key, value);
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(key, value);
    }
  } catch {
    // ignore storage quota errors
  }
}

function removeRaw(key: string): void {
  memoryFallback.delete(key);
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(key);
    }
  } catch {
    // ignore
  }
}

const IDB_NAME = 'elly_offline_db_v1';
const IDB_STORE = 'kv';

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

export async function saveWorkspaceSnapshot(snapshot: WorkspaceSnapshot): Promise<void> {
  const userId = snapshot.user?.id;
  if (!userId) return;
  const key = `${SNAPSHOT_PREFIX}${userId}`;
  writeRaw(LAST_USER_KEY, userId);

  // Strip heavy base64 dataUrl payloads for localStorage compactness while preserving full snapshot in IDB
  const compactSnapshot: WorkspaceSnapshot = {
    ...snapshot,
    stories: snapshot.stories.map((st) => ({
      ...st,
      messages: (st.messages || []).slice(-120).map((m) => ({
        ...m,
        attachments: m.attachments?.map((a) => ({ ...a, dataUrl: undefined })),
      })),
    })),
    generalFiles: snapshot.generalFiles.map((gf) => ({ ...gf, dataUrl: undefined })),
  };

  writeRaw(key, JSON.stringify(compactSnapshot));
  await idbSet(key, snapshot);
}

export async function loadLastWorkspaceSnapshot(userId?: string): Promise<WorkspaceSnapshot | null> {
  const targetUserId = userId || readRaw(LAST_USER_KEY);
  if (!targetUserId) return null;
  const key = `${SNAPSHOT_PREFIX}${targetUserId}`;

  const fromIdb = await idbGet<WorkspaceSnapshot>(key);
  if (fromIdb && fromIdb.user?.id) {
    return fromIdb;
  }

  const raw = readRaw(key);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as WorkspaceSnapshot;
  } catch {
    return null;
  }
}

export function listPendingMutations(userId: string): PendingOfflineMutation[] {
  const raw = readRaw(`${QUEUE_PREFIX}${userId}`);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as PendingOfflineMutation[]) : [];
  } catch {
    return [];
  }
}

export function enqueueOfflineMutation(
  userId: string,
  mutation: Omit<PendingOfflineMutation, 'id' | 'createdAt'>,
): PendingOfflineMutation[] {
  const current = listPendingMutations(userId).filter(
    (m) => !(m.kind === mutation.kind && m.entityId === mutation.entityId),
  );
  const next: PendingOfflineMutation[] = [
    ...current,
    {
      ...mutation,
      id: `mut-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      createdAt: Date.now(),
    },
  ];
  writeRaw(`${QUEUE_PREFIX}${userId}`, JSON.stringify(next));
  return next;
}

export function removeOfflineMutation(userId: string, mutationId: string): PendingOfflineMutation[] {
  const next = listPendingMutations(userId).filter((m) => m.id !== mutationId);
  writeRaw(`${QUEUE_PREFIX}${userId}`, JSON.stringify(next));
  return next;
}

export async function saveStoryNarrativeCache(
  userId: string,
  storyId: string,
  state: Omit<StoryNarrativeCacheSnapshot, 'updatedAt'>,
): Promise<void> {
  if (!userId || !storyId) return;
  const key = `${NARRATIVE_PREFIX}${userId}:${storyId}`;
  const snapshot: StoryNarrativeCacheSnapshot = {
    ...state,
    updatedAt: Date.now(),
  };
  writeRaw(key, JSON.stringify(snapshot));
  await idbSet(key, snapshot);
  await updateStoryInPublishVault(storyId, {
    memories: state.memories,
    scenePanel: state.scenePanel,
    evolutions: state.evolutions,
  });
}

export async function loadStoryNarrativeCache(
  userId: string,
  storyId: string,
): Promise<StoryNarrativeCacheSnapshot | null> {
  if (!userId || !storyId) return null;
  const key = `${NARRATIVE_PREFIX}${userId}:${storyId}`;
  const fromIdb = await idbGet<StoryNarrativeCacheSnapshot>(key);
  if (fromIdb && fromIdb.scenePanel) return fromIdb;
  const raw = readRaw(key);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as StoryNarrativeCacheSnapshot;
  } catch {
    return null;
  }
}

export async function syncPendingMutations(
  userId: string,
  handlers: {
    saveStory: (story: Story) => Promise<void>;
    saveCharacter: (char: Character) => Promise<void>;
    saveProfile: (payload: { name: string; profile: UserProfile }) => Promise<void>;
    saveScenePanel?: (payload: { storyId: string; scenePanel: ScenePanelState }) => Promise<void>;
    saveNarrativeMemory?: (payload: {
      storyId: string;
      memory: Partial<NarrativeMemoryItem> & { content: string };
    }) => Promise<void>;
    addCharacterEvolution?: (payload: {
      storyId: string;
      evolution: Omit<CharacterEvolutionEntry, 'id' | 'storyId' | 'createdAt'>;
    }) => Promise<void>;
    addGlobalMemory?: (payload: { content: string }) => Promise<void>;
    saveGeneralFile?: (file: GeneralFileItem) => Promise<void>;
  },
): Promise<{ synced: number; remaining: number }> {
  const queue = listPendingMutations(userId);
  let synced = 0;

  for (const item of queue) {
    try {
      if (item.kind === 'save_story') {
        await handlers.saveStory(item.payload as Story);
      } else if (item.kind === 'save_character') {
        await handlers.saveCharacter(item.payload as Character);
      } else if (item.kind === 'save_profile') {
        await handlers.saveProfile(item.payload as { name: string; profile: UserProfile });
      } else if (item.kind === 'save_scene_panel') {
        if (!handlers.saveScenePanel) continue;
        await handlers.saveScenePanel(
          item.payload as { storyId: string; scenePanel: ScenePanelState },
        );
      } else if (item.kind === 'save_narrative_memory') {
        if (!handlers.saveNarrativeMemory) continue;
        await handlers.saveNarrativeMemory(
          item.payload as {
            storyId: string;
            memory: Partial<NarrativeMemoryItem> & { content: string };
          },
        );
      } else if (item.kind === 'add_character_evolution') {
        if (!handlers.addCharacterEvolution) continue;
        await handlers.addCharacterEvolution(
          item.payload as {
            storyId: string;
            evolution: Omit<CharacterEvolutionEntry, 'id' | 'storyId' | 'createdAt'>;
          },
        );
      } else if (item.kind === 'add_global_memory') {
        if (!handlers.addGlobalMemory) continue;
        await handlers.addGlobalMemory(item.payload as { content: string });
      } else if (item.kind === 'save_general_file') {
        if (!handlers.saveGeneralFile) continue;
        await handlers.saveGeneralFile(item.payload as GeneralFileItem);
      }
      removeOfflineMutation(userId, item.id);
      synced += 1;
    } catch {
      // Leave in queue to retry cleanly on next reconnect
    }
  }

  return { synced, remaining: listPendingMutations(userId).length };
}

export async function clearOfflineWorkspace(userId?: string): Promise<void> {
  const targetUserId = userId || readRaw(LAST_USER_KEY);
  removeRaw(LAST_USER_KEY);
  if (!targetUserId) return;
  removeRaw(`${SNAPSHOT_PREFIX}${targetUserId}`);
  removeRaw(`${QUEUE_PREFIX}${targetUserId}`);
  await idbDelete(`${SNAPSHOT_PREFIX}${targetUserId}`);
}
