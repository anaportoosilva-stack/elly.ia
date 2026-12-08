/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AuthScreen } from './components/AuthScreen';
import { CharactersView } from './components/CharactersView';
import { ChatWorkspace } from './components/ChatWorkspace';
import { DevelopCharacterModal } from './components/DevelopCharacterModal';
import { GeneralFilesModal } from './components/GeneralFilesManager';
import { GlobalSearchModal } from './components/GlobalSearchModal';
import { HomeView } from './components/HomeView';
import { Navigation } from './components/Navigation';
import { OfflineIndicator } from './components/OfflineIndicator';
import { ProfileView } from './components/ProfileView';
import { SimplifiedStoryModal } from './components/SimplifiedStoryModal';
import { StoriesView } from './components/StoriesView';
import { StoryFormModal } from './components/StoryFormModal';
import { TrashRecoveryModal } from './components/TrashRecoveryModal';
import { TutorialView } from './components/TutorialView';
import { useViewportHeight } from './hooks/useViewportHeight';
import { api, ApiError } from './services/api';
import {
  AppTab,
  Character,
  GeneralFileItem,
  GlobalSearchResult,
  Story,
  UserAccount,
  UserProfile,
  WritingMode,
} from './types/elly';
import { getDefaultModelForProvider } from './utils/apiKeyDetect';
import { getAppearanceConfig } from './utils/appearance';
import { cloneCharacterForStory } from './utils/characterDeveloper';
import {
  clearOfflineWorkspace,
  enqueueOfflineMutation,
  listPendingMutations,
  loadLastWorkspaceSnapshot,
  saveWorkspaceSnapshot,
  syncPendingMutations,
} from './utils/offlineCache';
import {
  clearLocalDeletionTombstone,
  clearPublishVaultCompletely,
  collectAllLocalDeviceData,
  recordLocalDeletionTombstone,
  saveFullPublishVault,
} from './utils/publishVault';
import { mergeCharacterConflict, mergeStoryConflict } from './utils/storyMerge';

export default function App() {
  const [user, setUser] = useState<UserAccount | null>(null);
  const [booting, setBooting] = useState(true);
  const [activeTab, setActiveTab] = useState<AppTab>('inicio');
  const [storiesSubTab, setStoriesSubTab] = useState<string | undefined>(undefined);
  const [stories, setStories] = useState<Story[]>([]);
  const storiesRef = useRef<Story[]>([]);
  storiesRef.current = stories;
  const [characters, setCharacters] = useState<Character[]>([]);
  const [generalFiles, setGeneralFiles] = useState<GeneralFileItem[]>([]);
  const [globalMemories, setGlobalMemories] = useState<
    Array<{ id: string; content: string; createdAt: number }>
  >([]);
  const [openStoryId, setOpenStoryId] = useState<string | null>(null);
  const [newStoryDraft, setNewStoryDraft] = useState<null | {
    presetMode?: WritingMode;
    initialTemplate?: Partial<Story>;
  }>(null);
  const [developingCharacter, setDevelopingCharacter] = useState<null | 'new' | Character>(null);
  const [showGeneralFilesModal, setShowGeneralFilesModal] = useState(false);
  const [showGlobalSearch, setShowGlobalSearch] = useState(false);
  const [showTrashModal, setShowTrashModal] = useState(false);
  const [simplifiedModalTarget, setSimplifiedModalTarget] = useState<null | 'new' | Story>(null);
  const [chatTargetMessageId, setChatTargetMessageId] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState('');
  const [pendingCount, setPendingCount] = useState(0);
  const [syncingOffline, setSyncingOffline] = useState(false);
  const [workspaceHydrated, setWorkspaceHydrated] = useState(false);
  const storySaveQueueRef = useRef<Map<string, Promise<Story>>>(new Map());

  const activeStory = useMemo(
    () => stories.find((s) => s.id === openStoryId) || null,
    [stories, openStoryId],
  );
  const isChatOpen = Boolean(user && activeStory && (activeTab === 'fale' || openStoryId));
  const { isKeyboardOpen } = useViewportHeight(isChatOpen);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    setTimeout(() => {
      setToastMsg((curr) => (curr === msg ? '' : curr));
    }, 3400);
  }, []);

  const refreshPendingCount = useCallback((userId?: string) => {
    const uid = userId || user?.id;
    setPendingCount(uid ? listPendingMutations(uid).length : 0);
  }, [user?.id]);

  const refreshFullPublishVault = useCallback(async (activeUser: UserAccount) => {
    try {
      const { snapshot } = await api.getFullSyncSnapshot();
      await saveFullPublishVault({
        user: activeUser,
        stories: snapshot.stories || [],
        characters: snapshot.characters || [],
        globalMemories: snapshot.globalMemories || [],
        generalFiles: snapshot.generalFiles || [],
        narrativeMemories: snapshot.narrativeMemories || [],
        scenePanels: snapshot.scenePanels || [],
        characterEvolutions: snapshot.characterEvolutions || [],
      });
    } catch {
      // Non-fatal: incremental snapshot still preserves core workspace data
    }
  }, []);

  const loadWorkspaceData = useCallback(async (activeUser?: UserAccount) => {
    const [storiesRes, charsRes, memRes, filesRes] = await Promise.all([
      api.listStories(),
      api.listCharacters(),
      api.listGlobalMemories(),
      api.listGeneralFiles(),
    ]);
    storiesRef.current = storiesRes.stories;
    setStories(storiesRes.stories);
    setCharacters(charsRes.characters);
    setGlobalMemories(memRes.memories);
    setGeneralFiles(filesRes.files);
    const targetUser = activeUser || user;
    if (targetUser) {
      await saveWorkspaceSnapshot({
        user: targetUser,
        stories: storiesRes.stories,
        characters: charsRes.characters,
        generalFiles: filesRes.files,
        globalMemories: memRes.memories,
        updatedAt: Date.now(),
      });
      await saveFullPublishVault({
        user: targetUser,
        stories: storiesRes.stories,
        characters: charsRes.characters,
        generalFiles: filesRes.files,
        globalMemories: memRes.memories,
      });
    }
  }, [user]);

  /**
   * Reconciles and restores any work preserved on this device (IndexedDB/localStorage)
   * into the server BEFORE overwriting local storage, so app republishes never wipe data.
   */
  const rehydrateAndLoadWorkspace = useCallback(
    async (activeUser: UserAccount) => {
      try {
        const localDeviceData = await collectAllLocalDeviceData(activeUser.email);
        if (localDeviceData) {
          const rehydrateRes = await api.rehydrateWorkspace(localDeviceData);
          if (rehydrateRes.summary?.changed) {
            showToast('Seus dados salvos no dispositivo foram preservados e restaurados após a atualização.');
          }
          if (rehydrateRes.snapshot) {
            const snap = rehydrateRes.snapshot;
            storiesRef.current = snap.stories || [];
            setStories(snap.stories || []);
            setCharacters(snap.characters || []);
            setGlobalMemories(snap.globalMemories || []);
            setGeneralFiles(snap.generalFiles || []);
            await saveWorkspaceSnapshot({
              user: activeUser,
              stories: snap.stories || [],
              characters: snap.characters || [],
              generalFiles: snap.generalFiles || [],
              globalMemories: snap.globalMemories || [],
              updatedAt: Date.now(),
            });
            await saveFullPublishVault({
              user: activeUser,
              stories: snap.stories || [],
              characters: snap.characters || [],
              generalFiles: snap.generalFiles || [],
              globalMemories: snap.globalMemories || [],
              narrativeMemories: snap.narrativeMemories || [],
              scenePanels: snap.scenePanels || [],
              characterEvolutions: snap.characterEvolutions || [],
            });
            setWorkspaceHydrated(true);
            return;
          }
        }
      } catch {
        // Fallback to standard workspace load if rehydrate request fails transiently
      }

      await loadWorkspaceData(activeUser);
      setWorkspaceHydrated(true);
      void refreshFullPublishVault(activeUser);
    },
    [loadWorkspaceData, refreshFullPublishVault, showToast],
  );

  const syncStoryInState = useCallback((confirmedStory: Story) => {
    setStories((prev) => {
      const exists = prev.some((s) => s.id === confirmedStory.id);
      const next = exists
        ? prev.map((s) => (s.id === confirmedStory.id ? confirmedStory : s))
        : [confirmedStory, ...prev];
      storiesRef.current = next;
      return next;
    });
  }, []);

  const handleSyncOfflineQueue = useCallback(async (targetUser?: UserAccount) => {
    const uid = targetUser?.id || user?.id;
    if (!uid || (typeof navigator !== 'undefined' && !navigator.onLine)) return;
    const queued = listPendingMutations(uid);
    if (queued.length === 0) return;

    setSyncingOffline(true);
    try {
      const res = await syncPendingMutations(uid, {
        saveStory: async (st) => {
          try {
            const saved = await api.saveStory(st, {
              expectedVersion: st.version,
              snapshotLabel: 'Sincronização offline',
            });
            syncStoryInState(saved.story);
          } catch (err) {
            if (err instanceof ApiError && err.status === 409) {
              const serverStory = err.data?.currentStory as Story | undefined;
              const merged = serverStory
                ? mergeStoryConflict(st, serverStory)
                : {
                    ...st,
                    version: Number(err.data?.currentVersion || st.version || 1),
                  };
              const retried = await api.saveStory(merged, {
                expectedVersion: merged.version,
                snapshotLabel: 'Mescla segura de sincronização offline',
              });
              syncStoryInState(retried.story);
              return;
            }
            throw err;
          }
        },
        saveCharacter: async (ch) => {
          try {
            await api.saveCharacter(ch, {
              expectedVersion: ch.version,
              snapshotLabel: 'Sincronização offline',
            });
          } catch (err) {
            if (err instanceof ApiError && err.status === 409) {
              const serverChar = err.data?.currentCharacter as Character | undefined;
              const merged = serverChar
                ? mergeCharacterConflict(ch, serverChar)
                : {
                    ...ch,
                    version: Number(err.data?.currentVersion || ch.version || 1),
                  };
              await api.saveCharacter(merged, {
                expectedVersion: merged.version,
                snapshotLabel: 'Mescla segura de sincronização offline',
              });
              return;
            }
            throw err;
          }
        },
        saveProfile: async (pl) => {
          await api.updateProfile(pl.name, pl.profile);
        },
        saveScenePanel: async (pl) => {
          const saved = await api.saveScenePanel(pl.storyId, pl.scenePanel);
          if (saved.story) syncStoryInState(saved.story);
        },
        saveNarrativeMemory: async (pl) => {
          await api.saveNarrativeMemory(pl.storyId, pl.memory);
        },
        addCharacterEvolution: async (pl) => {
          await api.addCharacterEvolution(pl.storyId, pl.evolution);
        },
        addGlobalMemory: async (pl) => {
          await api.addGlobalMemory(pl.content);
        },
        saveGeneralFile: async (file) => {
          await api.saveGeneralFile(file);
        },
      });
      setPendingCount(res.remaining);
      if (res.synced > 0) {
        await loadWorkspaceData(targetUser || user || undefined);
        showToast(`${res.synced} alteração(ões) offline sincronizada(s).`);
      }
    } finally {
      setSyncingOffline(false);
    }
  }, [loadWorkspaceData, showToast, syncStoryInState, user]);

  useEffect(() => {
    let settled = false;
    const safetyTimer = window.setTimeout(() => {
      if (!settled) {
        settled = true;
        setBooting(false);
      }
    }, 10_000);

    const init = async () => {
      try {
        const cached = await loadLastWorkspaceSnapshot();
        if (cached && cached.user) {
          setUser(cached.user);
          storiesRef.current = cached.stories || [];
          setStories(cached.stories || []);
          setCharacters(cached.characters || []);
          setGeneralFiles(cached.generalFiles || []);
          setGlobalMemories(cached.globalMemories || []);
          setPendingCount(listPendingMutations(cached.user.id).length);
        }

        if (typeof navigator !== 'undefined' && !navigator.onLine) {
          if (cached && cached.user) {
            setWorkspaceHydrated(true);
          }
          return;
        }

        try {
          const res = await api.me();
          if (res.user) {
            setUser(res.user);
            await rehydrateAndLoadWorkspace(res.user);
            await handleSyncOfflineQueue(res.user);
          } else {
            // Server explicitly reports unauthenticated session (e.g. after republish).
            // Keep IndexedDB / Publish Vault intact so logging back in rehydrates all saved work!
            setWorkspaceHydrated(false);
            setUser(null);
            storiesRef.current = [];
            setStories([]);
          }
        } catch (err) {
          if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
            setWorkspaceHydrated(false);
            setUser(null);
            // Do NOT clear offline cache or Publish Vault on session expiry / republish
          } else if (cached && cached.user) {
            setWorkspaceHydrated(true);
          }
          // Transient network / timeout / 5xx errors keep the locally cached workspace active
        }
      } finally {
        settled = true;
        window.clearTimeout(safetyTimer);
        setBooting(false);
      }
    };
    void init();
    return () => {
      window.clearTimeout(safetyTimer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Automatically sync pending mutations & refresh session when back online
  useEffect(() => {
    const onOnline = async () => {
      if (!user) return;
      try {
        await api.refreshSession();
      } catch {
        // ignore transient refresh failure
      }
      await handleSyncOfflineQueue(user);
    };
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, [handleSyncOfflineQueue, user]);

  // Persist local snapshot & Publish Vault smoothly on workspace changes (only after rehydration finishes!)
  useEffect(() => {
    if (!user || !workspaceHydrated) return;
    const timer = window.setTimeout(() => {
      void saveWorkspaceSnapshot({
        user,
        stories,
        characters,
        generalFiles,
        globalMemories,
        updatedAt: Date.now(),
      });
      void saveFullPublishVault({
        user,
        stories,
        characters,
        generalFiles,
        globalMemories,
      });
    }, 450);
    return () => window.clearTimeout(timer);
  }, [user, workspaceHydrated, stories, characters, generalFiles, globalMemories]);

  // Apply light / dark theme cleanly on <html>
  useEffect(() => {
    const theme = user?.profile.theme || 'celestial-dark';
    document.documentElement.classList.toggle('dark', theme === 'celestial-dark');
  }, [user?.profile.theme]);

  const handleAuthenticated = async (authedUser: UserAccount) => {
    setWorkspaceHydrated(false);
    setOpenStoryId(null);
    setActiveTab('inicio');
    setStoriesSubTab(undefined);
    setUser(authedUser);
    await rehydrateAndLoadWorkspace(authedUser);
    await handleSyncOfflineQueue(authedUser);
  };

  const handleSaveStory = useCallback(
    (
      story: Story,
      options?: { snapshotLabel?: string },
    ): Promise<Story> => {
      const prevTask = storySaveQueueRef.current.get(story.id) || Promise.resolve(story);

      const nextTask = prevTask
        .catch(() => story)
        .then(async () => {
          void clearLocalDeletionTombstone('story', story.id);
          const latestKnown = storiesRef.current.find((s) => s.id === story.id);
          const fresherScene =
            latestKnown?.scenePanel &&
            (!story.scenePanel ||
              (latestKnown.scenePanel.updatedAt || 0) > (story.scenePanel.updatedAt || 0))
              ? latestKnown.scenePanel
              : story.scenePanel;
          const payload: Story = {
            ...story,
            ...(fresherScene ? { scenePanel: fresherScene } : {}),
            version: latestKnown?.version ?? story.version,
            updatedAt: Date.now(),
          };

          try {
            const res = await api.saveStory(payload, {
              expectedVersion: payload.version,
              snapshotLabel: options?.snapshotLabel,
            });
            syncStoryInState(res.story);
            return res.story;
          } catch (err) {
            if (err instanceof ApiError && err.status === 409) {
              const serverStory = err.data?.currentStory as Story | undefined;
              const merged = serverStory
                ? mergeStoryConflict(payload, serverStory)
                : {
                    ...payload,
                    version: Number(err.data?.currentVersion || payload.version || 1),
                  };
              const retry = await api.saveStory(merged, {
                expectedVersion: merged.version,
                snapshotLabel: 'Mescla segura automática após conflito de versão',
              });
              syncStoryInState(retry.story);
              return retry.story;
            }

            if (user && (!(err instanceof ApiError) || err.status >= 500 || !navigator.onLine)) {
              const optimistic: Story = { ...payload, updatedAt: Date.now() };
              enqueueOfflineMutation(user.id, {
                kind: 'save_story',
                entityId: optimistic.id,
                payload: optimistic,
              });
              refreshPendingCount(user.id);
              syncStoryInState(optimistic);
              showToast('Sem conexão: alteração salva offline para sincronizar depois.');
              return optimistic;
            }
            throw err;
          }
        });

      storySaveQueueRef.current.set(story.id, nextTask);
      nextTask.finally(() => {
        if (storySaveQueueRef.current.get(story.id) === nextTask) {
          storySaveQueueRef.current.delete(story.id);
        }
      });
      return nextTask;
    },
    [refreshPendingCount, showToast, syncStoryInState, user],
  );

  const handleDeleteStory = async (id: string) => {
    await api.deleteStory(id);
    await recordLocalDeletionTombstone('story', id);
    setStories((prev) => {
      const next = prev.filter((s) => s.id !== id);
      storiesRef.current = next;
      return next;
    });
    if (openStoryId === id) setOpenStoryId(null);
    showToast('História movida para a Lixeira (recuperável).');
  };

  const handleDuplicateStory = async (id: string, title?: string) => {
    const res = await api.duplicateStory(id, title);
    setStories((prev) => {
      const next = [res.story, ...prev.filter((story) => story.id !== res.story.id)];
      storiesRef.current = next;
      return next;
    });
    showToast(`História duplicada como "${res.story.title}".`);
  };

  const handleSaveCharacter = async (char: Character) => {
    void clearLocalDeletionTombstone('character', char.id);
    const stampedChar: Character = { ...char, updatedAt: Date.now() };
    try {
      const res = await api.saveCharacter(stampedChar, { expectedVersion: stampedChar.version });
      setCharacters((prev) => {
        const exists = prev.some((c) => c.id === res.character.id);
        if (exists) return prev.map((c) => (c.id === res.character.id ? res.character : c));
        return [res.character, ...prev];
      });
      showToast(`Personagem "${res.character.name}" salvo.`);
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        const serverChar = err.data?.currentCharacter as Character | undefined;
        const merged = serverChar
          ? mergeCharacterConflict(stampedChar, serverChar)
          : {
              ...stampedChar,
              version: Number(err.data?.currentVersion || stampedChar.version || 1),
            };
        const retry = await api.saveCharacter(merged, {
          expectedVersion: merged.version,
          snapshotLabel: 'Mescla segura automática após conflito de versão',
        });
        setCharacters((prev) => {
          const exists = prev.some((c) => c.id === retry.character.id);
          if (exists) return prev.map((c) => (c.id === retry.character.id ? retry.character : c));
          return [retry.character, ...prev];
        });
        showToast(`Personagem "${retry.character.name}" mesclado e salvo com segurança.`);
        return;
      }
      if (user && (!(err instanceof ApiError) || err.status >= 500 || !navigator.onLine)) {
        const optimistic: Character = { ...stampedChar, updatedAt: Date.now() };
        enqueueOfflineMutation(user.id, {
          kind: 'save_character',
          entityId: optimistic.id,
          payload: optimistic,
        });
        refreshPendingCount(user.id);
        setCharacters((prev) => {
          const exists = prev.some((c) => c.id === optimistic.id);
          if (exists) return prev.map((c) => (c.id === optimistic.id ? optimistic : c));
          return [optimistic, ...prev];
        });
        showToast(`Personagem "${optimistic.name}" salvo offline.`);
        return;
      }
      throw err;
    }
  };

  const handleDeleteCharacter = async (id: string) => {
    await api.deleteCharacter(id);
    await recordLocalDeletionTombstone('character', id);
    setCharacters((prev) => prev.filter((c) => c.id !== id));
    showToast('Personagem movido para a Lixeira (recuperável).');
  };

  const handleAttachCharacterToStories = async (
    charsInput: Character | Character[],
    storyIds: string[],
    perStoryMemoryNote?: string,
  ) => {
    const now = Date.now();
    const charsList = Array.isArray(charsInput) ? charsInput : [charsInput];
    if (charsList.length === 0) return;

    await Promise.all(
      storyIds.map(async (storyId) => {
        const target = storiesRef.current.find((s) => s.id === storyId);
        if (!target) return;
        let nextCharacters = [...target.characters];
        for (const char of charsList) {
          const cloned = cloneCharacterForStory(char);
          const already = nextCharacters.some((c) => c.id === cloned.id);
          nextCharacters = already
            ? nextCharacters.map((c) => (c.id === cloned.id ? cloned : c))
            : [...nextCharacters, cloned];
        }
        const primaryChar = charsList[0];
        const nextMemories = perStoryMemoryNote
          ? [
              ...target.memories,
              {
                id: `mem-char-${now}-${Math.random().toString(36).slice(2, 5)}`,
                category: 'relacao' as const,
                content: `${primaryChar.name}: ${perStoryMemoryNote}`,
                createdAt: now,
              },
            ]
          : target.memories;
        await handleSaveStory({
          ...target,
          characters: nextCharacters,
          memories: nextMemories,
          updatedAt: now,
        });
      }),
    );
  };

  const handleSaveGeneralFile = async (file: GeneralFileItem) => {
    try {
      const res = await api.saveGeneralFile(file);
      setGeneralFiles((prev) => {
        const exists = prev.some((f) => f.id === res.file.id);
        if (exists) return prev.map((f) => (f.id === res.file.id ? res.file : f));
        return [res.file, ...prev];
      });
    } catch (err) {
      if (user && (!(err instanceof ApiError) || err.status >= 500 || !navigator.onLine)) {
        enqueueOfflineMutation(user.id, {
          kind: 'save_general_file',
          entityId: file.id,
          payload: file,
        });
        refreshPendingCount(user.id);
        setGeneralFiles((prev) => {
          const exists = prev.some((f) => f.id === file.id);
          if (exists) return prev.map((f) => (f.id === file.id ? file : f));
          return [file, ...prev];
        });
        showToast('Sem conexão: arquivo salvo offline para sincronizar depois.');
        return;
      }
      throw err;
    }
  };

  const handleAddGlobalMemory = async (content: string) => {
    const clean = content.trim();
    if (!clean) return;
    try {
      const res = await api.addGlobalMemory(clean);
      setGlobalMemories((prev) => [res.memory, ...prev]);
    } catch (err) {
      if (user && (!(err instanceof ApiError) || err.status >= 500 || !navigator.onLine)) {
        const optimistic = {
          id: `gmem-offline-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          content: clean,
          createdAt: Date.now(),
        };
        enqueueOfflineMutation(user.id, {
          kind: 'add_global_memory',
          entityId: optimistic.id,
          payload: { content: clean },
        });
        refreshPendingCount(user.id);
        setGlobalMemories((prev) => [optimistic, ...prev]);
        showToast('Sem conexão: memória global salva offline para sincronizar depois.');
        return;
      }
      throw err;
    }
  };

  const handleDeleteGeneralFile = async (id: string) => {
    await api.deleteGeneralFile(id);
    setGeneralFiles((prev) => prev.filter((f) => f.id !== id));
    showToast('Arquivo movido para a Lixeira (recuperável).');
  };

  const handleUpdateProfile = async (nextProfile: UserProfile, name?: string) => {
    if (!user) return;
    try {
      const res = await api.updateProfile(name || user.name, nextProfile);
      setUser(res.user);
    } catch (err) {
      if (!(err instanceof ApiError) || err.status >= 500 || !navigator.onLine) {
        const updatedUser = { ...user, name: name || user.name, profile: nextProfile };
        setUser(updatedUser);
        enqueueOfflineMutation(user.id, {
          kind: 'save_profile',
          entityId: user.id,
          payload: { name: updatedUser.name, profile: nextProfile },
        });
        refreshPendingCount(user.id);
        showToast('Preferências salvas offline.');
        return;
      }
      throw err;
    }
  };

  const ensureAndGetFaleComigo = async (): Promise<Story> => {
    const existing = storiesRef.current.find((s) => s.kind === 'fale_comigo' && !s.archived);
    if (existing) return existing;
    const now = Date.now();
    const created: Story = {
      id: `story-fale-${now}`,
      kind: 'fale_comigo',
      title: 'Fale Comigo — Oficina de Enredo',
      universe: 'Todos os seus universos',
      folder: 'Fale Comigo',
      synopsis:
        'Converse sobre enredos, teste reações de personagens e use todas as tags editáveis e recursos das histórias.',
      writingMode: 'COSMOS',
      canonSystem: 'Livre / Multiverso',
      startingPoint: 'Qualquer momento da sua narrativa.',
      userCharacter: user?.profile.callName || 'Autora',
      permanentInstructions:
        'Explore enredos, reações fiéis e cenas mantendo todas as tags gerais e por personagem ativas.',
      essentialRules: 'Nunca controlar a personagem do usuário.',
      responseSize: user?.profile.defaultResponseSize || 'media',
      perspective: user?.profile.preferredPerspective || 'terceira',
      narrativeStyle: user?.profile.narrativeStyle || 'Colaborativo e cinematográfico',
      intensity: 2,
      creativeFreedom: 'madura',
      isAdult20: false,
      contentWarnings: '',
      provider: user?.profile.defaultProvider || 'openrouter',
      model:
        user?.profile.defaultModel ||
        getDefaultModelForProvider(user?.profile.defaultProvider || 'openrouter'),
      useDefaultKey: false,
      creativity: 0.85,
      maxTokensLimit: 0,
      detailLevel: 'profundo',
      narratorColor: '#C084FC',
      thoughtColor: '#D8CCF0',
      tags: [],
      characters: [],
      memories: [],
      generalFiles: generalFiles.filter((f) => f.defaultActive),
      messages: [],
      chatMode: 'geral',
      chatCustomInstruction: '',
      chatAmigo: false,
      archived: false,
      favorite: false,
      createdAt: now,
      updatedAt: now,
    };
    return handleSaveStory(created);
  };

  const handleSelectTab = async (tab: AppTab, subTab?: string) => {
    setOpenStoryId(null);
    setChatTargetMessageId(null);
    setStoriesSubTab(subTab);
    setActiveTab(tab);
    if (tab === 'fale') {
      const fale = await ensureAndGetFaleComigo();
      setOpenStoryId(fale.id);
    }
  };

  const handleSelectGlobalSearchResult = (res: GlobalSearchResult) => {
    setShowGlobalSearch(false);
    if (res.storyId) {
      const targetStory = storiesRef.current.find((s) => s.id === res.storyId);
      setActiveTab(targetStory?.kind === 'fale_comigo' ? 'fale' : 'historias');
      setOpenStoryId(res.storyId);
      setChatTargetMessageId(res.messageId || null);
      if (targetStory?.archived) {
        showToast(`História arquivada "${targetStory.title}" aberta pela busca.`);
      }
      return;
    }

    if (res.entityType === 'character' || res.entityType === 'personality') {
      const foundChar = res.characterId
        ? characters.find((c) => c.id === res.characterId)
        : undefined;
      setOpenStoryId(null);
      setChatTargetMessageId(null);
      setActiveTab('personagens');
      if (foundChar) {
        setDevelopingCharacter(foundChar);
      }
    }
  };

  const appearance = useMemo(() => getAppearanceConfig(user?.profile), [user?.profile]);

  if (booting) {
    return (
      <div className="min-h-[100dvh] flex items-center justify-center bg-[#080610] text-purple-200 text-sm">
        Carregando ELLY.ia...
      </div>
    );
  }

  if (!user) {
    return <AuthScreen onAuthenticated={handleAuthenticated} />;
  }

  return (
    <div
      id="elly-app-root"
      data-menu-size={appearance.menuSize}
      data-title-size={appearance.titleSize}
      data-compact={appearance.compact ? 'true' : 'false'}
      data-reduce-motion={appearance.reduceMotion ? 'true' : 'false'}
      data-chat-open={isChatOpen ? 'true' : 'false'}
      style={appearance.cssVars}
      className={
        isChatOpen
          ? 'fixed inset-x-0 top-[var(--elly-vv-top,0px)] h-[var(--elly-dvh,100dvh)] w-full flex flex-col overflow-hidden bg-[var(--elly-bg)] text-[var(--elly-text)]'
          : 'min-h-[100dvh] w-full overflow-x-hidden bg-[var(--elly-bg)] text-[var(--elly-text)]'
      }
    >
      <Navigation
        activeTab={activeTab}
        onSelectTab={handleSelectTab}
        onOpenGlobalSearch={() => setShowGlobalSearch(true)}
        user={user}
        inChat={isChatOpen}
        isKeyboardOpen={isKeyboardOpen}
      />

      <main
        className={`lg:pl-64 ${
          isChatOpen
            ? 'order-2 flex-1 min-h-0 overflow-hidden'
            : 'min-h-[100dvh] pb-[calc(4.5rem+env(safe-area-inset-bottom))] lg:pb-0'
        }`}
      >
        {activeStory && isChatOpen ? (
          <ChatWorkspace
            story={activeStory}
            userId={user.id}
            allStories={stories}
            profile={user.profile}
            isKeyboardOpen={isKeyboardOpen}
            libraryCharacters={characters}
            accountFiles={generalFiles}
            globalMemories={globalMemories}
            targetMessageId={chatTargetMessageId}
            onClearTargetMessage={() => setChatTargetMessageId(null)}
            onOpenGlobalSearch={() => setShowGlobalSearch(true)}
            onOpenSimplifiedConfig={(st) => setSimplifiedModalTarget(st)}
            onSaveStory={async (st) => {
              await handleSaveStory(st);
            }}
            onSyncStoryFromServer={syncStoryInState}
            onOfflineQueueChanged={() => refreshPendingCount(user.id)}
            onDuplicateChatRules={async (targetStoryId, duplicated) => {
              const target = storiesRef.current.find((s) => s.id === targetStoryId);
              if (!target) return;
              await handleSaveStory({
                ...target,
                chatGoldenRules: [...(target.chatGoldenRules || []), ...duplicated],
                updatedAt: Date.now(),
              });
              showToast(`Regras de Ouro do Chat duplicadas para "${target.title}".`);
            }}
            onBranchStory={async (branchedStory) => {
              setStories((prev) => {
                const exists = prev.some((s) => s.id === branchedStory.id);
                const next = exists
                  ? prev.map((s) => (s.id === branchedStory.id ? branchedStory : s))
                  : [branchedStory, ...prev];
                storiesRef.current = next;
                return next;
              });
              setOpenStoryId(branchedStory.id);
              showToast(`Ramificação "${branchedStory.title}" aberta.`);
            }}
            onDeleteStory={handleDeleteStory}
            onSaveLibraryCharacter={handleSaveCharacter}
            onSaveGeneralFile={handleSaveGeneralFile}
            onAddGlobalMemory={handleAddGlobalMemory}
            onClearGlobalMemories={async () => {
              await api.clearGlobalMemories();
              setGlobalMemories([]);
            }}
            onCreateNewChat={async () => {
              if (activeTab === 'fale') {
                const archivedOld = { ...activeStory, archived: true };
                await handleSaveStory(archivedOld);
                const fresh = await ensureAndGetFaleComigo();
                setOpenStoryId(fresh.id);
              } else {
                setOpenStoryId(null);
                setActiveTab('historias');
              }
            }}
            onBack={
              activeTab === 'fale'
                ? () => handleSelectTab('inicio')
                : () => setOpenStoryId(null)
            }
            onToast={showToast}
          />
        ) : (
          <>
            {activeTab === 'inicio' && (
              <HomeView
                user={user}
                stories={stories}
                characters={characters}
                generalFilesCount={generalFiles.length}
                onNewStory={(mode) => setNewStoryDraft({ presetMode: mode || 'RPG' })}
                onOpenSimplifiedStory={() => setSimplifiedModalTarget('new')}
                onOpenDevelopCharacter={() => setDevelopingCharacter('new')}
                onOpenFaleComigo={() => handleSelectTab('fale')}
                onOpenGeneralFiles={() => setShowGeneralFilesModal(true)}
                onOpenStory={(s) => {
                  setActiveTab('historias');
                  setOpenStoryId(s.id);
                }}
                onNavigateTab={handleSelectTab}
              />
            )}

            {activeTab === 'historias' && (
              <StoriesView
                key={storiesSubTab || 'default'}
                stories={stories}
                characters={characters}
                accountFiles={generalFiles}
                profile={user.profile}
                initialSubTab={storiesSubTab}
                onSaveStory={async (st) => {
                  await handleSaveStory(st);
                }}
                onDeleteStory={handleDeleteStory}
                onDuplicateStory={handleDuplicateStory}
                onSaveCharacter={handleSaveCharacter}
                onOpenStory={(s) => setOpenStoryId(s.id)}
                onOpenSimplifiedStory={() => setSimplifiedModalTarget('new')}
                onOpenGeneralFiles={() => setShowGeneralFilesModal(true)}
                onOpenTrash={() => setShowTrashModal(true)}
                onSaveGeneralFile={handleSaveGeneralFile}
                onUpdateProfile={(p) => handleUpdateProfile(p)}
                onToast={showToast}
              />
            )}

            {activeTab === 'personagens' && (
              <CharactersView
                characters={characters}
                onSaveCharacter={handleSaveCharacter}
                onDeleteCharacter={handleDeleteCharacter}
                onOpenDevelopCharacter={(c) => setDevelopingCharacter(c || 'new')}
                onOpenTrash={() => setShowTrashModal(true)}
              />
            )}

            {activeTab === 'tutorial' && <TutorialView onNavigateTab={handleSelectTab} />}

            {activeTab === 'perfil' && (
              <ProfileView
                user={user}
                globalMemories={globalMemories}
                onAddGlobalMemory={handleAddGlobalMemory}
                onClearGlobalMemories={async () => {
                  await api.clearGlobalMemories();
                  setGlobalMemories([]);
                }}
                onUpdateProfile={handleUpdateProfile}
                onOpenTrash={() => setShowTrashModal(true)}
                onWorkspaceRestored={async () => {
                  try {
                    const meRes = await api.me();
                    if (meRes?.user) {
                      setUser(meRes.user);
                      await loadWorkspaceData(meRes.user);
                      return;
                    }
                  } catch {
                    // fallback to current user state
                  }
                  await loadWorkspaceData(user);
                }}
                onLogout={async () => {
                  await api.logout();
                  // Preserve Publish Vault in IndexedDB across normal logout / republish
                  setWorkspaceHydrated(false);
                  setUser(null);
                  storiesRef.current = [];
                  setStories([]);
                  setCharacters([]);
                  setGeneralFiles([]);
                  setGlobalMemories([]);
                  setOpenStoryId(null);
                  setActiveTab('inicio');
                  setStoriesSubTab(undefined);
                }}
                onAccountDeleted={async () => {
                  await clearOfflineWorkspace(user.id);
                  await clearPublishVaultCompletely();
                  setWorkspaceHydrated(false);
                  setUser(null);
                  storiesRef.current = [];
                  setStories([]);
                  setCharacters([]);
                  setGeneralFiles([]);
                  setGlobalMemories([]);
                  setOpenStoryId(null);
                  setActiveTab('inicio');
                  setStoriesSubTab(undefined);
                }}
                onToast={showToast}
              />
            )}
          </>
        )}
      </main>

      {newStoryDraft && (
        <StoryFormModal
          profile={user.profile}
          libraryCharacters={characters}
          accountFiles={generalFiles}
          presetMode={newStoryDraft.presetMode}
          initialTemplate={newStoryDraft.initialTemplate}
          onCancel={() => setNewStoryDraft(null)}
          onSaveCharacter={handleSaveCharacter}
          onOpenDevelopCharacter={() => setDevelopingCharacter('new')}
          onSaveToAccount={handleSaveGeneralFile}
          onCreate={async (created) => {
            await handleSaveStory(created);
            setNewStoryDraft(null);
            setActiveTab('historias');
            setOpenStoryId(created.id);
          }}
        />
      )}

      {developingCharacter && (
        <DevelopCharacterModal
          profile={user.profile}
          stories={stories}
          initialCharacter={developingCharacter === 'new' ? undefined : developingCharacter}
          onSaveCharacter={handleSaveCharacter}
          onAttachToStories={handleAttachCharacterToStories}
          onCreateStoryWithCharacter={async (char, relatedChars = []) => {
            setDevelopingCharacter(null);
            setNewStoryDraft({
              presetMode: 'RPG',
              initialTemplate: {
                universe: char.universe || '',
                characters: [
                  cloneCharacterForStory(char),
                  ...relatedChars.map((rc) => cloneCharacterForStory(rc)),
                ],
              },
            });
          }}
          onDeleteCharacter={handleDeleteCharacter}
          onCancel={() => setDevelopingCharacter(null)}
          onToast={showToast}
        />
      )}

      {showGeneralFilesModal && (
        <GeneralFilesModal
          files={generalFiles}
          onSaveFile={handleSaveGeneralFile}
          onDeleteFile={handleDeleteGeneralFile}
          onClose={() => setShowGeneralFilesModal(false)}
          onToast={showToast}
        />
      )}

      {showGlobalSearch && (
        <GlobalSearchModal
          userId={user.id}
          onClose={() => setShowGlobalSearch(false)}
          onSelectResult={handleSelectGlobalSearchResult}
        />
      )}

      {showTrashModal && (
        <TrashRecoveryModal
          stories={stories}
          characters={characters}
          onClose={() => setShowTrashModal(false)}
          onRestored={async () => {
            await loadWorkspaceData(user);
          }}
          onToast={showToast}
        />
      )}

      {simplifiedModalTarget && (
        <SimplifiedStoryModal
          profile={user.profile}
          existingStory={simplifiedModalTarget === 'new' ? undefined : simplifiedModalTarget}
          onUpdateProfile={(p) => handleUpdateProfile(p)}
          onCancel={() => setSimplifiedModalTarget(null)}
          onToast={showToast}
          onCompleteStory={async (builtStory) => {
            await handleSaveStory(builtStory);
            setSimplifiedModalTarget(null);
            setActiveTab('historias');
            setOpenStoryId(builtStory.id);
            showToast(`História simplificada "${builtStory.title}" pronta!`);
          }}
        />
      )}

      {toastMsg && (
        <div
          role="status"
          className="fixed top-[max(1rem,env(safe-area-inset-top))] right-4 z-[95] max-w-sm rounded-xl border border-purple-500/40 bg-[#15111F]/95 px-4 py-3 text-xs font-medium text-purple-100 shadow-2xl backdrop-blur-md"
        >
          {toastMsg}
        </div>
      )}

      <OfflineIndicator
        pendingCount={pendingCount}
        syncing={syncingOffline}
        onRetrySync={() => void handleSyncOfflineQueue(user)}
      />
    </div>
  );
}
