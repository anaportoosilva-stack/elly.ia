import {
  AttachmentItem,
  BackupEntry,
  BranchComparisonItem,
  BranchDiffReport,
  Character,
  CharacterEvolutionEntry,
  CharacterVersionEntry,
  GeneralFileItem,
  GlobalSearchEntityType,
  GlobalSearchResponse,
  ModelInfo,
  NarrativeIntensity,
  NarrativeMemoryItem,
  NarrativeMemoryVersion,
  ProviderId,
  ProviderKeySummary,
  PublicFigureCandidate,
  PublicFigureProfile,
  ScenePanelState,
  SimplifiedStoryConfig,
  Story,
  StoryVersionEntry,
  TrashBundle,
  TrashItemKind,
  UserAccount,
  UserProfile,
} from '../types/elly';
import type { DeviceRehydrationPayload, RehydrateSummary } from '../utils/publishVault';

// A sessão persistente é mantida pelo cookie HttpOnly emitido pelo servidor.
// O bearer token, quando retornado por compatibilidade com o backend legado,
// permanece somente em memória e nunca é gravado no navegador.
let inMemoryToken: string | null = null;

export class ApiError extends Error {
  status: number;
  data?: Record<string, unknown>;

  constructor(message: string, status: number, data?: Record<string, unknown>) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.data = data;
  }
}

export function setAuthToken(token: string | null): void {
  const clean = token && token.trim() ? token.trim() : null;
  inMemoryToken = clean;
}

export function getAuthToken(): string | null {
  return inMemoryToken;
}

async function apiFetch<T>(
  url: string,
  options: RequestInit & { timeoutMs?: number } = {},
): Promise<T> {
  const { timeoutMs, ...fetchOptions } = options;
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Requested-With': 'ELLY-SPA',
    ...((fetchOptions.headers as Record<string, string>) || {}),
  };
  const token = getAuthToken();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const controller = !fetchOptions.signal && timeoutMs ? new AbortController() : null;
  const timer = controller ? window.setTimeout(() => controller.abort(), timeoutMs) : null;

  try {
    const res = await fetch(url, {
      ...fetchOptions,
      headers,
      credentials: 'include',
      signal: fetchOptions.signal || controller?.signal,
    });

    const data = (await res.json().catch(() => ({}))) as T & { error?: string };
    if (!res.ok) {
      throw new ApiError(
        data.error || `Erro ${res.status} na requisição.`,
        res.status,
        data as Record<string, unknown>,
      );
    }
    return data;
  } finally {
    if (timer !== null) window.clearTimeout(timer);
  }
}

export const api = {
  // Auth
  async me(): Promise<{ user: UserAccount | null; token?: string }> {
    try {
      const res = await apiFetch<{ user: UserAccount | null; token?: string }>('/api/auth/me', {
        timeoutMs: 10_000,
      });
      if (!res.user) {
        setAuthToken(null);
      } else if (res.token) {
        setAuthToken(res.token);
      }
      return res;
    } catch (err) {
      if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
        setAuthToken(null);
      }
      throw err;
    }
  },
  async refreshSession(): Promise<{ ok: boolean; user: UserAccount; token?: string }> {
    const res = await apiFetch<{ ok: boolean; user: UserAccount; token?: string }>(
      '/api/auth/refresh',
      { method: 'POST' },
    );
    if (res.token) setAuthToken(res.token);
    return res;
  },
  async login(email: string, password: string): Promise<{ token?: string; user: UserAccount }> {
    const res = await apiFetch<{ token?: string; user: UserAccount }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    if (res.token) setAuthToken(res.token);
    return res;
  },
  async logout(): Promise<void> {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } finally {
      setAuthToken(null);
    }
  },

  // Profile & Account
  async updateProfile(name: string, profile: UserProfile): Promise<{ user: UserAccount }> {
    return apiFetch('/api/profile', {
      method: 'PUT',
      body: JSON.stringify({ name, profile }),
    });
  },
  async exportAccount(): Promise<unknown> {
    return apiFetch('/api/account/export');
  },
  async getFullSyncSnapshot(): Promise<{
    snapshot: {
      stories: Story[];
      characters: Character[];
      globalMemories: Array<{ id: string; content: string; createdAt: number }>;
      generalFiles: GeneralFileItem[];
      narrativeMemories: NarrativeMemoryItem[];
      scenePanels: Array<{ storyId: string; state: ScenePanelState; updatedAt: number }>;
      characterEvolutions: CharacterEvolutionEntry[];
    };
  }> {
    return apiFetch('/api/sync/full-snapshot', { timeoutMs: 25_000 });
  },
  async rehydrateWorkspace(payload: DeviceRehydrationPayload): Promise<{
    ok: boolean;
    summary: RehydrateSummary;
    snapshot: {
      stories: Story[];
      characters: Character[];
      globalMemories: Array<{ id: string; content: string; createdAt: number }>;
      generalFiles: GeneralFileItem[];
      narrativeMemories: NarrativeMemoryItem[];
      scenePanels: Array<{ storyId: string; state: ScenePanelState; updatedAt: number }>;
      characterEvolutions: CharacterEvolutionEntry[];
    };
  }> {
    return apiFetch('/api/sync/rehydrate', {
      method: 'POST',
      body: JSON.stringify(payload),
      timeoutMs: 30_000,
    });
  },
  async deleteAccount(): Promise<void> {
    await apiFetch('/api/account', { method: 'DELETE' });
    setAuthToken(null);
  },

  // Backups & Trash Recovery
  async listBackups(): Promise<{ backups: BackupEntry[] }> {
    return apiFetch('/api/backups');
  },
  async createBackup(kind = 'manual'): Promise<{ backup: BackupEntry }> {
    return apiFetch('/api/backups/create', {
      method: 'POST',
      body: JSON.stringify({ kind }),
    });
  },
  async restoreBackupJson(
    bundle: unknown,
    conflictStrategy: 'keep_existing' | 'merge_with_snapshot' = 'keep_existing',
  ): Promise<{
    storiesRestored: number;
    charactersRestored: number;
    memoriesRestored: number;
    filesRestored: number;
    safetyBackup: BackupEntry;
  }> {
    return apiFetch('/api/backups/restore', {
      method: 'POST',
      body: JSON.stringify({ bundle, conflictStrategy }),
    });
  },
  async getTrash(): Promise<{ trash: TrashBundle }> {
    return apiFetch('/api/trash');
  },
  async restoreTrashItem(
    kind: TrashItemKind,
    id: string,
  ): Promise<{ ok: boolean; story?: Story; character?: Character }> {
    return apiFetch('/api/trash/restore', {
      method: 'POST',
      body: JSON.stringify({ kind, id }),
    });
  },
  async permanentlyDeleteStory(storyId: string): Promise<{
    ok: boolean;
    summary: { storyId: string; deletedRows: Record<string, number>; durationMs: number };
  }> {
    return apiFetch(`/api/stories/${encodeURIComponent(storyId)}/permanent`, {
      method: 'DELETE',
      body: JSON.stringify({ confirm: true }),
    });
  },
  async emptyStoryTrash(): Promise<{
    ok: boolean;
    summary: { storyCount: number; deletedRows: Record<string, number>; durationMs: number };
  }> {
    return apiFetch('/api/trash/stories/empty', {
      method: 'POST',
      body: JSON.stringify({ confirm: true }),
    });
  },

  // Keys & Models (Multi-Key + Multi-Provider)
  async getKeys(): Promise<{ keys: ProviderKeySummary[]; hasDefaultGeminiKey: boolean }> {
    return apiFetch('/api/keys');
  },
  async saveKey(payload: {
    id?: string;
    provider: ProviderId;
    apiKey: string;
    baseUrl?: string;
    label?: string;
  }): Promise<{ ok: boolean; key: ProviderKeySummary }> {
    return apiFetch('/api/keys', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  async activateKey(id: string): Promise<{ ok: boolean }> {
    return apiFetch(`/api/keys/${encodeURIComponent(id)}/activate`, { method: 'POST' });
  },
  async deleteKeyById(id: string): Promise<void> {
    await apiFetch(`/api/keys/id/${encodeURIComponent(id)}`, { method: 'DELETE' });
  },
  async deleteKey(provider: ProviderId): Promise<void> {
    await apiFetch(`/api/keys/${provider}`, { method: 'DELETE' });
  },
  async testKey(payload: {
    provider: ProviderId;
    apiKey?: string;
    baseUrl?: string;
    model?: string;
    useSaved?: boolean;
  }): Promise<{ ok: boolean; message: string; modelsCount: number }> {
    return apiFetch('/api/keys/test', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  async listModels(
    provider: ProviderId,
    useDefault: boolean,
  ): Promise<{ models: ModelInfo[]; live: boolean }> {
    return apiFetch(
      `/api/models?provider=${encodeURIComponent(provider)}&useDefault=${useDefault ? 'true' : 'false'}`,
    );
  },

  // Stories + Versions + Message Soft Delete
  async listStories(): Promise<{ stories: Story[] }> {
    return apiFetch('/api/stories');
  },
  async saveStory(
    story: Story,
    options?: { expectedVersion?: number; forceOverwrite?: boolean; snapshotLabel?: string },
  ): Promise<{ story: Story }> {
    return apiFetch(`/api/stories/${encodeURIComponent(story.id)}`, {
      method: 'PUT',
      body: JSON.stringify({
        ...story,
        ...(options || {}),
      }),
    });
  },
  async duplicateStory(storyId: string, title?: string): Promise<{ story: Story }> {
    return apiFetch(`/api/stories/${encodeURIComponent(storyId)}/duplicate`, {
      method: 'POST',
      body: JSON.stringify({ title: title?.trim() || undefined }),
    });
  },
  async resetStoryChat(storyId: string): Promise<{
    ok: boolean;
    story: Story;
    activeMessagesCleared: number;
  }> {
    return apiFetch(`/api/stories/${encodeURIComponent(storyId)}/reset-chat`, {
      method: 'POST',
    });
  },
  async deleteStory(id: string): Promise<void> {
    await apiFetch(`/api/stories/${encodeURIComponent(id)}`, { method: 'DELETE' });
  },
  async softDeleteStoryMessage(
    storyId: string,
    msgId: string,
  ): Promise<{ ok: boolean; story: Story }> {
    return apiFetch(
      `/api/stories/${encodeURIComponent(storyId)}/messages/${encodeURIComponent(msgId)}`,
      { method: 'DELETE' },
    );
  },
  async getStoryVersions(storyId: string): Promise<{ versions: StoryVersionEntry[] }> {
    return apiFetch(`/api/stories/${encodeURIComponent(storyId)}/versions`);
  },
  async restoreStoryVersion(storyId: string, versionId: string): Promise<{ story: Story }> {
    return apiFetch(
      `/api/stories/${encodeURIComponent(storyId)}/versions/${encodeURIComponent(versionId)}/restore`,
      { method: 'POST' },
    );
  },

  // 4D Narrative Memory, Scene Panel, Evolutions & Branches
  async getNarrativeState(storyId: string): Promise<{
    memories: NarrativeMemoryItem[];
    scenePanel: ScenePanelState;
    evolutions: CharacterEvolutionEntry[];
  }> {
    return apiFetch(`/api/stories/${encodeURIComponent(storyId)}/narrative-state`);
  },
  async saveNarrativeMemory(
    storyId: string,
    memory: Partial<NarrativeMemoryItem> & { content: string },
  ): Promise<{ memory: NarrativeMemoryItem; deduplicated: boolean }> {
    return apiFetch(`/api/stories/${encodeURIComponent(storyId)}/memories`, {
      method: 'POST',
      body: JSON.stringify(memory),
    });
  },
  async deleteNarrativeMemory(storyId: string, memoryId: string): Promise<void> {
    await apiFetch(
      `/api/stories/${encodeURIComponent(storyId)}/memories/${encodeURIComponent(memoryId)}`,
      { method: 'DELETE' },
    );
  },
  async getMemoryVersions(
    storyId: string,
    memoryId: string,
  ): Promise<{ versions: NarrativeMemoryVersion[] }> {
    return apiFetch(
      `/api/stories/${encodeURIComponent(storyId)}/memories/${encodeURIComponent(memoryId)}/versions`,
    );
  },
  async restoreMemoryVersion(
    storyId: string,
    memoryId: string,
    versionId: string,
  ): Promise<{ memory: NarrativeMemoryItem }> {
    return apiFetch(
      `/api/stories/${encodeURIComponent(storyId)}/memories/${encodeURIComponent(memoryId)}/restore`,
      {
        method: 'POST',
        body: JSON.stringify({ versionId }),
      },
    );
  },
  async saveScenePanel(
    storyId: string,
    scenePanel: ScenePanelState,
  ): Promise<{ scenePanel: ScenePanelState; story?: Story }> {
    return apiFetch(`/api/stories/${encodeURIComponent(storyId)}/scene`, {
      method: 'PUT',
      body: JSON.stringify(scenePanel),
    });
  },
  async addCharacterEvolution(
    storyId: string,
    evolution: Omit<CharacterEvolutionEntry, 'id' | 'storyId' | 'createdAt' | 'history'>,
  ): Promise<{ evolution: CharacterEvolutionEntry; updated?: boolean }> {
    return apiFetch(`/api/stories/${encodeURIComponent(storyId)}/evolutions`, {
      method: 'POST',
      body: JSON.stringify(evolution),
    });
  },
  async correctCharacterEvolution(
    storyId: string,
    evolutionId: string,
    patch: {
      newState: string;
      trustScore?: number | null;
      triggerReason?: string;
      triggerEvent?: string;
      sceneReference?: string;
      inStoryDate?: string;
    },
  ): Promise<{ evolution: CharacterEvolutionEntry }> {
    return apiFetch(
      `/api/stories/${encodeURIComponent(storyId)}/evolutions/${encodeURIComponent(evolutionId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(patch),
      },
    );
  },
  async deleteCharacterEvolution(storyId: string, evolutionId: string): Promise<void> {
    await apiFetch(
      `/api/stories/${encodeURIComponent(storyId)}/evolutions/${encodeURIComponent(evolutionId)}`,
      { method: 'DELETE' },
    );
  },
  async extractNarrativeFromStory(storyId: string): Promise<{
    ok?: boolean;
    skippedNoKey?: boolean;
    addedMemories: NarrativeMemoryItem[];
    addedEvolutions: CharacterEvolutionEntry[];
    updatedScene: ScenePanelState | null;
    storyVersion?: number;
    processedMessageId?: string;
    error?: string;
    retryable?: boolean;
    recoveryId?: string;
  }> {
    return apiFetch(`/api/stories/${encodeURIComponent(storyId)}/extract-narrative`, {
      method: 'POST',
    });
  },
  async listRecoveryErrors(storyId?: string): Promise<{
    errors: Array<{
      id: string;
      storyId?: string;
      scope: string;
      errorMessage: string;
      status: 'open' | 'resolved';
      retryCount: number;
      createdAt: number;
      resolvedAt?: number;
    }>;
  }> {
    const qs = storyId ? `?storyId=${encodeURIComponent(storyId)}` : '';
    return apiFetch(`/api/recovery-errors${qs}`);
  },
  async resolveRecoveryError(id: string): Promise<{ ok: boolean }> {
    return apiFetch(`/api/recovery-errors/${encodeURIComponent(id)}/resolve`, {
      method: 'POST',
    });
  },
  async createStoryBranch(
    storyId: string,
    payload: {
      title?: string;
      branchFromMessageIndex?: number;
      editedMessageId?: string;
      editedMessageContent?: string;
    },
  ): Promise<{ story: Story }> {
    return apiFetch(`/api/stories/${encodeURIComponent(storyId)}/branches`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  async listStoryBranches(storyId: string): Promise<{ branches: BranchComparisonItem[] }> {
    return apiFetch(`/api/stories/${encodeURIComponent(storyId)}/branches`);
  },
  async compareStoryBranches(
    storyId: string,
    targetId: string,
  ): Promise<{ report: BranchDiffReport }> {
    return apiFetch(
      `/api/stories/${encodeURIComponent(storyId)}/branches/${encodeURIComponent(targetId)}/compare`,
    );
  },

  // Characters
  async listCharacters(): Promise<{ characters: Character[] }> {
    return apiFetch('/api/characters');
  },
  async saveCharacter(
    char: Character,
    options?: { expectedVersion?: number; forceOverwrite?: boolean; snapshotLabel?: string },
  ): Promise<{ character: Character }> {
    return apiFetch(`/api/characters/${encodeURIComponent(char.id)}`, {
      method: 'PUT',
      body: JSON.stringify({
        ...char,
        ...(options || {}),
      }),
    });
  },
  async deleteCharacter(id: string): Promise<void> {
    await apiFetch(`/api/characters/${encodeURIComponent(id)}`, { method: 'DELETE' });
  },
  async getCharacterVersions(charId: string): Promise<{ versions: CharacterVersionEntry[] }> {
    return apiFetch(`/api/characters/${encodeURIComponent(charId)}/versions`);
  },
  async restoreCharacterVersion(
    charId: string,
    versionId: string,
  ): Promise<{ character: Character }> {
    return apiFetch(
      `/api/characters/${encodeURIComponent(charId)}/versions/${encodeURIComponent(versionId)}/restore`,
      { method: 'POST' },
    );
  },

  // Public Figure Reference Lookup
  async searchCelebrities(q: string): Promise<{ candidates: PublicFigureCandidate[] }> {
    return apiFetch(`/api/celebrity/search?q=${encodeURIComponent(q)}`);
  },
  async getCelebrityProfile(params: {
    q?: string;
    title?: string;
    lang?: 'pt' | 'en';
    qid?: string;
  }): Promise<{ profile: PublicFigureProfile }> {
    const search = new URLSearchParams();
    if (params.q) search.set('q', params.q);
    if (params.title) search.set('title', params.title);
    if (params.lang) search.set('lang', params.lang);
    if (params.qid) search.set('qid', params.qid);
    return apiFetch(`/api/celebrity/profile?${search.toString()}`);
  },

  // Global Memories
  async listGlobalMemories(): Promise<{
    memories: Array<{ id: string; content: string; createdAt: number }>;
  }> {
    return apiFetch('/api/memories');
  },
  async addGlobalMemory(
    content: string,
  ): Promise<{ memory: { id: string; content: string; createdAt: number } }> {
    return apiFetch('/api/memories', {
      method: 'POST',
      body: JSON.stringify({ content }),
    });
  },
  async clearGlobalMemories(): Promise<void> {
    await apiFetch('/api/memories', { method: 'DELETE' });
  },

  // General Account Files & PDF Extraction
  async listGeneralFiles(): Promise<{ files: GeneralFileItem[] }> {
    return apiFetch('/api/files');
  },
  async saveGeneralFile(file: GeneralFileItem): Promise<{ file: GeneralFileItem }> {
    return apiFetch(`/api/files/${encodeURIComponent(file.id)}`, {
      method: 'PUT',
      body: JSON.stringify(file),
    });
  },
  async deleteGeneralFile(id: string): Promise<void> {
    await apiFetch(`/api/files/${encodeURIComponent(id)}`, { method: 'DELETE' });
  },
  async extractPdfText(
    name: string,
    dataUrl: string,
  ): Promise<{ name: string; text: string; totalPages: number; isLikelyScanned?: boolean }> {
    return apiFetch('/api/files/extract-pdf', {
      method: 'POST',
      body: JSON.stringify({ name, dataUrl }),
    });
  },
  async extractDocumentText(
    name: string,
    mimeType: string,
    dataUrl: string,
  ): Promise<{ name: string; text: string; totalPages: number; format: string }> {
    return apiFetch('/api/files/extract-document', {
      method: 'POST',
      body: JSON.stringify({ name, mimeType, dataUrl }),
    });
  },
  async searchGlobal(params: {
    q: string;
    type?: GlobalSearchEntityType;
    sort?: 'relevance' | 'date';
    limit?: number;
    offset?: number;
  }): Promise<GlobalSearchResponse> {
    const sp = new URLSearchParams();
    sp.set('q', params.q);
    if (params.type) sp.set('type', params.type);
    if (params.sort) sp.set('sort', params.sort);
    if (params.limit !== undefined) sp.set('limit', String(params.limit));
    if (params.offset !== undefined) sp.set('offset', String(params.offset));
    return apiFetch(`/api/search?${sp.toString()}`);
  },

  // AI Generation
  async generate(payload: {
    provider: ProviderId;
    model: string;
    useDefaultKey: boolean;
    systemInstruction: string;
    storyId?: string;
    activeCharacterId?: string;
    history: Array<{ role: 'user' | 'assistant'; content: string; attachments?: AttachmentItem[] }>;
    temperature?: number;
    maxTokens?: number;
  }): Promise<{ text: string; provider?: ProviderId; model?: string }> {
    return apiFetch('/api/ai/generate', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  async generateStream(
    payload: {
      provider: ProviderId;
      model: string;
      useDefaultKey: boolean;
      systemInstruction: string;
      storyId?: string;
      activeCharacterId?: string;
      history: Array<{ role: 'user' | 'assistant'; content: string; attachments?: AttachmentItem[] }>;
      temperature?: number;
      maxTokens?: number;
    },
    callbacks: {
      onDelta: (delta: string) => void;
      onFirstToken?: () => void;
      signal?: AbortSignal;
    },
  ): Promise<{
    text: string;
    provider?: ProviderId;
    model?: string;
    timings?: {
      backendReceivedAt: number;
      providerSelectMs: number;
      keySelectMs: number;
      connectionMs: number;
      firstTokenBackendMs: number;
      totalBackendMs: number;
    };
  }> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'X-Requested-With': 'ELLY-SPA',
    };
    const token = getAuthToken();
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    const res = await fetch('/api/ai/stream', {
      method: 'POST',
      headers,
      credentials: 'include',
      signal: callbacks.signal,
      body: JSON.stringify(payload),
    });

    if (!res.ok) {
      const errData = (await res.json().catch(() => ({}))) as { error?: string };
      throw new ApiError(errData.error || `Erro ${res.status} na requisição.`, res.status, errData);
    }

    if (!res.body) {
      const fallback = await apiFetch<{ text: string; provider?: ProviderId; model?: string }>(
        '/api/ai/generate',
        {
          method: 'POST',
          body: JSON.stringify(payload),
          signal: callbacks.signal,
        },
      );
      if (fallback.text) callbacks.onDelta(fallback.text);
      return fallback;
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder('utf-8');
    let buffer = '';
    let accumulated = '';
    let finalDoneText = '';
    let usedProvider: ProviderId | undefined;
    let usedModel: string | undefined;
    let firstTokenFired = false;
    let serverTimings:
      | {
          backendReceivedAt: number;
          providerSelectMs: number;
          keySelectMs: number;
          connectionMs: number;
          firstTokenBackendMs: number;
          totalBackendMs: number;
        }
      | undefined;

    const processLine = (line: string) => {
      const trimmed = line.trim();
      if (!trimmed || !trimmed.startsWith('data:')) return;
      const jsonStr = trimmed.slice(5).trim();
      if (!jsonStr) return;
      const parsed = JSON.parse(jsonStr) as {
        delta?: string;
        done?: boolean;
        text?: string;
        provider?: ProviderId;
        model?: string;
        error?: string;
        status?: number;
        timings?: {
          backendReceivedAt: number;
          providerSelectMs: number;
          keySelectMs: number;
          connectionMs: number;
          firstTokenBackendMs: number;
          totalBackendMs: number;
        };
      };
      if (parsed.error) {
        throw new ApiError(parsed.error, parsed.status || 500);
      }
      if (parsed.delta) {
        if (!firstTokenFired) {
          firstTokenFired = true;
          callbacks.onFirstToken?.();
        }
        accumulated += parsed.delta;
        callbacks.onDelta(accumulated);
      }
      if (parsed.done) {
        if (typeof parsed.text === 'string') finalDoneText = parsed.text;
        if (parsed.provider) usedProvider = parsed.provider;
        if (parsed.model) usedModel = parsed.model;
        if (parsed.timings) serverTimings = parsed.timings;
      }
    };

    try {
      while (true) {
        if (callbacks.signal?.aborted) break;
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split(/\r?\n/);
        buffer = lines.pop() || '';
        for (const line of lines) {
          processLine(line);
        }
      }
      if (buffer.trim()) {
        processLine(buffer);
      }
    } finally {
      try {
        reader.releaseLock();
      } catch {
        // ignore
      }
    }

    return {
      text: finalDoneText || accumulated,
      provider: usedProvider,
      model: usedModel,
      timings: serverTimings,
    };
  },
  async analyzeBriefing(payload: {
    briefing: string;
    attachments?: AttachmentItem[];
    provider: ProviderId;
    model: string;
    useDefaultKey: boolean;
  }): Promise<{ text: string }> {
    return apiFetch('/api/ai/analyze-briefing', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  async analyzeSimplifiedStory(payload: {
    files: AttachmentItem[];
    pastedPrompt: string;
    additionalPrompt: string;
    intensity: NarrativeIntensity;
    isAdult20: boolean;
    showWarnings: boolean;
    provider: ProviderId;
    model: string;
  }): Promise<{ config: SimplifiedStoryConfig }> {
    return apiFetch('/api/ai/analyze-simplified-story', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  async summarize(payload: {
    messagesText: string;
    provider: ProviderId;
    model: string;
    useDefaultKey: boolean;
  }): Promise<{ summary: string }> {
    return apiFetch('/api/ai/summarize', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
};
