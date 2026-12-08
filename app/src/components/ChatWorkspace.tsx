import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  AtSign,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  AudioLines,
  BookmarkPlus,
  Brain,
  ChevronLeft,
  ChevronRight,
  Copy,
  Crown,
  Download,
  Edit3,
  FileText,
  FolderOpen,
  GitBranch,
  GitCommitHorizontal,
  Image as ImageIcon,
  MapPin,
  Mic,
  Mic2,
  MicOff,
  MoreHorizontal,
  Palette,
  Paperclip,
  Pin,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Send,
  Settings2,
  Shield,
  Sliders,
  Sparkles,
  Square,
  Tag,
  Terminal,
  Trash2,
  UserPlus,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  CHARACTER_COLOR_PALETTE,
  CHAT_PERSONALIZATION_MODES,
  CREATIVE_FREEDOM_LEVELS,
  DEFAULT_CHARACTER_TAG_TEMPLATES,
  DEFAULT_STORY_TAGS,
  NARRATIVE_INTENSITIES,
  SLASH_COMMANDS,
  WRITING_MODES,
} from '../data/presets';
import { api, ApiError } from '../services/api';
import {
  enqueueOfflineMutation,
  loadStoryNarrativeCache,
  saveStoryNarrativeCache,
} from '../utils/offlineCache';
import {
  AttachmentItem,
  Character,
  CharacterEvolutionEntry,
  ChatPersonalizationMode,
  CreativeFreedom,
  GeneralFileItem,
  GoldenRuleItem,
  MemoryItem,
  Message,
  NarrativeIntensity,
  NarrativeMemoryItem,
  LocationSuggestion,
  Perspective,
  PublicFigureProfile,
  ResponseSize,
  ScenePanelState,
  Story,
  UserProfile,
  WritingMode,
} from '../types/elly';
import { getDefaultModelForProvider } from '../utils/apiKeyDetect';
import {
  buildCompleteDossier,
  cloneCharacterForStory,
  compileDeveloperToCharacter,
  createEmptyFictionalInput,
} from '../utils/characterDeveloper';
import { readFilesAsAttachments } from '../utils/fileAttachments';
import {
  createDefaultScenePanel,
  DEFAULT_NARRATIVE_CUSTOMIZATION,
  selectOptimalHistoryTurns,
} from '../utils/narrativeEngine';
import {
  formatPriorityNumber,
  getCharacterNarrativeRole,
  normalizeMainNarratorPriorities,
  reorderMainNarrators,
  resolveSceneNarrator,
  setCharacterNarrativeRole,
} from '../utils/narratorEngine';
import {
  addVariationToMessage,
  buildStorySystemPrompt,
  editMessageContentAt,
  getActiveMessageContent,
  parseSlashCommand,
  switchMessageVariation,
} from '../utils/promptBuilder';
import { AiSettingsPanel } from './AiSettingsPanel';
import { BranchesManagerModal } from './BranchesManagerModal';
import { CharacterEditorModal } from './CharacterEditorModal';
import { CharacterNarrationSettingsModal } from './CharacterNarrationSettingsModal';
import { CharacterEvolutionDrawer } from './CharacterEvolutionDrawer';
import { GeneralFilesPicker } from './GeneralFilesManager';
import { GoldenRulesPanel } from './GoldenRulesPanel';
import { InitialSceneStarterCard } from './InitialSceneStarterCard';
import { NarrativeCustomizationSection } from './NarrativeCustomizationSection';
import { NarrativeMemoryDrawer } from './NarrativeMemoryDrawer';
import { LocationsDrawer } from './LocationsDrawer';
import { ScenePanelDrawer } from './ScenePanelDrawer';
import { TagManager } from './TagManager';
import { MessageRenderer } from './MessageRenderer';
import {
  detectLocationSuggestions,
  locationFromSuggestion,
  mergeLocationSuggestions,
} from '../utils/locationSuggestions';

interface ChatWorkspaceProps {
  story: Story;
  userId?: string;
  allStories?: Story[];
  profile: UserProfile;
  isKeyboardOpen?: boolean;
  libraryCharacters: Character[];
  accountFiles: GeneralFileItem[];
  globalMemories: Array<{ id: string; content: string; createdAt: number }>;
  targetMessageId?: string | null;
  onClearTargetMessage?: () => void;
  onOpenGlobalSearch?: () => void;
  onOpenSimplifiedConfig?: (story: Story) => void;
  onSaveStory: (story: Story) => Promise<void>;
  onSyncStoryFromServer?: (story: Story) => void;
  onOfflineQueueChanged?: () => void;
  onDeleteStory?: (id: string) => Promise<void>;
  onDuplicateChatRules?: (targetStoryId: string, duplicated: GoldenRuleItem[]) => Promise<void>;
  onBranchStory?: (branchedStory: Story) => Promise<void>;
  onSaveLibraryCharacter: (char: Character) => Promise<void>;
  onSaveGeneralFile: (file: GeneralFileItem) => Promise<void>;
  onAddGlobalMemory: (content: string) => Promise<void>;
  onClearGlobalMemories: () => Promise<void>;
  onCreateNewChat: () => void;
  onBack?: () => void;
  onToast: (msg: string) => void;
}

export const ChatWorkspace: React.FC<ChatWorkspaceProps> = ({
  story,
  userId,
  allStories = [],
  profile,
  isKeyboardOpen = false,
  libraryCharacters,
  accountFiles,
  globalMemories,
  targetMessageId,
  onClearTargetMessage,
  onOpenGlobalSearch,
  onOpenSimplifiedConfig,
  onSaveStory,
  onSyncStoryFromServer,
  onOfflineQueueChanged,
  onDeleteStory,
  onDuplicateChatRules,
  onBranchStory,
  onSaveLibraryCharacter,
  onSaveGeneralFile,
  onAddGlobalMemory,
  onClearGlobalMemories,
  onCreateNewChat,
  onBack,
  onToast,
}) => {
  const [input, setInput] = useState('');
  const [highlightedMsgId, setHighlightedMsgId] = useState<string | null>(null);
  const [showScrollBottom, setShowScrollBottom] = useState(false);
  const [pendingAttachments, setPendingAttachments] = useState<AttachmentItem[]>([]);
  const [isGenerating, setIsGenerating] = useState(false);
  const [streamingText, setStreamingText] = useState('');
  const [queuedTurns, setQueuedTurns] = useState<
    Array<{ id: string; text: string; attachments: AttachmentItem[] }>
  >([]);
  const [errorBanner, setErrorBanner] = useState('');
  const [searchQuery, setSearchQuery] = useState('');

  // Inline message editing & contextual action reveal (long-press / swipe / hover / right-click)
  const [editingMsgId, setEditingMsgId] = useState<string | null>(null);
  const [editingMsgText, setEditingMsgText] = useState('');
  const [keepPrevVersion, setKeepPrevVersion] = useState(true);
  const [confirmReprocess, setConfirmReprocess] = useState<{
    msgId: string;
    msgIndex: number;
    newText: string;
    discardCount: number;
  } | null>(null);
  const [expandedEditHistoryId, setExpandedEditHistoryId] = useState<string | null>(null);
  const [revealedMsgId, setRevealedMsgId] = useState<string | null>(null);

  // Undo last destructive change
  const [undoSnapshot, setUndoSnapshot] = useState<Message[] | null>(null);

  // TTS playback state
  const [speakingMsgId, setSpeakingMsgId] = useState<string | null>(null);

  // Voice Dictation
  const [isRecording, setIsRecording] = useState(false);
  const recognitionRef = useRef<{ stop?: () => void; abort?: () => void } | null>(null);

  // Drawers & Modals (full parity for Stories, Fale Comigo, Golden Rules & 4D Engine)
  const [activeDrawer, setActiveDrawer] = useState<
    null | 'rules' | 'settings' | 'tags' | 'characters' | 'memory' | 'scene' | 'locations' | 'evolution' | 'files' | 'ai'
  >(null);
  const [memoryViewTab, setMemoryViewTab] = useState<'4d' | 'legacy'>('4d');
  const [showBranchesModal, setShowBranchesModal] = useState(false);
  const [narrativeMemories, setNarrativeMemories] = useState<NarrativeMemoryItem[]>([]);
  const [scenePanel, setScenePanel] = useState<ScenePanelState>(
    () => story.scenePanel || createDefaultScenePanel(story),
  );
  const [evolutions, setEvolutions] = useState<CharacterEvolutionEntry[]>([]);
  const [extractingNarrative, setExtractingNarrative] = useState(false);
  const [tagDrawerScope, setTagDrawerScope] = useState<'story' | string>('story');
  const [editingCharacter, setEditingCharacter] = useState<Character | null | 'new'>(null);
  const [narrationSettingsCharacterId, setNarrationSettingsCharacterId] = useState<string | null>(null);

  // Quick Secondary Character Modal (story-only by default)
  const [editingSecondary, setEditingSecondary] = useState<null | Character | 'new'>(null);
  const [secName, setSecName] = useState('');
  const [secPersonality, setSecPersonality] = useState('');
  const [secRole, setSecRole] = useState('');
  const [secRelationToMains, setSecRelationToMains] = useState('');
  const [secColor, setSecColor] = useState(CHARACTER_COLOR_PALETTE[3]);
  const [secInstruction, setSecInstruction] = useState('');
  const [secTagsText, setSecTagsText] = useState('');

  // In-story Related Characters confirmation modal (from famous reference characters)
  const [relatedPickerSourceChar, setRelatedPickerSourceChar] = useState<Character | null>(null);
  const [storyRelatedDrafts, setStoryRelatedDrafts] = useState<
    Array<{
      id: string;
      selected: boolean;
      name: string;
      relation: string;
      isPublicFigure: boolean;
      qid?: string;
      sourceTitle?: string;
      personality: string;
      confirmed: boolean;
    }>
  >([]);
  const [storyRelatedDetailMode, setStoryRelatedDetailMode] = useState<'full_sheet' | 'relation_only'>('full_sheet');
  const [creatingStoryRelated, setCreatingStoryRelated] = useState(false);

  // Composer + Menu & Modals
  const [showPlusMenu, setShowPlusMenu] = useState(false);
  const [showCommandsModal, setShowCommandsModal] = useState(false);
  const [showPersonalizeModal, setShowPersonalizeModal] = useState(false);
  const [showSceneSuggestion, setShowSceneSuggestion] = useState(false);
  const [sceneSuggestionText, setSceneSuggestionText] = useState('');
  const [sceneSuggestionCharacterIds, setSceneSuggestionCharacterIds] = useState<string[]>([]);
  const [mentionedCharacterIds, setMentionedCharacterIds] = useState<string[]>([]);
  const [showMentionPicker, setShowMentionPicker] = useState(false);
  const [mentionSearch, setMentionSearch] = useState('');

  // Memory add/edit inputs
  const [newMemoryText, setNewMemoryText] = useState('');
  const [newMemoryCat, setNewMemoryCat] = useState<MemoryItem['category']>('acontecimento');
  const [summarizing, setSummarizing] = useState(false);

  // Personalization modal local state
  const [persMode, setPersMode] = useState<ChatPersonalizationMode>(story.chatMode);
  const [persInstruction, setPersInstruction] = useState(story.chatCustomInstruction);
  const [persChatMem, setPersChatMem] = useState('');

  const fileInputRef = useRef<HTMLInputElement>(null);
  const feedRef = useRef<HTMLDivElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const cancelledRef = useRef(false);
  const abortControllerRef = useRef<AbortController | null>(null);
  const storyRef = useRef(story);
  storyRef.current = story;
  const narrationSettingsCharacter = narrationSettingsCharacterId
    ? story.characters.find((character) => character.id === narrationSettingsCharacterId) || null
    : null;
  const narrativeRef = useRef({ narrativeMemories, scenePanel, evolutions });
  narrativeRef.current = { narrativeMemories, scenePanel, evolutions };
  const narrativeLoadPromiseRef = useRef<{ storyId: string; promise: Promise<void> } | null>(null);
  const noKeyWarnedRef = useRef(false);
  const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pointerStartRef = useRef<{
    msgId: string;
    x: number;
    y: number;
    triggered: boolean;
  } | null>(null);

  const clearLongPressTimer = () => {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  useEffect(() => {
    return () => clearLongPressTimer();
  }, []);

  const loadNarrativeState = useCallback(
    (targetId: string): Promise<void> => {
      const promise = (async () => {
        try {
          const state = await api.getNarrativeState(targetId);
          if (storyRef.current.id !== targetId) return;
          const nextMems = state.memories || [];
          const nextScene = state.scenePanel || createDefaultScenePanel(storyRef.current);
          const nextEvos = state.evolutions || [];
          narrativeRef.current = {
            narrativeMemories: nextMems,
            scenePanel: nextScene,
            evolutions: nextEvos,
          };
          setNarrativeMemories(nextMems);
          setScenePanel(nextScene);
          setEvolutions(nextEvos);
          if (userId) {
            void saveStoryNarrativeCache(userId, targetId, {
              memories: nextMems,
              scenePanel: nextScene,
              evolutions: nextEvos,
            });
          }
        } catch (err) {
          console.error('[ELLY.ia] Falha ao carregar estado narrativo 4D:', err);
          if (storyRef.current.id !== targetId) return;
          const cached = userId ? await loadStoryNarrativeCache(userId, targetId) : null;
          if (cached && storyRef.current.id === targetId) {
            narrativeRef.current = {
              narrativeMemories: cached.memories || [],
              scenePanel: cached.scenePanel || createDefaultScenePanel(storyRef.current),
              evolutions: cached.evolutions || [],
            };
            setNarrativeMemories(cached.memories || []);
            setScenePanel(cached.scenePanel || createDefaultScenePanel(storyRef.current));
            setEvolutions(cached.evolutions || []);
            return;
          }
          const fallbackScene =
            storyRef.current.scenePanel || createDefaultScenePanel(storyRef.current);
          narrativeRef.current = {
            ...narrativeRef.current,
            scenePanel: fallbackScene,
          };
          setScenePanel(fallbackScene);
        }
      })();
      narrativeLoadPromiseRef.current = { storyId: targetId, promise };
      return promise;
    },
    [userId],
  );

  useEffect(() => {
    setPersMode(story.chatMode);
    setPersInstruction(story.chatCustomInstruction);
    setRevealedMsgId(null);
  }, [story.id, story.chatMode, story.chatCustomInstruction]);

  useEffect(() => {
    setNarrativeMemories([]);
    setEvolutions([]);
    setScenePanel(story.scenePanel || createDefaultScenePanel(story));
    void loadNarrativeState(story.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [story.id]);

  useEffect(() => {
    if (!targetMessageId) return;
    const timer = setTimeout(() => {
      const targetEl = feedRef.current?.querySelector(
        `[data-message-bubble="${targetMessageId}"]`,
      ) as HTMLElement | null;
      if (targetEl) {
        targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
        setHighlightedMsgId(targetMessageId);
        onClearTargetMessage?.();
        setTimeout(() => {
          setHighlightedMsgId((curr) => (curr === targetMessageId ? null : curr));
        }, 3200);
      }
    }, 120);
    return () => clearTimeout(timer);
  }, [targetMessageId, story.id, onClearTargetMessage]);

  const activeStoryTags = useMemo(
    () => [...story.tags].filter((t) => t.active).sort((a, b) => a.order - b.order),
    [story.tags],
  );
  const storyWritingModes = story.writingModes?.length ? story.writingModes : [story.writingMode];

  const activeCharTagsCount = useMemo(
    () =>
      story.characters.reduce(
        (acc, c) => acc + (c.tags || []).filter((t) => t.active).length,
        0,
      ),
    [story.characters],
  );

  const visibleMessages = useMemo(() => {
    if (!searchQuery.trim()) return story.messages;
    const q = searchQuery.toLowerCase();
    return story.messages.filter((m) =>
      getActiveMessageContent(m).toLowerCase().includes(q),
    );
  }, [story.messages, searchQuery]);

  const settingsDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingSettingsPatchRef = useRef<Partial<Story> | null>(null);
  const [settingsDraft, setSettingsDraft] = useState({
    title: story.title,
    universe: story.universe,
    folder: story.folder || '',
    synopsis: story.synopsis || '',
    startingPoint: story.startingPoint || '',
    narrativeStyle: story.narrativeStyle || '',
    userCharacter: story.userCharacter,
    generalStoryConnections: story.generalStoryConnections || '',
    permanentInstructions: story.permanentInstructions,
    essentialRules: story.essentialRules,
    contentWarnings: story.contentWarnings || '',
  });

  useEffect(() => {
    setSettingsDraft({
      title: story.title,
      universe: story.universe,
      folder: story.folder || '',
      synopsis: story.synopsis || '',
      startingPoint: story.startingPoint || '',
      narrativeStyle: story.narrativeStyle || '',
      userCharacter: story.userCharacter,
      generalStoryConnections: story.generalStoryConnections || '',
      permanentInstructions: story.permanentInstructions,
      essentialRules: story.essentialRules,
      contentWarnings: story.contentWarnings || '',
    });
    pendingSettingsPatchRef.current = null;
  }, [story.id]);

  useEffect(() => {
    if (activeDrawer === 'settings' && !pendingSettingsPatchRef.current) {
      setSettingsDraft({
        title: story.title,
        universe: story.universe,
        folder: story.folder || '',
        synopsis: story.synopsis || '',
        startingPoint: story.startingPoint || '',
        narrativeStyle: story.narrativeStyle || '',
        userCharacter: story.userCharacter,
        generalStoryConnections: story.generalStoryConnections || '',
        permanentInstructions: story.permanentInstructions,
        essentialRules: story.essentialRules,
        contentWarnings: story.contentWarnings || '',
      });
    }
  }, [activeDrawer, story]);

  const persistStory = useCallback(
    async (next: Story) => {
      const latest = storyRef.current;
      const fresherScene =
        latest.scenePanel &&
        (!next.scenePanel || (latest.scenePanel.updatedAt || 0) > (next.scenePanel.updatedAt || 0))
          ? latest.scenePanel
          : next.scenePanel;
      const merged: Story = {
        ...next,
        ...(fresherScene ? { scenePanel: fresherScene } : {}),
        updatedAt: Date.now(),
      };
      storyRef.current = merged;
      await onSaveStory(merged);
      return merged;
    },
    [onSaveStory],
  );

  const patchStory = useCallback(
    async (updater: (latest: Story) => Story): Promise<Story> => {
      const next = updater(storyRef.current);
      return persistStory(next);
    },
    [persistStory],
  );

  const addLocationSuggestionsFromText = useCallback(
    async (target: Story, text: string, sourceMessageId?: string): Promise<Story> => {
      const additions = detectLocationSuggestions(
        text,
        target.locations || [],
        target.locationSuggestions || [],
        sourceMessageId,
      );
      if (additions.length === 0) return persistStory(target);
      return persistStory({
        ...target,
        locationSuggestions: mergeLocationSuggestions(target.locationSuggestions || [], additions),
      });
    },
    [persistStory],
  );

  const handleAcceptLocationSuggestion = useCallback(
    async (suggestion: LocationSuggestion) => {
      await patchStory((latest) => ({
        ...latest,
        locations: [...(latest.locations || []), locationFromSuggestion(suggestion)],
        locationSuggestions: (latest.locationSuggestions || []).map((item) =>
          item.id === suggestion.id ? { ...item, status: 'aceita' as const } : item,
        ),
      }));
      onToast(`Local “${suggestion.name}” cadastrado na história.`);
    },
    [onToast, patchStory],
  );

  const handleRejectLocationSuggestion = useCallback(
    async (suggestion: LocationSuggestion) => {
      await patchStory((latest) => ({
        ...latest,
        locationSuggestions: (latest.locationSuggestions || []).map((item) =>
          item.id === suggestion.id ? { ...item, status: 'rejeitada' as const } : item,
        ),
      }));
    },
    [patchStory],
  );

  const flushSettingsPatch = useCallback(async () => {
    if (settingsDebounceRef.current) {
      clearTimeout(settingsDebounceRef.current);
      settingsDebounceRef.current = null;
    }
    const patch = pendingSettingsPatchRef.current;
    if (!patch) return;
    pendingSettingsPatchRef.current = null;
    await patchStory((latest) => ({ ...latest, ...patch }));
  }, [patchStory]);

  const updateSettingsField = useCallback(
    <K extends keyof typeof settingsDraft>(field: K, value: string) => {
      setSettingsDraft((prev) => ({ ...prev, [field]: value }));
      pendingSettingsPatchRef.current = {
        ...(pendingSettingsPatchRef.current || {}),
        [field]: value,
      };
      if (settingsDebounceRef.current) {
        clearTimeout(settingsDebounceRef.current);
      }
      settingsDebounceRef.current = setTimeout(() => {
        void flushSettingsPatch();
      }, 350);
    },
    [flushSettingsPatch],
  );

  useEffect(() => {
    const onPageHide = () => {
      void flushSettingsPatch();
    };
    window.addEventListener('pagehide', onPageHide);
    return () => {
      window.removeEventListener('pagehide', onPageHide);
      void flushSettingsPatch();
    };
  }, [flushSettingsPatch]);

  const normalizedCharacters = useMemo(
    () => normalizeMainNarratorPriorities(story.characters || [], story.userCharacter),
    [story.characters, story.userCharacter],
  );

  const orderedMainNarrators = useMemo(
    () =>
      normalizedCharacters
        .filter((c) => !c.archived && c.narrativeRole === 'main')
        .sort((a, b) => (a.narratorPriority || 999) - (b.narratorPriority || 999)),
    [normalizedCharacters],
  );

  const activeNarratorPreview = useMemo(
    () =>
      resolveSceneNarrator({
        story: { ...story, characters: normalizedCharacters },
        scenePanel,
        previousNarratorName: scenePanel.activeNarratorName,
      }),
    [story, normalizedCharacters, scenePanel],
  );

  const activeGoldenRulesCount = useMemo(
    () =>
      (story.chatGoldenRules || []).filter((r) => r.active && r.classification !== 'desativada').length +
      (story.storyGoldenRules || []).filter((r) => r.active && r.classification !== 'desativada').length,
    [story.chatGoldenRules, story.storyGoldenRules],
  );

  const syncLegacyMemoryTo4D = useCallback(
    async (targetStoryId: string, content: string, category: MemoryItem['category']) => {
      const clean = content.trim();
      if (!clean) return;
      const dimension =
        category === 'segredo'
          ? 'conhecimento'
          : category === 'emocional' || category === 'relacao'
            ? 'emocional'
            : 'geral';
      try {
        await api.saveNarrativeMemory(targetStoryId, {
          dimension,
          importance: category === 'segredo' || category === 'promessa' ? 'alta' : 'media',
          status: 'confirmada',
          knowledgePolarity: category === 'segredo' ? 'segredo' : undefined,
          content: clean,
          tags: [category],
        });
        if (storyRef.current.id === targetStoryId) {
          void loadNarrativeState(targetStoryId);
        }
      } catch (err) {
        console.error('[ELLY.ia] Falha ao sincronizar memória para 4D:', err);
        onToast('Memória salva no chat, mas falhou ao indexar na Memória 4D.');
      }
    },
    [loadNarrativeState, onToast],
  );

  const runBackgroundNarrativeExtraction = useCallback(
    async (targetStoryId: string, attempt = 0): Promise<void> => {
      try {
        // A extração só pode consultar uma história que já exista no backend.
        // Isso cobre histórias recém-criadas, reidratadas do cache local ou
        // ainda aguardando a fila de persistência.
        const persisted = await persistStory(storyRef.current);
        const extractionStoryId = persisted.id;
        const ext = await api.extractNarrativeFromStory(extractionStoryId);
        if (storyRef.current.id === extractionStoryId && (typeof ext.storyVersion === 'number' || ext.updatedScene)) {
          const synced: Story = {
            ...storyRef.current,
            version:
              typeof ext.storyVersion === 'number'
                ? Math.max(storyRef.current.version || 1, ext.storyVersion)
                : storyRef.current.version,
            ...(ext.updatedScene ? { scenePanel: ext.updatedScene } : {}),
          };
          storyRef.current = synced;
          onSyncStoryFromServer?.(synced);
        }
        if (ext.skippedNoKey) {
          if (!noKeyWarnedRef.current) {
            noKeyWarnedRef.current = true;
            onToast(
              ext.error ||
                'Memória 4D automática desativada: adicione uma chave de IA ativa em Perfil.',
            );
          }
          return;
        }
        if (ext.ok === false) {
          if (attempt < 1) {
            setTimeout(() => {
              void runBackgroundNarrativeExtraction(targetStoryId, attempt + 1);
            }, 2500);
            return;
          }
          onToast(
            'A atualização automática da Memória 4D falhou (erro registrado). Use "Extrair cena" na gaveta 4D para tentar novamente.',
          );
          return;
        }
        if (storyRef.current.id !== extractionStoryId) return;
        if (
          ext.addedMemories.length > 0 ||
          ext.addedEvolutions.length > 0 ||
          ext.updatedScene
        ) {
          void loadNarrativeState(extractionStoryId);
        }
      } catch (err) {
        console.warn('[ELLY.ia] Falha temporária na extração automática 4D:', err);
        if (attempt < 1) {
          setTimeout(() => {
            void runBackgroundNarrativeExtraction(targetStoryId, attempt + 1);
          }, 2500);
        } else {
          onToast(
            'Não foi possível atualizar a Memória 4D automaticamente. Tente novamente pela gaveta de Memória 4D.',
          );
        }
      }
    },
    [loadNarrativeState, onSyncStoryFromServer, onToast, persistStory],
  );

  // A cena deve acompanhar o chat mesmo quando a mensagem chega por uma fila,
  // reidratação ou outro fluxo que não passe diretamente por handleSend.
  const latestChatMessageKey = (() => {
    const latest = story.messages[story.messages.length - 1];
    return latest ? `${story.id}:${latest.id}:${latest.updatedAt || latest.createdAt}` : `${story.id}:empty`;
  })();
  const automaticExtractionKeyRef = useRef('');
  useEffect(() => {
    if (isGenerating || story.messages.length === 0) return;
    if (automaticExtractionKeyRef.current === latestChatMessageKey) return;
    // Extração a cada 3 respostas da narradora (e logo nas primeiras, para formar a cena).
    // Reduz requisições por minuto; o botão manual e a fila persistente continuam disponíveis.
    const assistantCount = story.messages.filter((m) => m.role === 'assistant').length;
    const lastIsAssistant = story.messages[story.messages.length - 1]?.role === 'assistant';
    if (!lastIsAssistant || (assistantCount > 2 && assistantCount % 3 !== 0)) {
      automaticExtractionKeyRef.current = latestChatMessageKey;
      return;
    }
    const timer = window.setTimeout(() => {
      automaticExtractionKeyRef.current = latestChatMessageKey;
      void runBackgroundNarrativeExtraction(story.id);
    }, 350);
    return () => window.clearTimeout(timer);
  }, [isGenerating, latestChatMessageKey, runBackgroundNarrativeExtraction, story.id, story.messages.length]);

  const handleExtractNarrativeNow = async () => {
    if (storyRef.current.messages.length === 0) {
      onToast('Envie ou receba mensagens antes de extrair a cena.');
      return;
    }
    setExtractingNarrative(true);
    try {
      // Confirmar a persistência evita o 404 quando a história veio do cache
      // ou foi criada recentemente e ainda não chegou ao servidor.
      const persisted = await persistStory(storyRef.current);
      const targetId = persisted.id;
      let ext;
      try {
        ext = await api.extractNarrativeFromStory(targetId);
      } catch (err) {
        // O job é idempotente por fingerprint; repetir uma falha 503 não duplica
        // memórias nem evoluções e evita falha imediata por indisponibilidade transitória.
        if (!(err instanceof ApiError) || err.status !== 503) throw err;
        await new Promise((resolve) => window.setTimeout(resolve, 2_000));
        ext = await api.extractNarrativeFromStory(targetId);
      }
      if (storyRef.current.id === targetId && (typeof ext.storyVersion === 'number' || ext.updatedScene)) {
        const synced: Story = {
          ...storyRef.current,
          version:
            typeof ext.storyVersion === 'number'
              ? Math.max(storyRef.current.version || 1, ext.storyVersion)
              : storyRef.current.version,
          ...(ext.updatedScene ? { scenePanel: ext.updatedScene } : {}),
        };
        storyRef.current = synced;
        onSyncStoryFromServer?.(synced);
      }
      await loadNarrativeState(targetId);
      if (ext.ok === false) {
        onToast(ext.error || 'Falha na extração da cena (registrada para recuperação).');
        return;
      }
      const total = ext.addedMemories.length + ext.addedEvolutions.length + (ext.updatedScene ? 1 : 0);
      onToast(
        total > 0
          ? `Extração concluída: ${ext.addedMemories.length} memória(s), ${ext.addedEvolutions.length} evolução(ões).`
          : 'Nenhum fato novo detectado nesta cena.',
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Erro ao extrair estado narrativo.');
    } finally {
      setExtractingNarrative(false);
    }
  };

  const runAiTurn = async (
    targetStory: Story,
    historyMessages: Message[],
    options?: {
      replaceMessageId?: string;
      addVariationToId?: string;
      pendingUserSave?: Promise<unknown>;
    },
  ) => {
    setIsGenerating(true);
    setStreamingText('');
    setErrorBanner('');
    cancelledRef.current = false;
    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    let streamRafId: number | null = null;
    try {
      // Wait for initial 4D narrative hydration for this story before building the system prompt (prevents empty-memory race on story open)
      const pendingLoad = narrativeLoadPromiseRef.current;
      if (pendingLoad && pendingLoad.storyId === targetStory.id) {
        await Promise.race([
          pendingLoad.promise,
          new Promise<void>((resolve) => setTimeout(resolve, 4000)),
        ]);
      }

      const systemInstruction = buildStorySystemPrompt({
        story: targetStory,
        profile,
        globalMemories,
        narrativeMemories: narrativeRef.current.narrativeMemories,
        scenePanel: narrativeRef.current.scenePanel,
        evolutions: narrativeRef.current.evolutions,
      });

      const hasConsolidatedMemories =
        narrativeRef.current.narrativeMemories.length > 0 ||
        (targetStory.memories?.length || 0) > 0;
      // Com memória consolidada, o passado já chega resumido: o histórico bruto pode ser menor.
      const apiHistory = selectOptimalHistoryTurns(historyMessages, {
        maxChars: hasConsolidatedMemories ? 40_000 : 64_000,
        minRecentTurns: hasConsolidatedMemories ? 12 : 16,
        hasConsolidatedMemories,
      });

      // Imagens e PDFs gerais só são reenviados em base64 no início da história ou quando a
      // autora os menciona. PDFs com texto extraído já seguem no prompt de sistema; reenviá-los
      // inline duplicaria o custo. Os arquivos continuam salvos na história.
      const lastUserText = (
        [...historyMessages].reverse().find((m) => m.role === 'user')?.content || ''
      ).toLowerCase();
      const userTurnCount = historyMessages.filter((m) => m.role === 'user').length;
      const mentionsFiles =
        /\b(arquivo|anexo|pdf|imagem|foto|refer[eê]ncia|print|ilustra)/i.test(lastUserText) ||
        (targetStory.generalFiles || []).some(
          (f) => f.name && lastUserText.includes(f.name.toLowerCase().replace(/\.[a-z0-9]+$/i, '')),
        );
      const shouldAttachGeneralFiles = userTurnCount <= 2 || mentionsFiles;
      const generalVisualOrPdfFiles = shouldAttachGeneralFiles
        ? (targetStory.generalFiles || []).filter((f) => {
            if (!f.dataUrl) return false;
            const isPdf = f.mimeType === 'application/pdf' || /\.pdf$/i.test(f.name);
            if (isPdf) return !(f.textContent && f.textContent.trim());
            return f.mimeType.startsWith('image/');
          })
        : [];
      if (generalVisualOrPdfFiles.length > 0) {
        const firstUserIdx = apiHistory.findIndex((m) => m.role === 'user');
        if (firstUserIdx >= 0) {
          apiHistory[firstUserIdx] = {
            ...apiHistory[firstUserIdx],
            attachments: [
              ...generalVisualOrPdfFiles,
              ...(apiHistory[firstUserIdx].attachments || []),
            ],
          };
        } else {
          apiHistory.unshift({
            role: 'user',
            content: 'Considere estes arquivos e imagens dos arquivos gerais como referência inicial.',
            attachments: generalVisualOrPdfFiles,
          });
        }
      }

      const resolvedProvider = targetStory.provider || profile.defaultProvider || 'openrouter';
      const rawModel =
        targetStory.model || profile.defaultModel || getDefaultModelForProvider(resolvedProvider);
      const legacyModels = new Set([
        'gemini-2.5-flash',
        'gemini-2.5-flash-lite',
        'gemini-2.5-pro',
        'gemini-2.0-flash',
      ]);
      const resolvedModel =
        resolvedProvider === 'gemini' && legacyModels.has(rawModel)
          ? getDefaultModelForProvider('gemini')
          : rawModel;

      let latestStreamText = '';
      let firstDeltaFlushed = false;
      const res = await api.generateStream(
        {
          provider: resolvedProvider,
          model: resolvedModel,
          useDefaultKey: false,
          systemInstruction,
          storyId: targetStory.id,
          activeCharacterId:
            targetStory.characters.find((character) => character.narrativeRole === 'main' && !character.archived)?.id ||
            targetStory.characters.find((character) => character.controlMode !== 'user' && !character.archived)?.id,
          history: apiHistory,
          temperature: targetStory.creativity,
          maxTokens:
            targetStory.maxTokensLimit && targetStory.maxTokensLimit > 0
              ? targetStory.maxTokensLimit
              : undefined,
        },
        {
          signal: controller.signal,
          onDelta: (partial) => {
            latestStreamText = partial;
            // Flush the very first token immediately for lowest TTFT; batch subsequent chunks via rAF
            if (!firstDeltaFlushed) {
              firstDeltaFlushed = true;
              setStreamingText(partial);
              return;
            }
            if (streamRafId === null) {
              streamRafId = window.requestAnimationFrame(() => {
                streamRafId = null;
                setStreamingText(latestStreamText);
              });
            }
          },
        },
      );

      if (streamRafId !== null) {
        window.cancelAnimationFrame(streamRafId);
        streamRafId = null;
      }

      // Ensure parallel user-message save has completed before saving AI reply
      if (options?.pendingUserSave) {
        await options.pendingUserSave.catch(() => {});
      }

      if (cancelledRef.current) return;

      const finalText = (res.text || latestStreamText || '').trim();
      if (!finalText) {
        throw new Error('A IA não retornou conteúdo para esta solicitação.');
      }

      const latestStory = storyRef.current.id === targetStory.id ? storyRef.current : targetStory;
      const baseMessages =
        options?.addVariationToId || options?.replaceMessageId
          ? latestStory.messages
          : targetStory.messages;

      let nextMessages: Message[];
      if (options?.addVariationToId) {
        nextMessages = addVariationToMessage(
          baseMessages,
          options.addVariationToId,
          finalText,
        );
      } else if (options?.replaceMessageId) {
        nextMessages = editMessageContentAt(
          baseMessages,
          options.replaceMessageId,
          finalText,
        );
      } else {
        const aiMsg: Message = {
          id: `msg-a-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          role: 'assistant',
          content: finalText,
          variations: [finalText],
          activeVariationIndex: 0,
          createdAt: Date.now(),
        };
        nextMessages = [...baseMessages, aiMsg];
      }

      const savedStory = { ...latestStory, messages: nextMessages };
      const storyWithSuggestions = await addLocationSuggestionsFromText(
        savedStory,
        finalText,
        nextMessages[nextMessages.length - 1]?.id,
      );

      // A extração precisa ler a versão já persistida no servidor. Antes deste await,
      // ela podia processar a história anterior e deixar Memória 4D/evoluções atrasadas.
      await persistStory(storyWithSuggestions);
      void runBackgroundNarrativeExtraction(storyWithSuggestions.id);
    } catch (err) {
      if (!cancelledRef.current && !(err instanceof DOMException && err.name === 'AbortError')) {
        setErrorBanner(
          err instanceof Error ? err.message : 'Erro ao gerar resposta da IA.',
        );
      }
    } finally {
      if (streamRafId !== null) {
        window.cancelAnimationFrame(streamRafId);
        streamRafId = null;
      }
      if (options?.pendingUserSave) {
        await options.pendingUserSave.catch(() => {});
      }
      abortControllerRef.current = null;
      setStreamingText('');
      setIsGenerating(false);
    }
  };

  // Process queued messages automatically once current generation finishes
  useEffect(() => {
    if (isGenerating || queuedTurns.length === 0) return;
    const [nextTurn, ...rest] = queuedTurns;
    setQueuedTurns(rest);
    const processQueued = async () => {
      const currentStory = storyRef.current;
      const userMsg: Message = {
        id: nextTurn.id,
        role: 'user',
        content: nextTurn.text,
        attachments: nextTurn.attachments.length > 0 ? nextTurn.attachments : undefined,
        createdAt: Date.now(),
      };
      const updatedStory: Story = {
        ...currentStory,
        messages: [...currentStory.messages, userMsg],
      };
      const storyWithSuggestions = await addLocationSuggestionsFromText(
        updatedStory,
        nextTurn.text,
        nextTurn.id,
      );
      await runAiTurn(storyWithSuggestions, storyWithSuggestions.messages);
    };
    processQueued();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isGenerating, queuedTurns, addLocationSuggestionsFromText]);

  const handleSlashCommand = async (raw: string): Promise<boolean> => {
    const parsed = parseSlashCommand(raw);
    if (parsed.type === 'none') return false;

    switch (parsed.type) {
      case 'menucomandos':
        setShowCommandsModal(true);
        return true;
      case 'personalizar':
        setShowPersonalizeModal(true);
        return true;
      case 'guardar': {
        if (!parsed.arg) {
          onToast('Use: /guardar texto para salvar na memória deste chat.');
          return true;
        }
        const mem: MemoryItem = {
          id: `mem-${Date.now()}`,
          category: 'geral',
          content: parsed.arg,
          createdAt: Date.now(),
        };
        await patchStory((latest) => ({ ...latest, memories: [...latest.memories, mem] }));
        void syncLegacyMemoryTo4D(storyRef.current.id, parsed.arg, 'geral');
        onToast('Guardado na memória desta história (sincronizado com Memória 4D).');
        return true;
      }
      case 'lembrar': {
        if (!parsed.arg) {
          onToast('Use: /lembrar texto para salvar na memória da conta.');
          return true;
        }
        await onAddGlobalMemory(parsed.arg);
        onToast('Guardado na memória global da sua conta.');
        return true;
      }
      case 'memoriachat':
        setActiveDrawer('memory');
        return true;
      case 'apagarmemoriachat':
        await patchStory((latest) => ({ ...latest, memories: [] }));
        onToast('Memória deste chat limpa.');
        return true;
      case 'memoria':
        onToast(
          globalMemories.length > 0
            ? `Memória da conta (${globalMemories.length} itens): ${globalMemories[0].content.slice(0, 80)}`
            : 'Nenhuma memória global salva ainda.',
        );
        return true;
      case 'apagarmemoria':
        await onClearGlobalMemories();
        onToast('Memória global da conta apagada.');
        return true;
      case 'contagem': {
        const userCount = storyRef.current.messages.filter((m) => m.role === 'user').length;
        onToast(`Você enviou ${userCount} mensagem(ns) nesta sessão.`);
        return true;
      }
      case 'pesquisar':
        setSearchQuery(parsed.arg);
        return true;
      case 'reiniciar': {
        const n = parseInt(parsed.arg, 10);
        if (isNaN(n) || n < 1) {
          onToast('Use /reiniciar 3 (número da mensagem a partir da qual apagar).');
          return true;
        }
        setUndoSnapshot(storyRef.current.messages);
        await patchStory((latest) => ({ ...latest, messages: latest.messages.slice(0, n - 1) }));
        onToast(`Mensagens a partir da #${n} removidas.`);
        return true;
      }
      case 'resetchat':
        setUndoSnapshot(storyRef.current.messages);
        await patchStory((latest) => ({ ...latest, messages: [] }));
        onToast('Conversa limpa.');
        return true;
      case 'geral':
        await patchStory((latest) => ({ ...latest, chatMode: 'geral', chatAmigo: false }));
        onToast('Modo Geral reativado.');
        return true;
      case 'novochat':
        onCreateNewChat();
        return true;
      default:
        onToast(`Comando não reconhecido: ${parsed.arg}. Abra /menucomandos.`);
        return true;
    }
  };

  const detectMentionedCharacterIds = useCallback(
    (text: string) => {
      const lower = text.toLowerCase();
      return storyRef.current.characters
        .filter((character) =>
          [character.name, character.nickname]
            .filter(Boolean)
            .some((label) => lower.includes(label.toLowerCase())),
        )
        .map((character) => character.id);
    },
    [],
  );

  const handleSceneSuggestion = async () => {
    const text = sceneSuggestionText.trim();
    if (!text || isGenerating) return;
    const suggestion = {
      text,
      characterIds: sceneSuggestionCharacterIds,
      createdAt: Date.now(),
    };
    const latestStory = storyRef.current;
    const nextStory = { ...latestStory, sceneSuggestion: suggestion };
    const prompt: Message = {
      id: `tmp-suggestion-${Date.now()}`,
      role: 'user',
      content: `Desenvolva a próxima cena seguindo esta sugestão, sem substituir sua criatividade narrativa: ${text}`,
      mentionedCharacterIds: sceneSuggestionCharacterIds,
      createdAt: Date.now(),
    };
    setShowSceneSuggestion(false);
    setSceneSuggestionText('');
    setSceneSuggestionCharacterIds([]);
    await runAiTurn(nextStory, [...nextStory.messages, prompt]);
    await patchStory((latest) => ({
      ...latest,
      sceneSuggestion: latest.sceneSuggestion
        ? { ...latest.sceneSuggestion, usedAt: Date.now() }
        : undefined,
    }));
  };

  const handleSend = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const text = input.trim();
    if (!text && pendingAttachments.length === 0) return;

    if (text.startsWith('/')) {
      const handled = await handleSlashCommand(text);
      if (handled) {
        setInput('');
        return;
      }
    }

    if (isGenerating) {
      setQueuedTurns((prev) => [
        ...prev,
        {
          id: `msg-u-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          text,
          attachments: pendingAttachments,
        },
      ]);
      setInput('');
      setPendingAttachments([]);
      onToast('Mensagem adicionada à fila — será enviada assim que a resposta atual terminar.');
      return;
    }

    const userMsg: Message = {
      id: `msg-u-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      role: 'user',
      content: text,
      attachments: pendingAttachments.length > 0 ? pendingAttachments : undefined,
      mentionedCharacterIds: Array.from(
        new Set([...mentionedCharacterIds, ...detectMentionedCharacterIds(text)]),
      ),
      createdAt: Date.now(),
    };

    const latestStory = storyRef.current;
    const updatedStory: Story = {
      ...latestStory,
      messages: [...latestStory.messages, userMsg],
    };
    const storyWithSuggestions = await addLocationSuggestionsFromText(
      updatedStory,
      text,
      userMsg.id,
    );
    setInput('');
    setPendingAttachments([]);
    setMentionedCharacterIds([]);
    setRevealedMsgId(null);
    // Persist user message immediately in parallel with opening the AI stream to cut TTFT roundtrip
    const pendingUserSave = Promise.resolve(storyWithSuggestions);
    await runAiTurn(storyWithSuggestions, storyWithSuggestions.messages, { pendingUserSave });
  };

  const handleSaveScenePanel = async (
    nextScene: ScenePanelState,
    toastMessage = 'Painel de cena salvo.',
  ): Promise<ScenePanelState> => {
    const targetStoryId = storyRef.current.id;
    try {
      const res = await api.saveScenePanel(targetStoryId, nextScene);
      setScenePanel(res.scenePanel);
      narrativeRef.current = { ...narrativeRef.current, scenePanel: res.scenePanel };
      if (userId) {
        void saveStoryNarrativeCache(userId, targetStoryId, {
          memories: narrativeRef.current.narrativeMemories,
          scenePanel: res.scenePanel,
          evolutions: narrativeRef.current.evolutions,
        });
      }
      if (res.story) {
        storyRef.current = res.story;
        onSyncStoryFromServer?.(res.story);
      } else {
        await patchStory((latest) => ({ ...latest, scenePanel: res.scenePanel }));
      }
      if (toastMessage) onToast(toastMessage);
      return res.scenePanel;
    } catch (err) {
      if (userId && (!(err instanceof ApiError) || err.status >= 500 || !navigator.onLine)) {
        const optimisticScene: ScenePanelState = { ...nextScene, updatedAt: Date.now() };
        enqueueOfflineMutation(userId, {
          kind: 'save_scene_panel',
          entityId: targetStoryId,
          payload: { storyId: targetStoryId, scenePanel: optimisticScene },
        });
        onOfflineQueueChanged?.();
        setScenePanel(optimisticScene);
        narrativeRef.current = { ...narrativeRef.current, scenePanel: optimisticScene };
        void saveStoryNarrativeCache(userId, targetStoryId, {
          memories: narrativeRef.current.narrativeMemories,
          scenePanel: optimisticScene,
          evolutions: narrativeRef.current.evolutions,
        });
        onToast('Sem conexão: Painel de cena salvo offline para sincronizar depois.');
        return optimisticScene;
      }
      throw err;
    }
  };

  const handleContinueScene = async (fromIndex?: number) => {
    if (isGenerating) return;
    const latestStory = storyRef.current;
    const baseSlice =
      fromIndex !== undefined ? latestStory.messages.slice(0, fromIndex + 1) : latestStory.messages;
    const continuePrompt: Message = {
      id: `tmp-cont-${Date.now()}`,
      role: 'user',
      content:
        baseSlice.length === 0
          ? 'Inicie a cena a partir do ponto de partida definido (local, o que está acontecendo agora, relações e acontecimentos iniciais), mantendo Regras de Ouro ativas, vozes dos personagens, tags e sem controlar a personagem do usuário.'
          : 'Continue a cena naturalmente a partir deste ponto, mantendo Regras de Ouro ativas, vozes dos personagens, tags e sem controlar a personagem do usuário.',
      createdAt: Date.now(),
    };
    await runAiTurn(
      fromIndex !== undefined ? { ...latestStory, messages: baseSlice } : latestStory,
      [...baseSlice, continuePrompt],
    );
  };

  // --- Arbitrary Message Actions (First, Middle, or Last!) ---
  const handleCopyMessage = async (msg: Message) => {
    try {
      await navigator.clipboard.writeText(getActiveMessageContent(msg));
      onToast('Mensagem copiada.');
    } catch {
      onToast('Não foi possível acessar a área de transferência.');
    }
  };

  const applyEditTextOnly = (messages: Message[], msgId: string, nextText: string): Message[] => {
    const updated = editMessageContentAt(messages, msgId, nextText);
    if (!keepPrevVersion) return updated;
    const orig = messages.find((m) => m.id === msgId);
    const oldContent = orig ? getActiveMessageContent(orig) : '';
    if (!orig || oldContent === nextText) return updated;
    return updated.map((m) =>
      m.id === msgId
        ? {
            ...m,
            editHistory: [...(orig.editHistory || []), { content: oldContent, editedAt: Date.now() }],
          }
        : m,
    );
  };

  const handleSaveEditedMessage = async (msgId: string) => {
    if (!editingMsgText.trim()) return;
    const trimmed = editingMsgText.trim();
    await patchStory((latest) => ({
      ...latest,
      messages: applyEditTextOnly(latest.messages, msgId, trimmed),
    }));
    setEditingMsgId(null);
    setEditingMsgText('');
    onToast('Mensagem atualizada.');
  };

  const handleRequestReprocessFromEdit = (msgId: string, msgIndex: number) => {
    if (!editingMsgText.trim()) return;
    const discardCount = Math.max(0, storyRef.current.messages.length - 1 - msgIndex);
    setConfirmReprocess({
      msgId,
      msgIndex,
      newText: editingMsgText.trim(),
      discardCount,
    });
  };

  const handleExecuteConfirmedReprocess = async () => {
    if (!confirmReprocess) return;
    const { msgId, msgIndex, newText } = confirmReprocess;
    setConfirmReprocess(null);
    const latestStory = storyRef.current;
    setUndoSnapshot(latestStory.messages);
    const sliced = latestStory.messages.slice(0, msgIndex + 1);
    const nextMessages = applyEditTextOnly(sliced, msgId, newText);
    const updatedStory: Story = { ...latestStory, messages: nextMessages };
    await persistStory(updatedStory);
    setEditingMsgId(null);
    setEditingMsgText('');

    const targetMsg = nextMessages[msgIndex];
    if (targetMsg?.role === 'user') {
      await runAiTurn(updatedStory, nextMessages);
    } else {
      const prior = nextMessages.slice(0, msgIndex);
      await runAiTurn(updatedStory, prior.length > 0 ? prior : nextMessages, {
        addVariationToId: msgId,
      });
    }
  };

  const handleBranchConversation = async (msgId: string, msgIndex: number, editedText?: string) => {
    if (!onBranchStory) {
      onToast('Ramificação disponível em histórias salvas.');
      return;
    }
    const latestStory = storyRef.current;
    try {
      const res = await api.createStoryBranch(latestStory.id, {
        title: `${latestStory.title} (Ramificação)`,
        branchFromMessageIndex: msgIndex,
        editedMessageId: editedText?.trim() ? msgId : undefined,
        editedMessageContent: editedText?.trim() || undefined,
      });
      setEditingMsgId(null);
      setEditingMsgText('');
      await onBranchStory(res.story);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Erro ao criar ramificação da conversa.');
    }
  };

  const handleResendMessage = async (msg: Message, msgIndex: number) => {
    if (isGenerating) return;
    setRevealedMsgId(null);
    const latestStory = storyRef.current;
    if (msg.role === 'user') {
      // If this user message is already the last turn (e.g. retrying after an error), avoid duplicating it
      if (msgIndex === latestStory.messages.length - 1) {
        await runAiTurn(latestStory, latestStory.messages);
        return;
      }
      const textToResend = getActiveMessageContent(msg);
      const resentUserMsg: Message = {
        id: `msg-u-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        role: 'user',
        content: textToResend,
        attachments: msg.attachments,
        createdAt: Date.now(),
      };
      const updatedStory: Story = {
        ...latestStory,
        messages: [...latestStory.messages, resentUserMsg],
      };
      await persistStory(updatedStory);
      await runAiTurn(updatedStory, updatedStory.messages);
      return;
    }

    // If Resend is clicked on an assistant message, find the nearest preceding user prompt and re-send up to that point
    let userIdx = -1;
    for (let i = msgIndex - 1; i >= 0; i--) {
      if (latestStory.messages[i].role === 'user') {
        userIdx = i;
        break;
      }
    }
    const contextSlice =
      userIdx >= 0
        ? latestStory.messages.slice(0, userIdx + 1)
        : latestStory.messages.slice(0, msgIndex + 1);
    await runAiTurn(latestStory, contextSlice, { addVariationToId: msg.id });
  };

  const handleReloadOrNewVariation = async (msg: Message, msgIndex: number) => {
    if (isGenerating) return;
    const latestStory = storyRef.current;
    if (msg.role === 'assistant') {
      // Generate a brand-new alternative variation for THIS specific AI message (works on any index!)
      const historyBeforeThisAi = latestStory.messages.slice(0, msgIndex);
      const effectiveHistory =
        historyBeforeThisAi.length > 0
          ? historyBeforeThisAi
          : [
              {
                id: 'ctx-seed',
                role: 'user' as const,
                content: 'Reescreva esta abertura de cena com uma abordagem alternativa mantendo todas as regras e tags.',
                createdAt: Date.now(),
              },
            ];
      await runAiTurn(latestStory, effectiveHistory, { addVariationToId: msg.id });
      return;
    }

    // For a user message at ANY position, generate another AI response right below or replace the next AI message as a new variation
    const nextMsg = latestStory.messages[msgIndex + 1];
    if (nextMsg && nextMsg.role === 'assistant') {
      await runAiTurn(latestStory, latestStory.messages.slice(0, msgIndex + 1), {
        addVariationToId: nextMsg.id,
      });
    } else {
      await runAiTurn(latestStory, latestStory.messages.slice(0, msgIndex + 1));
    }
  };

  const handleDeleteMessage = async (msgId: string) => {
    const latestStory = storyRef.current;
    setUndoSnapshot(latestStory.messages);
    try {
      const res = await api.softDeleteStoryMessage(latestStory.id, msgId);
      storyRef.current = res.story;
      if (onSyncStoryFromServer) {
        onSyncStoryFromServer(res.story);
      } else {
        await onSaveStory(res.story);
      }
      onToast('Mensagem movida para a Lixeira (você pode desfazer acima).');
    } catch {
      await patchStory((latest) => ({
        ...latest,
        messages: latest.messages.filter((m) => m.id !== msgId),
      }));
      onToast('Mensagem excluída (você pode desfazer acima).');
    }
  };

  const handleTogglePin = async (msgId: string) => {
    await patchStory((latest) => ({
      ...latest,
      messages: latest.messages.map((m) => (m.id === msgId ? { ...m, pinned: !m.pinned } : m)),
    }));
  };

  const handleSpeak = (msg: Message) => {
    if (
      typeof window === 'undefined' ||
      !('speechSynthesis' in window) ||
      typeof window.SpeechSynthesisUtterance !== 'function'
    ) {
      onToast('Leitura por voz não suportada neste navegador.');
      return;
    }
    if (speakingMsgId === msg.id) {
      window.speechSynthesis.cancel();
      setSpeakingMsgId(null);
      return;
    }
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(getActiveMessageContent(msg));
    utter.lang = 'pt-BR';
    utter.onend = () => setSpeakingMsgId(null);
    utter.onerror = () => setSpeakingMsgId(null);
    setSpeakingMsgId(msg.id);
    window.speechSynthesis.speak(utter);
  };

  const handleToggleVoiceInput = () => {
    if (isRecording) {
      recognitionRef.current?.stop?.();
      recognitionRef.current?.abort?.();
      recognitionRef.current = null;
      setIsRecording(false);
      return;
    }

    const SpeechRec =
      (window as unknown as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown })
        .SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition;

    if (!SpeechRec) {
      onToast('Ditado por voz não disponível neste navegador.');
      return;
    }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const rec = new (SpeechRec as any)();
    recognitionRef.current = rec;
    rec.lang = 'pt-BR';
    rec.interimResults = false;
    rec.continuous = false;
    setIsRecording(true);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    rec.onresult = (event: any) => {
      const transcript = event.results?.[0]?.[0]?.transcript || '';
      if (transcript) {
        setInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
      }
      recognitionRef.current = null;
      setIsRecording(false);
    };
    rec.onerror = (event: { error?: string }) => {
      recognitionRef.current = null;
      setIsRecording(false);
      if (event.error !== 'aborted' && event.error !== 'no-speech') {
        onToast(
          event.error === 'not-allowed'
            ? 'Permissão do microfone negada. Autorize o microfone no navegador.'
            : 'Não foi possível iniciar o ditado por voz.',
        );
      }
    };
    rec.onend = () => {
      recognitionRef.current = null;
      setIsRecording(false);
    };
    try {
      rec.start();
    } catch {
      recognitionRef.current = null;
      setIsRecording(false);
      onToast('Não foi possível iniciar o ditado por voz.');
    }
  };

  const handleExportStory = (format: 'txt' | 'doc') => {
    const lines = [
      `ELLY.ia — ${story.title}`,
      `Universo: ${story.universe || 'Original'} | Modos: ${storyWritingModes.join(' + ')}`,
      `Intensidade: ${story.intensity}/4 | Tags ativas: ${activeStoryTags.map((t) => t.name).join(', ') || 'Nenhuma'}`,
      '='.repeat(50),
      '',
      ...story.messages.map((m, idx) => {
        const who = m.role === 'user' ? profile.callName || 'Autora' : 'ELLY.ia';
        return `#${idx + 1} [${who}]:\n${getActiveMessageContent(m)}\n`;
      }),
    ];
    const mime = format === 'doc' ? 'application/msword' : 'text/plain;charset=utf-8';
    const blob = new Blob([lines.join('\n')], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${story.title.replace(/[^\p{L}\p{N}_-]+/gu, '_')}.${format}`;
    a.click();
    URL.revokeObjectURL(url);
    onToast(`História exportada em .${format.toUpperCase()}.`);
  };

  const handleSummarizeMemory = async () => {
    if (story.messages.length === 0) {
      onToast('Envie algumas mensagens antes de gerar um resumo.');
      return;
    }
    setSummarizing(true);
    try {
      const compiled = story.messages
        .map((m) => `${m.role === 'user' ? 'Autora' : 'ELLY.ia'}: ${getActiveMessageContent(m)}`)
        .join('\n\n');
      const sumProvider = story.provider || profile.defaultProvider || 'openrouter';
      const res = await api.summarize({
        messagesText: compiled,
        provider: sumProvider,
        model: story.model || profile.defaultModel || getDefaultModelForProvider(sumProvider),
        useDefaultKey: false,
      });
      const mem: MemoryItem = {
        id: `mem-sum-${Date.now()}`,
        category: 'acontecimento',
        content: `Resumo automático: ${res.summary}`,
        createdAt: Date.now(),
      };
      await patchStory((latest) => ({ ...latest, memories: [...latest.memories, mem] }));
      void syncLegacyMemoryTo4D(storyRef.current.id, mem.content, 'acontecimento');
      onToast('Resumo salvo na memória desta história e sincronizado com a Memória 4D.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Erro ao resumir memória.');
    } finally {
      setSummarizing(false);
    }
  };

  const userFontSize =
    profile.userMsgSize === 'pequeno'
      ? 'text-xs'
      : profile.userMsgSize === 'grande'
        ? 'text-base'
        : profile.userMsgSize === 'muito-grande'
          ? 'text-lg'
          : 'text-sm';

  const aiFontSize =
    profile.aiMsgSize === 'pequeno'
      ? 'text-xs'
      : profile.aiMsgSize === 'grande'
        ? 'text-base'
        : profile.aiMsgSize === 'muito-grande'
          ? 'text-lg'
          : 'text-[15px]';

  const lineLead =
    profile.lineSpacing === 'compacto'
      ? 'leading-snug'
      : profile.lineSpacing === 'amplo'
        ? 'leading-loose'
        : profile.lineSpacing === 'muito-amplo'
          ? 'leading-[2]'
          : 'leading-relaxed';

  return (
    <div className="flex flex-col h-full min-h-0 bg-[var(--elly-bg)]">
      {/* Top Workspace Header */}
      <header className="shrink-0 pt-safe px-safe border-b border-[var(--elly-border)] bg-[var(--elly-surface)]/95 backdrop-blur-md">
        <div className="px-3 sm:px-5 py-2.5">
        <div className="mx-auto max-w-5xl flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            {onBack && (
              <button
                type="button"
                aria-label="Voltar"
                onClick={async () => {
                  await flushSettingsPatch();
                  onBack();
                }}
                className="flex h-10 w-10 items-center justify-center rounded-xl text-[var(--elly-muted)] hover:bg-white/10 shrink-0"
              >
                <ArrowLeft className="h-4 w-4" />
              </button>
            )}
            <div className="min-w-0">
              <h1 className="text-sm sm:text-base font-semibold text-[var(--elly-text)] truncate">
                {story.title}
              </h1>
              <p className="text-[11px] text-[var(--elly-muted)] truncate">
                {story.kind === 'fale_comigo' ? 'Fale Comigo · ' : ''}
                {storyWritingModes.join(' + ')}
              </p>
            </div>
          </div>

          {/* Minimalist Toolbar */}
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            {onOpenGlobalSearch && (
              <button
                type="button"
                aria-label="Busca global inteligente"
                data-testid="chat-global-search-btn"
                onClick={onOpenGlobalSearch}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] px-2.5 py-1 text-xs font-medium text-purple-200 hover:border-purple-500/60 whitespace-nowrap shrink-0"
              >
                <Search className="h-3.5 w-3.5 text-purple-300" />
                <span className="hidden sm:inline">Buscar</span>
              </button>
            )}
            {story.simplifiedConfig && onOpenSimplifiedConfig && (
              <button
                type="button"
                onClick={() => onOpenSimplifiedConfig(story)}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-purple-500/45 bg-purple-600/15 px-2.5 py-1 text-xs font-medium text-purple-200 hover:bg-purple-600/25 whitespace-nowrap shrink-0"
              >
                <Sliders className="h-3.5 w-3.5 text-purple-300" />
                Config. simplificada
              </button>
            )}
            <button
              type="button"
              onClick={() => setActiveDrawer('rules')}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] px-2.5 py-1 text-xs font-medium text-amber-200 hover:border-amber-500/60 whitespace-nowrap shrink-0"
            >
              <Shield className="h-3.5 w-3.5 text-amber-300" />
              Regras ({activeGoldenRulesCount})
            </button>
            <button
              type="button"
              onClick={() => {
                setTagDrawerScope('story');
                setActiveDrawer('tags');
              }}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] px-2.5 py-1 text-xs font-medium text-purple-300 hover:border-purple-500/60 whitespace-nowrap shrink-0"
            >
              <Tag className="h-3.5 w-3.5" />
              Tags ({activeStoryTags.length + activeCharTagsCount})
            </button>
            <button
              type="button"
              onClick={() => setActiveDrawer('scene')}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] px-2.5 py-1 text-xs font-medium text-[var(--elly-text)] hover:border-purple-500/60 whitespace-nowrap shrink-0"
            >
              <MapPin className="h-3.5 w-3.5 text-purple-400" />
              Cena
            </button>
            <button
              type="button"
              onClick={() => setActiveDrawer('locations')}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] px-2.5 py-1 text-xs font-medium text-[var(--elly-text)] hover:border-purple-500/60 whitespace-nowrap shrink-0"
            >
              <MapPin className="h-3.5 w-3.5 text-emerald-400" />
              Locais ({(story.locations || []).filter((location) => !location.archived).length})
            </button>
            <button
              type="button"
              onClick={() => setActiveDrawer('characters')}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] px-2.5 py-1 text-xs font-medium text-[var(--elly-text)] hover:border-purple-500/60 whitespace-nowrap shrink-0"
            >
              <Users className="h-3.5 w-3.5 text-purple-400" />
              Personagens ({story.characters.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveDrawer('evolution')}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] px-2.5 py-1 text-xs font-medium text-[var(--elly-text)] hover:border-purple-500/60 whitespace-nowrap shrink-0"
            >
              <GitCommitHorizontal className="h-3.5 w-3.5 text-purple-400" />
              Evolução ({evolutions.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveDrawer('memory')}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] px-2.5 py-1 text-xs font-medium text-[var(--elly-text)] hover:border-purple-500/60 whitespace-nowrap shrink-0"
            >
              <Brain className="h-3.5 w-3.5 text-purple-400" />
              Memória ({story.memories.length + narrativeMemories.length})
            </button>
            <button
              type="button"
              onClick={() => setShowBranchesModal(true)}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] px-2.5 py-1 text-xs font-medium text-[var(--elly-text)] hover:border-purple-500/60 whitespace-nowrap shrink-0"
            >
              <GitBranch className="h-3.5 w-3.5 text-purple-400" />
              Ramificações
            </button>
            <button
              type="button"
              onClick={() => setActiveDrawer('files')}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] px-2.5 py-1 text-xs font-medium text-[var(--elly-text)] hover:border-purple-500/60 whitespace-nowrap shrink-0"
            >
              <FolderOpen className="h-3.5 w-3.5 text-purple-400" />
              Arquivos ({(story.generalFiles || []).length})
            </button>
            <button
              type="button"
              onClick={() => setActiveDrawer('settings')}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] px-2.5 py-1 text-xs font-medium text-[var(--elly-text)] hover:border-purple-500/60 whitespace-nowrap shrink-0"
            >
              <Settings2 className="h-3.5 w-3.5 text-purple-400" />
              Ajustes
            </button>
            <button
              type="button"
              onClick={() => setActiveDrawer('ai')}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] px-2.5 py-1 text-xs font-medium text-[var(--elly-text)] hover:border-purple-500/60 whitespace-nowrap shrink-0"
            >
              <Sparkles className="h-3.5 w-3.5 text-purple-400" />
              IA
            </button>
          </div>
        </div>

        {/* Transient Undo / Search Strip only (no fixed tag clutter) */}
        {(searchQuery || undoSnapshot) && (
          <div className="mx-auto max-w-5xl mt-2 pt-2 border-t border-[var(--elly-border)] flex flex-wrap items-center justify-end gap-2 text-[11px]">
            {undoSnapshot && (
              <button
                type="button"
                onClick={async () => {
                  const snapshot = undoSnapshot;
                  await patchStory((latest) => ({ ...latest, messages: snapshot }));
                  setUndoSnapshot(null);
                  onToast('Alteração desfeita.');
                }}
                className="rounded-md border border-amber-500/40 bg-amber-950/30 px-2 py-0.5 text-amber-200"
              >
                Desfazer exclusão
              </button>
            )}
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="rounded-md border border-purple-500/40 px-2 py-0.5 text-purple-300"
              >
                Filtro: "{searchQuery}" ×
              </button>
            )}
          </div>
        )}
        </div>
      </header>

      {/* Messages Feed — Scroll stays stationary during AI turns */}
      <div className="relative flex-1 min-h-0 flex flex-col">
      <div
        ref={feedRef}
        onScroll={() => {
          const el = feedRef.current;
          if (!el) return;
          const distFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
          setShowScrollBottom(distFromBottom > 140);
        }}
        className="flex-1 min-h-0 overflow-y-auto px-3 sm:px-5 py-4"
        onClick={(e) => {
          const target = e.target as HTMLElement;
          if (!target.closest('[data-message-bubble]') && !target.closest('[data-message-actions]')) {
            setRevealedMsgId(null);
          }
        }}
      >
        <div className="mx-auto max-w-4xl space-y-4">
          {visibleMessages.length === 0 ? (
            story.kind === 'fale_comigo' ? (
              <div className="elly-card rounded-2xl p-8 text-center space-y-3">
                <Sparkles className="mx-auto h-7 w-7 text-purple-400" />
                <h2 className="font-editorial text-2xl font-semibold text-[var(--elly-text)]">
                  Pronta para conversar sobre enredo e cenas
                </h2>
                <p className="mx-auto max-w-md text-xs text-[var(--elly-muted)]">
                  Escreva a primeira ação, diálogo ou pedido abaixo. Para copiar, editar ou reenviar qualquer mensagem, toque e segure ou deslize sobre o balão.
                </p>
              </div>
            ) : (
              <InitialSceneStarterCard
                scenePanel={scenePanel}
                isGenerating={isGenerating}
                onSaveScene={async (nextScene) => {
                  await handleSaveScenePanel(nextScene, 'Ponto de partida salvo.');
                }}
                onStartFromScene={async (nextScene) => {
                  await handleSaveScenePanel(nextScene, '');
                  await handleContinueScene();
                }}
              />
            )
          ) : (
            visibleMessages.map((msg, idx) => {
              const isUser = msg.role === 'user';
              const activeText = getActiveMessageContent(msg);
              const isEditing = editingMsgId === msg.id;
              const isActionsVisible = revealedMsgId === msg.id && !isEditing;
              const varCount = msg.variations?.length || 1;
              const activeVarIdx = msg.activeVariationIndex ?? varCount - 1;

              return (
                <article
                  key={msg.id}
                  data-testid={`message-${msg.id}`}
                  className={`group flex flex-col ${isUser ? 'items-end' : 'items-start'} space-y-1`}
                >
                  <div className="flex items-center gap-2 text-[10px] text-[var(--elly-muted)]/80 px-1">
                    <span className="font-mono-tabular">#{idx + 1}</span>
                    <span>·</span>
                    <span>{isUser ? profile.callName || 'Você' : 'ELLY.ia'}</span>
                    {msg.pinned && (
                      <>
                        <span>·</span>
                        <span className="text-purple-300">Fixada</span>
                      </>
                    )}
                    {msg.editHistory && msg.editHistory.length > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedEditHistoryId((curr) => (curr === msg.id ? null : msg.id))
                        }
                        className="text-purple-300 hover:underline"
                      >
                        · Editada ({msg.editHistory.length})
                      </button>
                    )}
                    {varCount > 1 && (
                      <div className="inline-flex items-center gap-1 ml-1 rounded-md border border-[var(--elly-border)] bg-[var(--elly-surface)] px-1.5 py-0.5">
                        <button
                          type="button"
                          aria-label="Variação anterior"
                          disabled={activeVarIdx === 0}
                          onClick={async () => {
                            await patchStory((latest) => ({
                              ...latest,
                              messages: switchMessageVariation(
                                latest.messages,
                                msg.id,
                                activeVarIdx - 1,
                              ),
                            }));
                          }}
                          className="disabled:opacity-30"
                        >
                          <ChevronLeft className="h-3 w-3" />
                        </button>
                        <span className="font-mono-tabular text-[10px]">
                          {activeVarIdx + 1}/{varCount}
                        </span>
                        <button
                          type="button"
                          aria-label="Próxima variação"
                          disabled={activeVarIdx >= varCount - 1}
                          onClick={async () => {
                            await patchStory((latest) => ({
                              ...latest,
                              messages: switchMessageVariation(
                                latest.messages,
                                msg.id,
                                activeVarIdx + 1,
                              ),
                            }));
                          }}
                          className="disabled:opacity-30"
                        >
                          <ChevronRight className="h-3 w-3" />
                        </button>
                      </div>
                    )}
                  </div>

                  {expandedEditHistoryId === msg.id && msg.editHistory && msg.editHistory.length > 0 && (
                    <div className="w-full max-w-2xl rounded-xl border border-[var(--elly-border)] bg-[var(--elly-surface)]/80 p-3 space-y-1.5 text-[11px] text-[var(--elly-muted)]">
                      <p className="font-semibold text-purple-200">Versões anteriores desta mensagem:</p>
                      {msg.editHistory.map((rev, rIdx) => (
                        <div key={rIdx} className="border-t border-[var(--elly-border)]/50 pt-1">
                          <span className="text-[10px] text-purple-300">
                            {new Date(rev.editedAt).toLocaleString('pt-BR')}:
                          </span>{' '}
                          <span className="whitespace-pre-wrap">{rev.content}</span>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Message Bubble / Prose Block (Long-press or horizontal swipe reveals actions) */}
                  <div
                    data-message-bubble={msg.id}
                    data-testid={`message-bubble-${msg.id}`}
                    onPointerDown={(e) => {
                      if (isEditing) return;
                      if (e.pointerType === 'mouse' && e.button !== 0) return;
                      clearLongPressTimer();
                      pointerStartRef.current = {
                        msgId: msg.id,
                        x: e.clientX,
                        y: e.clientY,
                        triggered: false,
                      };
                      longPressTimerRef.current = setTimeout(() => {
                        setRevealedMsgId(msg.id);
                        if (pointerStartRef.current?.msgId === msg.id) {
                          pointerStartRef.current.triggered = true;
                        }
                      }, 420);
                    }}
                    onPointerMove={(e) => {
                      const start = pointerStartRef.current;
                      if (!start || start.msgId !== msg.id || start.triggered) return;
                      const dx = Math.abs(e.clientX - start.x);
                      const dy = Math.abs(e.clientY - start.y);
                      if (dx > 24 && dx > dy * 1.2) {
                        clearLongPressTimer();
                        start.triggered = true;
                        setRevealedMsgId((curr) => (curr === msg.id ? null : msg.id));
                      } else if (dy > 14) {
                        clearLongPressTimer();
                      }
                    }}
                    onPointerUp={() => {
                      clearLongPressTimer();
                      pointerStartRef.current = null;
                    }}
                    onPointerCancel={() => {
                      clearLongPressTimer();
                      pointerStartRef.current = null;
                    }}
                    onContextMenu={(e) => {
                      if (isEditing) return;
                      e.preventDefault();
                      clearLongPressTimer();
                      setRevealedMsgId((curr) => (curr === msg.id ? null : msg.id));
                    }}
                    className={`w-full rounded-2xl p-4 touch-pan-y transition-all ${
                      isUser
                        ? 'max-w-[88%] sm:max-w-[78%] bg-gradient-to-br from-purple-700/85 to-violet-800/85 text-white border border-purple-400/30'
                        : 'elly-card text-[var(--elly-text)]'
                    } ${highlightedMsgId === msg.id ? 'ring-2 ring-purple-400 shadow-[0_0_24px_rgba(168,85,247,0.45)]' : ''}`}
                  >
                    {isEditing ? (
                      <div className="space-y-3">
                        <textarea
                          rows={5}
                          value={editingMsgText}
                          onChange={(e) => setEditingMsgText(e.target.value)}
                          className="w-full rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] p-3 text-base sm:text-sm text-[var(--elly-text)] focus:border-purple-400 focus:outline-none"
                        />
                        <label className="flex items-center gap-2 text-xs text-[var(--elly-muted)] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={keepPrevVersion}
                            onChange={(e) => setKeepPrevVersion(e.target.checked)}
                            className="h-3.5 w-3.5 rounded accent-purple-500"
                          />
                          Manter a versão anterior no histórico
                        </label>
                        <div className="flex flex-wrap justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingMsgId(null);
                              setConfirmReprocess(null);
                            }}
                            className="min-h-[36px] rounded-xl px-3 text-xs text-[var(--elly-muted)] hover:bg-white/10"
                          >
                            Cancelar
                          </button>
                          <button
                            type="button"
                            onClick={() => handleBranchConversation(msg.id, idx, editingMsgText)}
                            className="inline-flex min-h-[36px] items-center gap-1 rounded-xl border border-sky-500/40 bg-sky-500/15 px-3 text-xs font-medium text-sky-200 hover:bg-sky-500/25"
                          >
                            <GitBranch className="h-3.5 w-3.5" />
                            Criar uma ramificação da conversa
                          </button>
                          <button
                            type="button"
                            disabled={isGenerating}
                            onClick={() => handleRequestReprocessFromEdit(msg.id, idx)}
                            className="inline-flex min-h-[36px] items-center gap-1 rounded-xl border border-amber-500/40 bg-amber-500/15 px-3 text-xs font-medium text-amber-200 hover:bg-amber-500/25 disabled:opacity-40"
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                            Reprocessar a partir dessa mensagem
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSaveEditedMessage(msg.id)}
                            className="elly-btn-primary min-h-[36px] rounded-xl px-4 text-xs font-semibold"
                          >
                            Editar somente o texto
                          </button>
                        </div>

                        {confirmReprocess && confirmReprocess.msgId === msg.id && (
                          <div className="rounded-xl border border-amber-500/50 bg-amber-950/35 p-3 space-y-2 text-xs text-amber-100">
                            <p>
                              {confirmReprocess.discardCount > 0
                                ? `Confirmar reprocessamento? Isso substituirá as ${confirmReprocess.discardCount} mensagem(ns) seguinte(s) a partir daqui (você pode usar "Criar uma ramificação da conversa" se quiser preservar tudo).`
                                : 'Confirmar geração de uma nova resposta a partir desta mensagem editada?'}
                            </p>
                            <div className="flex justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => setConfirmReprocess(null)}
                                className="rounded-lg border border-[var(--elly-border)] px-3 py-1 text-[11px]"
                              >
                                Cancelar
                              </button>
                              <button
                                type="button"
                                onClick={handleExecuteConfirmedReprocess}
                                className="rounded-lg bg-amber-600 px-3 py-1 text-[11px] font-semibold text-white"
                              >
                                Confirmar reprocessamento
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className={`${isUser ? userFontSize : aiFontSize} ${lineLead} space-y-2`}>
                        <MessageRenderer
                          isUser={isUser}
                          text={activeText}
                          characters={story.characters}
                          narratorColor={story.narratorColor}
                          thoughtColor={story.thoughtColor || '#D8CCF0'}
                          narratorName={!isUser ? activeNarratorPreview.narratorName || undefined : undefined}
                        />

                        {msg.attachments && msg.attachments.length > 0 && (
                          <div className="flex flex-wrap gap-2 pt-2">
                            {msg.attachments.map((att) =>
                              att.dataUrl && att.mimeType.startsWith('image/') ? (
                                <img
                                  key={att.id}
                                  src={att.dataUrl}
                                  alt={att.name}
                                  referrerPolicy="no-referrer"
                                  className="max-h-40 rounded-xl border border-white/15 object-cover"
                                />
                              ) : (
                                <span
                                  key={att.id}
                                  className="inline-flex items-center gap-1 rounded-lg bg-black/25 px-2.5 py-1 text-xs"
                                >
                                  <FileText className="h-3.5 w-3.5" />
                                  {att.name}
                                </span>
                              ),
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Minimalist Horizontal Icon Bar Below Every Message Bubble */}
                  {!isEditing && (
                    <div
                      data-message-actions={msg.id}
                      data-testid={`message-actions-${msg.id}`}
                      className={`flex flex-wrap items-center gap-1 px-1 pt-0.5 text-[#9E95B3] ${
                        isUser ? 'justify-end' : 'justify-start'
                      }`}
                    >
                      <button
                        type="button"
                        title="Copiar"
                        aria-label={`Copiar mensagem ${idx + 1}`}
                        onClick={() => handleCopyMessage(msg)}
                        className="flex h-7 w-7 items-center justify-center rounded-lg hover:bg-white/10 hover:text-white transition-colors"
                      >
                        <Copy className="h-3.5 w-3.5" />
                      </button>

                      <button
                        type="button"
                        title="Editar"
                        aria-label={`Editar mensagem ${idx + 1}`}
                        onClick={() => {
                          setEditingMsgId(msg.id);
                          setEditingMsgText(activeText);
                        }}
                        className="flex h-7 w-7 items-center justify-center rounded-lg hover:bg-white/10 hover:text-white transition-colors"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                      </button>

                      <button
                        type="button"
                        title={isUser ? 'Gerar outra resposta' : 'Regenerar / trocar resposta'}
                        aria-label={`Regenerar mensagem ${idx + 1}`}
                        disabled={isGenerating}
                        onClick={() => handleReloadOrNewVariation(msg, idx)}
                        className="flex h-7 w-7 items-center justify-center rounded-lg hover:bg-white/10 hover:text-purple-300 transition-colors disabled:opacity-40"
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                      </button>

                      <button
                        type="button"
                        title={
                          varCount > 1
                            ? 'Voltar para versão anterior'
                            : isUser
                              ? 'Reenviar mensagem'
                              : 'Reprocessar resposta anterior'
                        }
                        aria-label={`Voltar ou reenviar mensagem ${idx + 1}`}
                        disabled={isGenerating}
                        onClick={async () => {
                          if (varCount > 1) {
                            const prevIdx = activeVarIdx > 0 ? activeVarIdx - 1 : varCount - 1;
                            await patchStory((latest) => ({
                              ...latest,
                              messages: switchMessageVariation(latest.messages, msg.id, prevIdx),
                            }));
                          } else {
                            await handleResendMessage(msg, idx);
                          }
                        }}
                        className="flex h-7 w-7 items-center justify-center rounded-lg hover:bg-white/10 hover:text-purple-300 transition-colors disabled:opacity-40"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                      </button>

                      <button
                        type="button"
                        title="Excluir"
                        aria-label={`Excluir mensagem ${idx + 1}`}
                        onClick={() => handleDeleteMessage(msg.id)}
                        className="flex h-7 w-7 items-center justify-center rounded-lg hover:bg-rose-500/15 hover:text-rose-400 transition-colors"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>

                      <button
                        type="button"
                        title="Mais ações (Ouvir, Fixar, Continuar daqui)"
                        aria-label={`Mais ações da mensagem ${idx + 1}`}
                        onClick={() =>
                          setRevealedMsgId((curr) => (curr === msg.id ? null : msg.id))
                        }
                        className={`flex h-7 w-7 items-center justify-center rounded-lg hover:bg-white/10 hover:text-white transition-colors ${
                          isActionsVisible ? 'bg-white/10 text-purple-300' : ''
                        }`}
                      >
                        <MoreHorizontal className="h-3.5 w-3.5" />
                      </button>

                      {isActionsVisible && (
                        <div className="flex items-center gap-1 ml-1 rounded-xl border border-[var(--elly-border)] bg-[var(--elly-surface)] px-1.5 py-0.5 text-[11px]">
                          <button
                            type="button"
                            onClick={() => handleSpeak(msg)}
                            className="inline-flex items-center gap-1 rounded-md px-2 py-1 hover:bg-white/10 hover:text-white"
                          >
                            {speakingMsgId === msg.id ? (
                              <VolumeX className="h-3 w-3 text-purple-400" />
                            ) : (
                              <Volume2 className="h-3 w-3" />
                            )}
                            <span>{speakingMsgId === msg.id ? 'Parar' : 'Ouvir'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              handleTogglePin(msg.id);
                              setRevealedMsgId(null);
                            }}
                            className={`inline-flex items-center gap-1 rounded-md px-2 py-1 hover:bg-white/10 ${
                              msg.pinned ? 'text-purple-300' : 'hover:text-white'
                            }`}
                          >
                            <Pin className="h-3 w-3" />
                            <span>{msg.pinned ? 'Fixada' : 'Fixar'}</span>
                          </button>
                          <button
                            type="button"
                            disabled={isGenerating}
                            onClick={() => {
                              setRevealedMsgId(null);
                              handleContinueScene(idx);
                            }}
                            className="inline-flex items-center gap-1 rounded-md px-2 py-1 hover:bg-white/10 hover:text-purple-300 disabled:opacity-40"
                          >
                            <Sparkles className="h-3 w-3" />
                            <span>Continuar daqui</span>
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </article>
              );
            })
          )}

          {/* Discrete post-response rule helper bar below latest AI message */}
          {!isGenerating &&
            visibleMessages.length > 0 &&
            visibleMessages[visibleMessages.length - 1].role === 'assistant' &&
            activeGoldenRulesCount > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 px-1 pt-0.5 text-[11px] text-[var(--elly-muted)]">
                <button
                  type="button"
                  onClick={() => {
                    const lastAi = visibleMessages[visibleMessages.length - 1];
                    const reviewPrompt: Message = {
                      id: `tmp-rev-${Date.now()}`,
                      role: 'user',
                      content:
                        'Revise sua resposta anterior verificando as Regras de Ouro do Chat e da História ativas e garanta que nenhuma regra de presença, perspectiva, casal ou controle da personagem da usuária foi violada.',
                      createdAt: Date.now(),
                    };
                    runAiTurn(story, [...story.messages, reviewPrompt], {
                      addVariationToId: lastAi.id,
                    });
                  }}
                  className="rounded-lg border border-[var(--elly-border)]/70 px-2 py-1 hover:border-purple-500/40 hover:text-purple-200 transition-colors"
                >
                  Revisar resposta
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const lastAi = visibleMessages[visibleMessages.length - 1];
                    const applyPrompt: Message = {
                      id: `tmp-apply-${Date.now()}`,
                      role: 'user',
                      content:
                        'Reescreva esta resposta aplicando rigorosamente todas as Regras de Ouro do Chat e Regras de Ouro da História ativas.',
                      createdAt: Date.now(),
                    };
                    runAiTurn(story, [...story.messages, applyPrompt], {
                      addVariationToId: lastAi.id,
                    });
                  }}
                  className="rounded-lg border border-[var(--elly-border)]/70 px-2 py-1 hover:border-purple-500/40 hover:text-purple-200 transition-colors"
                >
                  Aplicar regras novamente
                </button>
                <button
                  type="button"
                  onClick={() => setActiveDrawer('rules')}
                  className="rounded-lg border border-[var(--elly-border)]/70 px-2 py-1 hover:border-amber-500/40 hover:text-amber-200 transition-colors"
                >
                  Editar regras
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const lastIdx = story.messages.length - 1;
                    handleReloadOrNewVariation(story.messages[lastIdx], lastIdx);
                  }}
                  className="rounded-lg border border-[var(--elly-border)]/70 px-2 py-1 hover:border-purple-500/40 hover:text-purple-200 transition-colors"
                >
                  Regenerar respeitando as regras
                </button>
              </div>
            )}

          {isGenerating && (
            <div className="elly-card rounded-2xl p-4 space-y-3 border border-purple-500/35">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 text-xs text-purple-200">
                  <RefreshCw className="h-4 w-4 animate-spin text-purple-400" />
                  <span>
                    {streamingText
                      ? 'ELLY.ia respondendo em tempo real...'
                      : 'ELLY.ia preparando a cena...'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    cancelledRef.current = true;
                    abortControllerRef.current?.abort();
                    setStreamingText('');
                    setIsGenerating(false);
                  }}
                  className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-rose-500/40 px-3 text-xs text-rose-300 hover:bg-rose-500/15"
                >
                  <Square className="h-3 w-3" /> Cancelar
                </button>
              </div>
              {streamingText && (
                <MessageRenderer
                  isUser={false}
                  text={streamingText}
                  characters={story.characters}
                  narratorColor={story.narratorColor}
                  thoughtColor={story.thoughtColor || '#D8CCF0'}
                  narratorName={activeNarratorPreview.narratorName || undefined}
                  className={`${aiFontSize} ${lineLead} border-t border-[var(--elly-border)]/60 pt-2.5`}
                />
              )}
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>
      </div>
      {showScrollBottom && (
        <button
          type="button"
          aria-label="Ir para o final da conversa"
          onClick={() =>
            feedRef.current?.scrollTo({ top: feedRef.current.scrollHeight, behavior: 'smooth' })
          }
          className="absolute bottom-3 right-4 z-20 flex h-9 w-9 items-center justify-center rounded-full border border-purple-500/50 bg-[#15111F]/90 text-purple-200 shadow-lg backdrop-blur-md hover:bg-purple-600/30 transition-colors"
        >
          <ArrowDown className="h-4 w-4" />
        </button>
      )}
      </div>

      {errorBanner && (
        <div
          role="alert"
          className="shrink-0 mx-3 sm:mx-5 mb-2 rounded-2xl border border-rose-500/40 bg-rose-950/50 p-3.5 text-xs text-rose-100 flex flex-col gap-2.5"
        >
          <div className="flex items-start justify-between gap-3">
            <span className="leading-relaxed">{errorBanner}</span>
            <button
              type="button"
              aria-label="Fechar aviso"
              onClick={() => setErrorBanner('')}
              className="text-rose-300 hover:text-white shrink-0"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setActiveDrawer('ai')}
              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl border border-purple-400/50 bg-purple-600/30 px-3 text-[11px] font-semibold text-white hover:bg-purple-600/50"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Configurar chave API
            </button>
            {story.messages.length > 0 &&
              story.messages[story.messages.length - 1].role === 'user' && (
                <button
                  type="button"
                  disabled={isGenerating}
                  onClick={() => runAiTurn(story, story.messages)}
                  className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl border border-rose-400/40 bg-rose-500/20 px-3 text-[11px] font-medium text-rose-100 hover:bg-rose-500/30 disabled:opacity-40"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Tentar novamente
                </button>
              )}
          </div>
        </div>
      )}

      {/* Composer Footer — Unified Glowing Purple Box */}
      <footer
        className={`shrink-0 px-safe bg-[var(--elly-bg)]/95 backdrop-blur-md px-3 sm:px-5 pt-2 ${
          isKeyboardOpen ? 'pb-[max(0.5rem,env(safe-area-inset-bottom))]' : 'pb-[max(0.75rem,env(safe-area-inset-bottom))]'
        }`}
      >
        <div className="mx-auto max-w-4xl relative">
          {/* + Popover Menu */}
          {showPlusMenu && (
            <div className="absolute bottom-full left-0 mb-2 w-72 rounded-2xl border border-[var(--elly-border)] bg-[var(--elly-surface)] p-2 shadow-2xl z-30 space-y-1">
              <button
                type="button"
                onClick={() => {
                  setShowPlusMenu(false);
                  setShowCommandsModal(true);
                }}
                className="w-full min-h-[40px] flex items-center gap-3 rounded-xl px-3 py-2 text-xs text-[var(--elly-text)] hover:bg-white/10 text-left"
              >
                <Terminal className="h-4 w-4 text-purple-400" />
                Comandos
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowPlusMenu(false);
                  setShowPersonalizeModal(true);
                }}
                className="w-full min-h-[40px] flex items-center gap-3 rounded-xl px-3 py-2 text-xs text-[var(--elly-text)] hover:bg-white/10 text-left"
              >
                <Palette className="h-4 w-4 text-purple-400" />
                Personalização
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowPlusMenu(false);
                  fileInputRef.current?.click();
                }}
                className="w-full min-h-[40px] flex items-center gap-3 rounded-xl px-3 py-2 text-xs text-[var(--elly-text)] hover:bg-white/10 text-left"
              >
                <Paperclip className="h-4 w-4 text-purple-400" />
                Enviar foto / arquivo
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowPlusMenu(false);
                  setInput((prev) =>
                    prev
                      ? prev
                      : 'Descreva visualmente a cena atual em formato de direção de arte para geração de imagem.',
                  );
                }}
                className="w-full min-h-[40px] flex items-center gap-3 rounded-xl px-3 py-2 text-xs text-[var(--elly-text)] hover:bg-white/10 text-left"
              >
                <ImageIcon className="h-4 w-4 text-purple-400" />
                Criar descrição visual / cena
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowPlusMenu(false);
                  handleExportStory('txt');
                }}
                className="w-full min-h-[40px] flex items-center gap-3 rounded-xl px-3 py-2 text-xs text-[var(--elly-text)] hover:bg-white/10 text-left"
              >
                <Download className="h-4 w-4 text-purple-400" />
                Exportar conversa (.TXT)
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowPlusMenu(false);
                  handleExportStory('doc');
                }}
                className="w-full min-h-[40px] flex items-center gap-3 rounded-xl px-3 py-2 text-xs text-[var(--elly-text)] hover:bg-white/10 text-left"
              >
                <FileText className="h-4 w-4 text-purple-400" />
                Exportar conversa (.DOC)
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowPlusMenu(false);
                  handleToggleVoiceInput();
                }}
                className="w-full min-h-[40px] flex items-center gap-3 rounded-xl px-3 py-2 text-xs text-[var(--elly-text)] hover:bg-white/10 text-left"
              >
                <Mic className="h-4 w-4 text-purple-400" />
                Enviar áudio (ditado)
              </button>
              <button
                type="button"
                onClick={async () => {
                  setShowPlusMenu(false);
                  const nextVal = !storyRef.current.chatAmigo;
                  await patchStory((latest) => ({ ...latest, chatAmigo: nextVal }));
                  onToast(nextVal ? 'Modo Chat amigo ativado.' : 'Modo Chat amigo desativado.');
                }}
                className="w-full min-h-[40px] flex items-center justify-between rounded-xl px-3 py-2 text-xs text-[var(--elly-text)] hover:bg-white/10 text-left"
              >
                <span className="flex items-center gap-3">
                  <Users className="h-4 w-4 text-purple-400" />
                  Chat amigo
                </span>
                <span className="text-[10px] text-purple-300">
                  {story.chatAmigo ? 'Ativo' : 'Off'}
                </span>
              </button>
            </div>
          )}

          {pendingAttachments.length > 0 && (
            <div className="flex flex-wrap gap-2 mb-2">
              {pendingAttachments.map((att) => (
                <span
                  key={att.id}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--elly-border)] bg-[var(--elly-surface)] px-2.5 py-1 text-xs text-[var(--elly-text)]"
                >
                  {att.name}
                  <button
                    type="button"
                    onClick={() =>
                      setPendingAttachments((prev) => prev.filter((a) => a.id !== att.id))
                    }
                  >
                    <X className="h-3.5 w-3.5 text-rose-400" />
                  </button>
                </span>
              ))}
            </div>
          )}

          {queuedTurns.length > 0 && (
            <div className="flex items-center justify-between gap-2 mb-2 rounded-xl border border-purple-500/35 bg-purple-950/25 px-3 py-1.5 text-[11px] text-purple-200">
              <span>{queuedTurns.length} mensagem(ns) na fila — será enviada automaticamente a seguir.</span>
              <button
                type="button"
                onClick={() => setQueuedTurns([])}
                className="text-rose-300 hover:underline"
              >
                Limpar fila
              </button>
            </div>
          )}

          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept=".pdf,.doc,.docx,.txt,.md,image/*"
            onChange={async (e) => {
              const files = await readFilesAsAttachments(e.target.files);
              if (files.length > 0) setPendingAttachments((prev) => [...prev, ...files]);
              e.target.value = '';
            }}
            className="hidden"
          />

          <form
            onSubmit={handleSend}
            data-testid="chat-composer-box"
            className="rounded-3xl border border-purple-500/65 bg-[var(--elly-surface)] px-4 pt-3 pb-2.5 shadow-[0_0_22px_rgba(168,85,247,0.24)] focus-within:border-purple-400 focus-within:shadow-[0_0_28px_rgba(168,85,247,0.42)] transition-all"
          >
            {/* Top expandable textarea */}
            <textarea
              rows={2}
              data-chat-composer="true"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  handleSend();
                }
              }}
              placeholder={
                isGenerating
                  ? 'Escreva sua próxima cena (entrará na fila sem bloquear)...'
                  : 'Sua cena ou /comandos...'
              }
              className="w-full min-h-[44px] max-h-40 resize-y bg-transparent text-base sm:text-sm leading-6 text-[var(--elly-text)] placeholder:text-[var(--elly-muted)]/80 focus:outline-none"
            />

            {showSceneSuggestion && (
              <div className="mt-2 space-y-2 rounded-xl border border-amber-500/35 bg-amber-950/20 p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-amber-200">Sugestão de cena</span>
                  <button type="button" onClick={() => setShowSceneSuggestion(false)} className="text-xs text-[var(--elly-muted)]">Fechar</button>
                </div>
                <textarea
                  rows={3}
                  value={sceneSuggestionText}
                  onChange={(e) => setSceneSuggestionText(e.target.value)}
                  placeholder="Descreva o que deseja que aconteça na próxima cena..."
                  className="w-full rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] p-2.5 text-xs text-[var(--elly-text)] focus:outline-none"
                />
                <div className="flex flex-wrap gap-1.5">
                  {story.characters.filter((character) => !character.archived).map((character) => {
                    const selected = sceneSuggestionCharacterIds.includes(character.id);
                    return (
                      <button
                        key={character.id}
                        type="button"
                        onClick={() => setSceneSuggestionCharacterIds((ids) => selected ? ids.filter((id) => id !== character.id) : [...ids, character.id])}
                        className={`rounded-full border px-2 py-1 text-[10px] ${selected ? 'border-amber-400 bg-amber-600/25 text-amber-100' : 'border-[var(--elly-border)] text-[var(--elly-muted)]'}`}
                      >
                        {character.name}
                      </button>
                    );
                  })}
                </div>
                <button type="button" disabled={!sceneSuggestionText.trim() || isGenerating} onClick={() => void handleSceneSuggestion()} className="rounded-xl bg-amber-600 px-3 py-2 text-xs font-semibold text-white disabled:opacity-40">
                  Enviar sugestão à IA
                </button>
              </div>
            )}

            {/* Bottom internal action row */}
            <div className="mt-1.5 flex items-center justify-between gap-2 pt-1.5 border-t border-white/5">
              <div className="flex items-center gap-1.5 min-w-0 overflow-x-auto no-scrollbar">
                <button
                  type="button"
                  title="Ações e comandos (+)"
                  aria-label="Menu de ações e comandos"
                  onClick={() => setShowPlusMenu((v) => !v)}
                  className="order-1 flex h-9 w-9 items-center justify-center rounded-full text-[var(--elly-muted)] hover:bg-white/10 hover:text-white transition-colors shrink-0"
                >
                  <Plus className="h-5 w-5" />
                </button>

                <button
                  type="button"
                  title={isRecording ? 'Parar ditado' : 'Ditar mensagem'}
                  aria-label={isRecording ? 'Parar ditado' : 'Ditar áudio'}
                  onClick={handleToggleVoiceInput}
                  className={`order-3 flex h-9 w-9 items-center justify-center rounded-full transition-colors shrink-0 ${
                    isRecording
                      ? 'bg-rose-500/20 text-rose-300'
                      : 'text-[var(--elly-muted)] hover:bg-white/10 hover:text-white'
                  }`}
                >
                  {isRecording ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                </button>

                <div className="relative order-2 shrink-0">
                  <button
                    type="button"
                    title="Referenciar personagens para a IA"
                    aria-label="Referenciar personagens"
                    onClick={() => setShowMentionPicker((value) => !value)}
                    className={`relative flex h-9 w-9 items-center justify-center rounded-full transition-colors ${
                      mentionedCharacterIds.length > 0
                        ? 'bg-purple-600/30 text-purple-200'
                        : 'text-[var(--elly-muted)] hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    <AtSign className="h-4 w-4" />
                    {mentionedCharacterIds.length > 0 && (
                      <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-purple-500 px-1 text-[9px] font-bold text-white">
                        {mentionedCharacterIds.length}
                      </span>
                    )}
                  </button>

                  {showMentionPicker && (
                    <div className="fixed bottom-[calc(env(safe-area-inset-bottom)+5rem)] left-3 z-[100] w-[min(82vw,280px)] rounded-2xl border border-purple-500/40 bg-[var(--elly-surface)] p-3 shadow-[0_10px_30px_rgba(0,0,0,0.45)] sm:left-auto sm:right-6">
                      <div className="mb-2 flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-[var(--elly-text)]">Referenciar personagens</span>
                        <button type="button" onClick={() => setShowMentionPicker(false)} className="text-[11px] text-[var(--elly-muted)] hover:text-white">Fechar</button>
                      </div>
                      <input
                        type="search"
                        value={mentionSearch}
                        onChange={(e) => setMentionSearch(e.target.value)}
                        placeholder="Pesquisar personagem..."
                        className="mb-2 w-full rounded-lg border border-[var(--elly-border)] bg-[var(--elly-bg)] px-2.5 py-2 text-xs text-[var(--elly-text)] outline-none focus:border-purple-400"
                      />
                      <div className="max-h-44 space-y-1 overflow-y-auto pr-1">
                        {story.characters
                          .filter((character) => !character.archived)
                          .filter((character) => {
                            const query = mentionSearch.trim().toLowerCase();
                            return !query || `${character.name} ${character.nickname}`.toLowerCase().includes(query);
                          })
                          .map((character) => {
                            const selected = mentionedCharacterIds.includes(character.id);
                            return (
                              <button
                                key={character.id}
                                type="button"
                                onClick={() => setMentionedCharacterIds((ids) => selected ? ids.filter((id) => id !== character.id) : [...ids, character.id])}
                                className={`flex w-full items-center justify-between rounded-lg border px-2.5 py-2 text-left text-xs ${selected ? 'border-purple-400/60 bg-purple-600/20 text-purple-100' : 'border-transparent text-[var(--elly-text)] hover:border-[var(--elly-border)] hover:bg-white/5'}`}
                              >
                                <span className="flex min-w-0 items-center gap-2 truncate">
                                  <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: character.color }} />
                                  <span className="truncate">{character.name}</span>
                                  {character.nickname && <span className="truncate text-[10px] text-[var(--elly-muted)]">({character.nickname})</span>}
                                </span>
                                <span className="text-[10px] text-purple-300">{selected ? 'Selecionado' : 'Selecionar'}</span>
                              </button>
                            );
                          })}
                      </div>
                      {mentionedCharacterIds.length > 0 && (
                        <div className="mt-2 border-t border-[var(--elly-border)] pt-2">
                          <div className="mb-2 flex flex-wrap gap-1">
                            {mentionedCharacterIds.map((id) => {
                              const character = story.characters.find((item) => item.id === id);
                              return character ? (
                                <button key={id} type="button" onClick={() => setMentionedCharacterIds((ids) => ids.filter((item) => item !== id))} className="rounded-full border border-purple-500/40 bg-purple-600/15 px-2 py-1 text-[10px] text-purple-100">
                                  {character.name} ×
                                </button>
                              ) : null;
                            })}
                          </div>
                          <button type="button" onClick={() => { setShowMentionPicker(false); setMentionSearch(''); }} className="w-full rounded-lg bg-purple-600 px-2.5 py-2 text-xs font-semibold text-white hover:bg-purple-500">
                            Concluir referências
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  title="Ouvir última resposta / modo voz"
                  aria-label="Ouvir última resposta da IA"
                  onClick={() => {
                    const lastAi = [...story.messages].reverse().find((m) => m.role === 'assistant');
                    if (lastAi) {
                      handleSpeak(lastAi);
                    } else {
                      onToast('Ainda não há uma resposta da IA para ouvir.');
                    }
                  }}
                  className={`order-4 flex h-9 w-9 items-center justify-center rounded-full transition-colors shrink-0 ${
                    speakingMsgId
                      ? 'bg-purple-600/30 text-purple-300'
                      : 'text-[var(--elly-muted)] hover:bg-white/10 hover:text-purple-300'
                  }`}
                >
                  <AudioLines className="h-4 w-4" />
                </button>

                <button
                  type="button"
                  disabled={isGenerating}
                  onClick={() => handleContinueScene()}
                  className="order-5 inline-flex h-8 items-center gap-1.5 rounded-full border border-purple-500/45 bg-purple-600/20 px-3 text-xs font-medium text-purple-200 hover:bg-purple-600/35 whitespace-nowrap shrink-0 disabled:opacity-40 transition-colors"
                >
                  <Sparkles className="h-3 w-3 text-purple-300" />
                  Continuar cena
                </button>
                <button
                  type="button"
                  disabled={isGenerating}
                  onClick={() => setShowSceneSuggestion((value) => !value)}
                  className="order-6 inline-flex h-8 items-center gap-1.5 rounded-full border border-amber-500/45 bg-amber-600/15 px-3 text-xs font-medium text-amber-200 hover:bg-amber-600/30 whitespace-nowrap shrink-0 disabled:opacity-40 transition-colors"
                >
                  Sugestão de cena
                </button>
              </div>

              <button
                type="submit"
                aria-label={isGenerating ? 'Enfileirar mensagem' : 'Enviar mensagem'}
                disabled={!input.trim() && pendingAttachments.length === 0}
                className="flex h-10 w-10 items-center justify-center rounded-full bg-purple-600 text-white shadow-[0_0_16px_rgba(168,85,247,0.55)] hover:bg-purple-500 shrink-0 disabled:opacity-40 transition-all"
              >
                <Send className="h-4 w-4" />
              </button>
            </div>
          </form>
        </div>
      </footer>

      {/* DRAWER: TAGS (General Story Tags + Per-Character Editable Tags) */}
      {activeDrawer === 'tags' && (
        <div className="fixed inset-x-0 top-[var(--elly-vv-top,0px)] h-[var(--elly-dvh,100dvh)] z-50 flex justify-end bg-black/75 backdrop-blur-sm">
          <div className="elly-card w-full max-w-2xl h-full overflow-y-auto p-6 pt-[max(1.5rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))] space-y-5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="font-editorial text-2xl font-semibold text-[var(--elly-text)]">
                  Tags editáveis (História & Personagens)
                </h2>
                <p className="text-xs text-[var(--elly-muted)]">
                  Edite dentro de cada tag exatamente como a história geral ou cada personagem deve agir.
                </p>
              </div>
              <button
                type="button"
                aria-label="Fechar tags"
                onClick={() => setActiveDrawer(null)}
                className="flex h-10 w-10 items-center justify-center rounded-xl text-[var(--elly-muted)] hover:bg-white/10"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Scope Selector: Story General vs Individual Characters */}
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setTagDrawerScope('story')}
                className={`min-h-[38px] rounded-xl border px-3 py-1.5 text-xs font-medium ${
                  tagDrawerScope === 'story'
                    ? 'border-purple-500 bg-purple-600/20 text-purple-200'
                    : 'border-[var(--elly-border)] text-[var(--elly-muted)]'
                }`}
              >
                História no geral ({story.tags.filter((t) => t.active).length})
              </button>
              {story.characters.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setTagDrawerScope(c.id)}
                  className={`min-h-[38px] rounded-xl border px-3 py-1.5 text-xs font-medium flex items-center gap-1.5 ${
                    tagDrawerScope === c.id
                      ? 'border-purple-500 bg-purple-600/20 text-white'
                      : 'border-[var(--elly-border)] text-[var(--elly-muted)]'
                  }`}
                >
                  <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: c.color }} />
                  {c.name} ({(c.tags || []).filter((t) => t.active).length})
                </button>
              ))}
            </div>

            {tagDrawerScope === 'story' ? (
              <TagManager
                title="Tags gerais da história"
                subtitle="Valem para o clima, regras e condução geral de toda a sessão."
                tags={story.tags}
                presets={DEFAULT_STORY_TAGS}
                allowAdult20={true}
                onChange={(nextTags) => patchStory((latest) => ({ ...latest, tags: nextTags }))}
              />
            ) : (
              (() => {
                const targetChar = story.characters.find((c) => c.id === tagDrawerScope);
                if (!targetChar) return null;
                return (
                  <TagManager
                    title={`Tags individuais de ${targetChar.name}`}
                    subtitle={`Defina exatamente como ${targetChar.name} age em cada situação (ex: Crise de ansiedade).`}
                    tags={targetChar.tags || []}
                    presets={DEFAULT_CHARACTER_TAG_TEMPLATES}
                    contextSubjectName={targetChar.name}
                    onChange={(nextTags) => {
                      void patchStory((latest) => ({
                        ...latest,
                        characters: latest.characters.map((c) =>
                          c.id === targetChar.id ? { ...c, tags: nextTags, updatedAt: Date.now() } : c,
                        ),
                      }));
                    }}
                  />
                );
              })()
            )}
          </div>
        </div>
      )}

      {/* DRAWER: REGRAS DE OURO (CHAT & HISTÓRIA) */}
      {activeDrawer === 'rules' && (
        <div className="fixed inset-x-0 top-[var(--elly-vv-top,0px)] h-[var(--elly-dvh,100dvh)] z-50 flex justify-end bg-black/75 backdrop-blur-sm">
          <div className="elly-card w-full max-w-2xl h-full overflow-y-auto p-6 pt-[max(1.5rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))] space-y-5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="font-editorial text-2xl font-semibold text-[var(--elly-text)]">
                  Regras de Ouro (Chat & História)
                </h2>
                <p className="text-xs text-[var(--elly-muted)]">
                  Persistentes e isoladas por história/chat. Nunca aparecem poluindo a tela principal.
                </p>
              </div>
              <button
                type="button"
                aria-label="Fechar regras de ouro"
                onClick={() => setActiveDrawer(null)}
                className="flex h-10 w-10 items-center justify-center rounded-xl text-[var(--elly-muted)] hover:bg-white/10"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <GoldenRulesPanel
              currentStoryId={story.id}
              characters={story.characters}
              chatRules={story.chatGoldenRules || []}
              storyRules={story.storyGoldenRules || []}
              allStories={allStories}
              onChangeChatRules={async (next) => {
                try {
                  await patchStory((latest) => {
                    const nextIds = new Set(next.map((rule) => rule.id));
                    const removedIds = (latest.chatGoldenRules || [])
                      .filter((rule) => !nextIds.has(rule.id))
                      .map((rule) => rule.id);
                    return {
                      ...latest,
                      chatGoldenRules: next,
                      deletedChatGoldenRuleIds: Array.from(
                        new Set([...(latest.deletedChatGoldenRuleIds || []), ...removedIds]),
                      ),
                    };
                  });
                } catch (error) {
                  onToast(`Não foi possível salvar as Regras de Ouro do Chat: ${error instanceof Error ? error.message : 'erro desconhecido'}`);
                }
              }}
              onChangeStoryRules={async (next) => {
                try {
                  await patchStory((latest) => {
                    const nextIds = new Set(next.map((rule) => rule.id));
                    const removedIds = (latest.storyGoldenRules || [])
                      .filter((rule) => !nextIds.has(rule.id))
                      .map((rule) => rule.id);
                    return {
                      ...latest,
                      storyGoldenRules: next,
                      deletedStoryGoldenRuleIds: Array.from(
                        new Set([...(latest.deletedStoryGoldenRuleIds || []), ...removedIds]),
                      ),
                    };
                  });
                } catch (error) {
                  onToast(`Não foi possível salvar as Regras de Ouro da História: ${error instanceof Error ? error.message : 'erro desconhecido'}`);
                }
              }}
              onDuplicateChatRulesToStory={onDuplicateChatRules}
              onToast={onToast}
            />
          </div>
        </div>
      )}

      {/* DRAWER: STORY CHARACTERS MANAGER (incl. Secondary Story-Only Characters & Main Narrator Priority) */}
      {activeDrawer === 'characters' && (
        <div className="fixed inset-x-0 top-[var(--elly-vv-top,0px)] h-[var(--elly-dvh,100dvh)] z-50 flex justify-end bg-black/75 backdrop-blur-sm">
          <div className="elly-card w-full max-w-2xl h-full overflow-y-auto p-6 pt-[max(1.5rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))] space-y-5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="font-editorial text-2xl font-semibold text-[var(--elly-text)]">
                  Personagens da história
                </h2>
                <p className="text-xs text-[var(--elly-muted)]">
                  Classifique papéis (Minha personagem, Principal 01/02/03... ou Secundário) e defina a hierarquia de narração em 1ª pessoa.
                </p>
              </div>
              <button
                type="button"
                aria-label="Fechar personagens"
                onClick={() => setActiveDrawer(null)}
                className="flex h-10 w-10 items-center justify-center rounded-xl text-[var(--elly-muted)] hover:bg-white/10"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setEditingCharacter('new')}
                className="elly-btn-primary min-h-[40px] rounded-xl px-4 text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <Plus className="h-4 w-4" />
                Criar personagem nesta história
              </button>
              <button
                type="button"
                onClick={() => {
                  setEditingSecondary('new');
                  setSecName('');
                  setSecPersonality('');
                  setSecRole('');
                  setSecRelationToMains('');
                  setSecColor(CHARACTER_COLOR_PALETTE[(story.characters.length + 2) % CHARACTER_COLOR_PALETTE.length]);
                  setSecInstruction('');
                  setSecTagsText('');
                }}
                className="min-h-[40px] rounded-xl border border-purple-500/45 bg-purple-600/20 px-4 text-xs font-semibold text-purple-100 hover:bg-purple-600/30 inline-flex items-center gap-1.5"
              >
                <UserPlus className="h-4 w-4" />
                Criar personagem secundário
              </button>
            </div>

            {/* HIERARQUIA DE NARRADORES PRINCIPAIS (01, 02, 03...) */}
            <div className="rounded-xl border border-purple-500/35 bg-purple-950/20 p-4 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-xs font-semibold text-white flex items-center gap-1.5">
                    <Crown className="h-3.5 w-3.5 text-amber-300" />
                    <span>Hierarquia de Narradores Principais (1ª Pessoa)</span>
                  </h3>
                  <p className="text-[11px] text-[var(--elly-muted)] mt-0.5">
                    O Principal 01 narra sempre que estiver fisicamente presente na cena. Se ausente, o 02 assume, depois o 03... Alterar a ordem preserva todas as mensagens, memórias e vínculos.
                  </p>
                </div>
                {activeNarratorPreview.narratorName && (
                  <span className="inline-flex items-center gap-1 rounded-lg border border-purple-400/40 bg-purple-600/20 px-2 py-1 text-[10px] font-medium text-purple-100 shrink-0">
                    <Mic2 className="h-3 w-3" />
                    Agora: {activeNarratorPreview.narratorName}
                  </span>
                )}
              </div>

              {orderedMainNarrators.length === 0 ? (
                <p className="text-[11px] text-[var(--elly-muted)]">
                  Nenhum personagem marcado como Principal ainda. Marque abaixo quem são os personagens principais desta história.
                </p>
              ) : (
                <div className="space-y-1.5" data-testid="main-narrator-hierarchy">
                  {orderedMainNarrators.map((mc, index) => {
                    const prioStr = formatPriorityNumber(mc.narratorPriority || index + 1);
                    return (
                      <div
                        key={mc.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-purple-500/25 bg-[var(--elly-bg)] px-3 py-2"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="font-mono-tabular inline-flex items-center justify-center rounded-lg border border-amber-400/40 bg-amber-500/15 px-2 py-0.5 text-xs font-bold text-amber-200">
                            {prioStr}
                          </span>
                          <span
                            className="h-2.5 w-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: mc.color }}
                          />
                          <button
                            type="button"
                            title={`Abrir configurações narrativas de ${mc.name}`}
                            onClick={() => setNarrationSettingsCharacterId(mc.id)}
                            className="truncate text-left text-xs font-semibold text-[var(--elly-text)] hover:text-purple-200"
                          >
                            {mc.name}
                          </button>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          {index > 0 && (
                            <button
                              type="button"
                              aria-label={`Tornar ${mc.name} principal 01`}
                              onClick={() =>
                                void patchStory((latest) => ({
                                  ...latest,
                                  characters: reorderMainNarrators(latest.characters, {
                                    promoteToFirstId: mc.id,
                                    userCharacterName: latest.userCharacter,
                                  }),
                                }))
                              }
                              className="min-h-[30px] rounded-lg border border-amber-500/40 bg-amber-500/15 px-2 text-[11px] font-medium text-amber-200 hover:bg-amber-500/25"
                            >
                              Tornar 01
                            </button>
                          )}
                          <button
                            type="button"
                            aria-label={`Subir prioridade de ${mc.name}`}
                            disabled={index === 0}
                            onClick={() =>
                              void patchStory((latest) => ({
                                ...latest,
                                characters: reorderMainNarrators(latest.characters, {
                                  moveId: mc.id,
                                  direction: 'up',
                                  userCharacterName: latest.userCharacter,
                                }),
                              }))
                            }
                            className="flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--elly-border)] text-[var(--elly-text)] hover:bg-white/10 disabled:opacity-30"
                          >
                            <ArrowUp className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            aria-label={`Descer prioridade de ${mc.name}`}
                            disabled={index === orderedMainNarrators.length - 1}
                            onClick={() =>
                              void patchStory((latest) => ({
                                ...latest,
                                characters: reorderMainNarrators(latest.characters, {
                                  moveId: mc.id,
                                  direction: 'down',
                                  userCharacterName: latest.userCharacter,
                                }),
                              }))
                            }
                            className="flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--elly-border)] text-[var(--elly-text)] hover:bg-white/10 disabled:opacity-30"
                          >
                            <ArrowDown className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Import from Global Library */}
            {libraryCharacters.length > 0 && (
              <div className="elly-surface-alt rounded-xl p-4 space-y-2">
                <p className="text-xs font-semibold text-[var(--elly-text)]">
                  Importar da sua biblioteca (Meus personagens):
                </p>
                <div className="flex flex-wrap gap-2">
                  {libraryCharacters.map((libC) => {
                    const alreadyIn = story.characters.some((sc) => sc.id === libC.id);
                    return (
                      <button
                        key={libC.id}
                        type="button"
                        disabled={alreadyIn}
                        onClick={async () => {
                          await patchStory((latest) => ({
                            ...latest,
                            characters: normalizeMainNarratorPriorities(
                              [
                                ...latest.characters,
                                { ...cloneCharacterForStory(libC), updatedAt: Date.now() },
                              ],
                              latest.userCharacter,
                            ),
                          }));
                          const relCount = libC.referenceMeta?.publicProfile?.relatedPeople?.length || 0;
                          if (relCount > 0) {
                            onToast(
                              `"${libC.name}" adicionado! ${relCount} pessoa(s) relacionada(s) identificada(s) — clique em "Criar relacionados" para confirmar.`,
                            );
                          }
                        }}
                        className="min-h-[36px] rounded-lg border border-[var(--elly-border)] bg-[var(--elly-bg)] px-3 text-xs text-[var(--elly-text)] disabled:opacity-40 flex items-center gap-1.5"
                      >
                        <span
                          className="h-2.5 w-2.5 rounded-full"
                          style={{ backgroundColor: libC.color }}
                        />
                        {alreadyIn ? `${libC.name} (na cena)` : `+ ${libC.name}`}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Active & Archived Characters List */}
            {normalizedCharacters.length === 0 ? (
              <p className="text-xs text-[var(--elly-muted)]">
                Nenhum personagem vinculado ainda.
              </p>
            ) : (
              <div className="space-y-3">
                {normalizedCharacters.map((c) => {
                  const role = getCharacterNarrativeRole(c, story.userCharacter);
                  return (
                    <div
                      key={c.id}
                      className={`rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] p-4 flex flex-col gap-3 ${
                        c.archived ? 'opacity-65' : ''
                      }`}
                    >
                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className="h-3 w-3 rounded-full shrink-0"
                              style={{ backgroundColor: c.color }}
                            />
                            <button
                              type="button"
                              title={`Abrir configurações narrativas de ${c.name}`}
                              onClick={() => setNarrationSettingsCharacterId(c.id)}
                              className="truncate text-left text-sm font-semibold hover:brightness-125"
                              style={{ color: c.color }}
                            >
                              {c.name}
                            </button>
                            {role === 'user' && (
                              <span className="rounded-md border border-amber-500/40 bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-200">
                                Minha personagem
                              </span>
                            )}
                            {role === 'main' && !c.archived && (
                              <span className="font-mono-tabular rounded-md border border-purple-400/45 bg-purple-600/20 px-1.5 py-0.5 text-[10px] font-semibold text-purple-100">
                                Principal {formatPriorityNumber(c.narratorPriority || 1)}
                              </span>
                            )}
                            {role === 'secondary' && (
                              <span className="rounded-md border border-purple-500/35 bg-purple-600/15 px-1.5 py-0.5 text-[10px] text-purple-200">
                                Secundário{c.storyRole ? ` · ${c.storyRole}` : ''}
                              </span>
                            )}
                            {c.archived && (
                              <span className="rounded-md border border-zinc-600 bg-zinc-800/60 px-1.5 py-0.5 text-[10px] text-zinc-300">
                                Arquivado
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-[var(--elly-muted)] line-clamp-2">
                            {c.personality || c.characteristics || 'Sem descrição ainda.'}
                          </p>
                          {(c.tags || []).filter((t) => t.active).length > 0 && (
                            <p className="text-[11px] text-purple-300">
                              Tags: {(c.tags || []).filter((t) => t.active).map((t) => t.name).join(' · ')}
                            </p>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setTagDrawerScope(c.id);
                              setActiveDrawer('tags');
                            }}
                            className="min-h-[34px] rounded-lg px-2.5 text-xs text-purple-300 hover:bg-purple-600/20"
                          >
                            Tags
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              if (c.isSecondary) {
                                setEditingSecondary(c);
                                setSecName(c.name);
                                setSecPersonality(c.personality);
                                setSecRole(c.storyRole || '');
                                setSecRelationToMains(c.relationToMains || c.relationships || '');
                                setSecColor(c.color);
                                setSecInstruction(c.exclusiveInstructions || '');
                                setSecTagsText((c.tags || []).map((t) => t.name).join(', '));
                              } else {
                                setEditingCharacter(c);
                              }
                            }}
                            className="min-h-[34px] rounded-lg px-2.5 text-xs text-[var(--elly-text)] hover:bg-white/10"
                          >
                            Editar
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              void patchStory((latest) => ({
                                ...latest,
                                characters: normalizeMainNarratorPriorities(
                                  latest.characters.map((x) =>
                                    x.id === c.id
                                      ? { ...x, archived: !x.archived, updatedAt: Date.now() }
                                      : x,
                                  ),
                                  latest.userCharacter,
                                ),
                              }))
                            }
                            title={c.archived ? 'Reativar na história' : 'Arquivar personagem'}
                            className="inline-flex min-h-[34px] items-center gap-1 rounded-lg px-2 text-xs text-[var(--elly-muted)] hover:bg-white/10"
                          >
                            <Archive className="h-3.5 w-3.5" />
                            {c.archived ? 'Reativar' : 'Arquivar'}
                          </button>
                          {c.referenceMeta?.publicProfile?.relatedPeople &&
                            c.referenceMeta.publicProfile.relatedPeople.length > 0 && (
                              <button
                                type="button"
                                onClick={() => {
                                  setRelatedPickerSourceChar(c);
                                  setStoryRelatedDetailMode('full_sheet');
                                  setStoryRelatedDrafts(
                                    (c.referenceMeta?.publicProfile?.relatedPeople || []).map((rp, idx) => ({
                                      id: `st-rel-${idx}-${rp.qid || rp.name}`,
                                      selected: rp.isPublicFigure && rp.confirmed !== false,
                                      name: rp.name,
                                      relation: rp.relation,
                                      isPublicFigure: rp.isPublicFigure,
                                      qid: rp.qid,
                                      sourceTitle:
                                        rp.sourceTitle ||
                                        (rp.isPublicFigure ? 'Wikidata / Wikipédia' : 'Informação manual'),
                                      personality: rp.isPublicFigure ? '' : 'A definir',
                                      confirmed: rp.confirmed !== false,
                                    })),
                                  );
                                }}
                                className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-purple-500/40 bg-purple-600/15 px-2.5 text-[11px] font-medium text-purple-200 hover:bg-purple-600/25"
                              >
                                <Users className="h-3.5 w-3.5" />
                                Criar relacionados ({c.referenceMeta.publicProfile.relatedPeople.length})
                              </button>
                            )}
                          {c.isSecondary && !c.savedInGlobalLibrary && (
                            <button
                              type="button"
                              onClick={async () => {
                                const promoted = { ...c, savedInGlobalLibrary: true, updatedAt: Date.now() };
                                await onSaveLibraryCharacter(cloneCharacterForStory(promoted));
                                await patchStory((latest) => ({
                                  ...latest,
                                  characters: latest.characters.map((x) =>
                                    x.id === c.id ? promoted : x,
                                  ),
                                }));
                                onToast(`"${c.name}" salvo explicitamente na sua biblioteca global.`);
                              }}
                              className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-sky-500/35 bg-sky-500/10 px-2.5 text-[11px] font-medium text-sky-200 hover:bg-sky-500/20"
                            >
                              <BookmarkPlus className="h-3.5 w-3.5" />
                              Salvar na biblioteca
                            </button>
                          )}
                          <button
                            type="button"
                            aria-label={`Remover ${c.name} desta história`}
                            onClick={() =>
                              void patchStory((latest) => ({
                                ...latest,
                                characters: normalizeMainNarratorPriorities(
                                  latest.characters.filter((x) => x.id !== c.id),
                                  latest.userCharacter,
                                ),
                              }))
                            }
                            className="flex h-8 w-8 items-center justify-center rounded-lg text-rose-400 hover:bg-rose-500/15"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>

                      {/* Papel na narrativa (Minha personagem | Principal | Secundário) */}
                      <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-white/5">
                        <span className="text-[10px] uppercase tracking-wide text-[var(--elly-muted)] mr-1">
                          Papel na cena:
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            void patchStory((latest) => ({
                              ...latest,
                              characters: setCharacterNarrativeRole(
                                latest.characters,
                                c.id,
                                'user',
                                latest.userCharacter,
                              ),
                            }))
                          }
                          className={`min-h-[30px] rounded-lg border px-2.5 text-[11px] font-medium transition-colors ${
                            role === 'user'
                              ? 'border-amber-500/50 bg-amber-500/20 text-amber-100'
                              : 'border-[var(--elly-border)] text-[var(--elly-muted)] hover:text-white'
                          }`}
                        >
                          Minha personagem
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            void patchStory((latest) => ({
                              ...latest,
                              characters: setCharacterNarrativeRole(
                                latest.characters,
                                c.id,
                                'main',
                                latest.userCharacter,
                              ),
                            }))
                          }
                          className={`min-h-[30px] rounded-lg border px-2.5 text-[11px] font-medium transition-colors ${
                            role === 'main'
                              ? 'border-purple-400/60 bg-purple-600/25 text-white'
                              : 'border-[var(--elly-border)] text-[var(--elly-muted)] hover:text-white'
                          }`}
                        >
                          Principal{role === 'main' && c.narratorPriority ? ` ${formatPriorityNumber(c.narratorPriority)}` : ''}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            void patchStory((latest) => ({
                              ...latest,
                              characters: setCharacterNarrativeRole(
                                latest.characters,
                                c.id,
                                'secondary',
                                latest.userCharacter,
                              ),
                            }))
                          }
                          className={`min-h-[30px] rounded-lg border px-2.5 text-[11px] font-medium transition-colors ${
                            role === 'secondary'
                              ? 'border-sky-400/50 bg-sky-500/20 text-sky-100'
                              : 'border-[var(--elly-border)] text-[var(--elly-muted)] hover:text-white'
                          }`}
                        >
                          Secundário
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* DRAWER: STORY SETTINGS & INTENSITY */}
      {activeDrawer === 'settings' && (
        <div className="fixed inset-x-0 top-[var(--elly-vv-top,0px)] h-[var(--elly-dvh,100dvh)] z-50 flex justify-end bg-black/75 backdrop-blur-sm">
          <div className="elly-card w-full max-w-2xl h-full overflow-y-auto p-6 pt-[max(1.5rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))] space-y-5">
            <div className="flex items-center justify-between gap-3">
              <h2 className="font-editorial text-2xl font-semibold text-[var(--elly-text)]">
                Configurações da história
              </h2>
              <button
                type="button"
                aria-label="Fechar configurações"
                onClick={async () => {
                  await flushSettingsPatch();
                  setActiveDrawer(null);
                }}
                className="flex h-10 w-10 items-center justify-center rounded-xl text-[var(--elly-muted)] hover:bg-white/10"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-[var(--elly-muted)] mb-1">
                  Nome da história
                </label>
                <input
                  type="text"
                  value={settingsDraft.title}
                  onChange={(e) => updateSettingsField('title', e.target.value)}
                  onBlur={() => void flushSettingsPatch()}
                  className="w-full min-h-[42px] rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] px-3 text-sm text-[var(--elly-text)]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[var(--elly-muted)] mb-1">
                    Universo
                  </label>
                  <input
                    type="text"
                    value={settingsDraft.universe}
                    onChange={(e) => updateSettingsField('universe', e.target.value)}
                    onBlur={() => void flushSettingsPatch()}
                    className="w-full min-h-[42px] rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] px-3 text-sm text-[var(--elly-text)]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--elly-muted)] mb-1">
                    Pasta
                  </label>
                  <input
                    type="text"
                    value={settingsDraft.folder}
                    onChange={(e) => updateSettingsField('folder', e.target.value)}
                    onBlur={() => void flushSettingsPatch()}
                    placeholder="Meus RPGs, Sagas..."
                    className="w-full min-h-[42px] rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] px-3 text-sm text-[var(--elly-text)]"
                  />
                </div>
                <div>
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <label className="block text-xs font-medium text-[var(--elly-muted)]">
                      Modos de escrita
                    </label>
                    <span className="text-[10px] text-[var(--elly-muted)]">um ou vários</span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {WRITING_MODES.map((m) => {
                      const selectedModes = story.writingModes?.length
                        ? story.writingModes
                        : [story.writingMode];
                      const active = selectedModes.includes(m.mode);
                      return (
                        <button
                          key={m.mode}
                          type="button"
                          onClick={() => {
                            const nextModes = active
                              ? selectedModes.filter((mode) => mode !== m.mode)
                              : [...selectedModes, m.mode];
                            if (!nextModes.length) return;
                            void patchStory((latest) => ({
                              ...latest,
                              writingMode: nextModes[0],
                              writingModes: nextModes,
                              kind: nextModes.includes('RPG')
                                ? 'rpg'
                                : latest.kind === 'rpg'
                                  ? 'story'
                                  : latest.kind,
                              isAdult20: nextModes.includes('Conteúdo maduro +20')
                                ? true
                                : latest.isAdult20,
                              narrativeCustomization: nextModes.includes('RPG')
                                ? {
                                    ...DEFAULT_NARRATIVE_CUSTOMIZATION,
                                    ...latest.narrativeCustomization,
                                    rpgMode: true,
                                    hierarchicalViewpoints: true,
                                    speakerFormatting: true,
                                  }
                                : latest.narrativeCustomization,
                            }));
                          }}
                          className={`rounded-lg border px-2.5 py-1.5 text-xs transition-colors ${
                            active
                              ? 'border-purple-500 bg-purple-600/20 text-purple-100'
                              : 'border-[var(--elly-border)] bg-[var(--elly-bg)] text-[var(--elly-muted)] hover:border-purple-500/40'
                          }`}
                        >
                          {m.mode}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--elly-muted)] mb-1">
                    Sistema de canon
                  </label>
                  <select
                    value={story.canonSystem || 'Canon original'}
                    onChange={(e) =>
                      void patchStory((latest) => ({
                        ...latest,
                        canonSystem: e.target.value,
                      }))
                    }
                    className="w-full min-h-[42px] rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] px-3 text-sm text-[var(--elly-text)]"
                  >
                    <option value="Canon original">Canon original</option>
                    <option value="Canon divergente (AU)">Canon divergente (AU)</option>
                    <option value="Universo alternativo completo">Universo alternativo completo</option>
                    <option value="Universo original do zero">Universo original do zero</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--elly-muted)] mb-1">
                  Pauta / Sinopse geral
                </label>
                <textarea
                  rows={2}
                  value={settingsDraft.synopsis}
                  onChange={(e) => updateSettingsField('synopsis', e.target.value)}
                  onBlur={() => void flushSettingsPatch()}
                  placeholder="Resumo do enredo, clima e premissa principal"
                  className="w-full rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] p-3 text-sm text-[var(--elly-text)]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--elly-muted)] mb-1">
                  Temporada, episódio ou ponto de partida
                </label>
                <textarea
                  rows={2}
                  value={settingsDraft.startingPoint}
                  onChange={(e) => updateSettingsField('startingPoint', e.target.value)}
                  onBlur={() => void flushSettingsPatch()}
                  placeholder="Ex: começa na 4ª temporada, após a queda da prisão."
                  className="w-full rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] p-3 text-sm text-[var(--elly-text)]"
                />
              </div>

              {/* Intensidade Narrativa (sem reconstruir prompt) */}
              <div className="elly-surface-alt rounded-xl p-4 space-y-2.5">
                <h3 className="text-sm font-semibold text-[var(--elly-text)]">
                  Intensidade narrativa (independente por história)
                </h3>
                <p className="text-[11px] text-[var(--elly-muted)]">
                  Alterar o nível não apaga histórico, memória ou personagens. Define tom, profundidade emocional e conflito com liberdade narrativa total do app.
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {NARRATIVE_INTENSITIES.map((item) => (
                    <button
                      key={item.level}
                      type="button"
                      onClick={() =>
                        void patchStory((latest) => ({
                          ...latest,
                          intensity: item.level as NarrativeIntensity,
                        }))
                      }
                      className={`text-left rounded-xl border p-3 ${
                        story.intensity === item.level
                          ? 'border-purple-500 bg-purple-600/20'
                          : 'border-[var(--elly-border)] bg-[var(--elly-bg)]'
                      }`}
                    >
                      <p className="text-xs font-semibold text-[var(--elly-text)]">
                        {item.level}. {item.title}
                      </p>
                      <p className="text-[11px] text-[var(--elly-muted)] mt-0.5">{item.subtitle}</p>
                    </button>
                  ))}
                </div>
              </div>

              {/* Liberdade criativa */}
              <div>
                <label className="block text-xs font-medium text-[var(--elly-muted)] mb-1.5">
                  Liberdade criativa
                </label>
                <div className="flex flex-wrap gap-2">
                  {CREATIVE_FREEDOM_LEVELS.map((lvl) => (
                    <button
                      key={lvl.id}
                      type="button"
                      onClick={() =>
                        void patchStory((latest) => ({
                          ...latest,
                          creativeFreedom: lvl.id as CreativeFreedom,
                        }))
                      }
                      className={`min-h-[36px] rounded-xl border px-3 text-xs font-medium ${
                        story.creativeFreedom === lvl.id
                          ? 'border-purple-500 bg-purple-600/20 text-purple-200'
                          : 'border-[var(--elly-border)] bg-[var(--elly-bg)] text-[var(--elly-muted)]'
                      }`}
                    >
                      {lvl.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[var(--elly-muted)] mb-1">
                    Tamanho padrão das cenas
                  </label>
                  <select
                    value={story.responseSize}
                    onChange={(e) =>
                      void patchStory((latest) => ({
                        ...latest,
                        responseSize: e.target.value as ResponseSize,
                      }))
                    }
                    className="w-full min-h-[42px] rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] px-3 text-base sm:text-xs text-[var(--elly-text)]"
                  >
                    <option value="curta">Curta</option>
                    <option value="media">Média</option>
                    <option value="longa">Longa</option>
                    <option value="extensa">Extensa</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--elly-muted)] mb-1">
                    Perspectiva padrão
                  </label>
                  <select
                    value={story.perspective}
                    onChange={(e) =>
                      void patchStory((latest) => ({
                        ...latest,
                        perspective: e.target.value as Perspective,
                      }))
                    }
                    className="w-full min-h-[42px] rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] px-3 text-base sm:text-xs text-[var(--elly-text)]"
                  >
                    <option value="terceira">Terceira pessoa</option>
                    <option value="primeira">Primeira pessoa</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[var(--elly-muted)] mb-1">
                    Nível de detalhamento
                  </label>
                  <select
                    value={story.detailLevel || 'profundo'}
                    onChange={(e) =>
                      void patchStory((latest) => ({
                        ...latest,
                        detailLevel: e.target.value as Story['detailLevel'],
                      }))
                    }
                    className="w-full min-h-[42px] rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] px-3 text-base sm:text-xs text-[var(--elly-text)]"
                  >
                    <option value="enxuto">Enxuto</option>
                    <option value="equilibrado">Equilibrado</option>
                    <option value="profundo">Profundo</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--elly-muted)] mb-1">
                    Categoria madura (+20)
                  </label>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={Boolean(story.isAdult20)}
                    onClick={() =>
                      void patchStory((latest) => ({
                        ...latest,
                        isAdult20: !latest.isAdult20,
                      }))
                    }
                    className={`w-full min-h-[42px] rounded-xl border px-3 text-xs font-semibold transition-colors flex items-center justify-between ${
                      story.isAdult20
                        ? 'border-amber-500/60 bg-amber-500/15 text-amber-200'
                        : 'border-[var(--elly-border)] bg-[var(--elly-bg)] text-[var(--elly-muted)]'
                    }`}
                  >
                    <span>Modo maduro +20</span>
                    <span>{story.isAdult20 ? 'Ativado' : 'Desativado'}</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[var(--elly-muted)] mb-1">
                    Estilo narrativo padrão
                  </label>
                  <input
                    type="text"
                    value={settingsDraft.narrativeStyle}
                    onChange={(e) => updateSettingsField('narrativeStyle', e.target.value)}
                    onBlur={() => void flushSettingsPatch()}
                    placeholder="Cinematográfico, sombrio, poético, direto..."
                    className="w-full min-h-[42px] rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] px-3 text-base sm:text-sm text-[var(--elly-text)]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--elly-muted)] mb-1">
                    Cor do narrador
                  </label>
                  <input
                    type="color"
                    value={story.narratorColor}
                    onChange={(e) =>
                      void patchStory((latest) => ({ ...latest, narratorColor: e.target.value }))
                    }
                    className="w-full h-[42px] rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] p-1 cursor-pointer"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--elly-muted)] mb-1">
                    Cor dos pensamentos
                  </label>
                  <input
                    type="color"
                    value={story.thoughtColor || '#D8CCF0'}
                    onChange={(e) =>
                      void patchStory((latest) => ({ ...latest, thoughtColor: e.target.value }))
                    }
                    className="w-full h-[42px] rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] p-1 cursor-pointer"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--elly-muted)] mb-1">
                  Personagem do usuário (protegida)
                </label>
                <input
                  type="text"
                  value={settingsDraft.userCharacter}
                  onChange={(e) => updateSettingsField('userCharacter', e.target.value)}
                  onBlur={() => void flushSettingsPatch()}
                  className="w-full min-h-[42px] rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] px-3 text-sm text-[var(--elly-text)]"
                />
              </div>

              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                  <label className="block text-xs font-medium text-[var(--elly-muted)]">
                    História geral & interligação atual dos personagens
                  </label>
                  {story.characters.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        const charLines = story.characters
                          .map((c) => `- ${c.name}: [papel e ligação atual com os outros]`)
                          .join('\n');
                        const template = `Cenário e momento atual da história:\n\nComo os personagens estão interligados agora:\n${charLines}`;
                        const curr = settingsDraft.generalStoryConnections || '';
                        const nextVal = curr.trim() ? `${curr.trim()}\n\n${template}` : template;
                        updateSettingsField('generalStoryConnections', nextVal);
                        void flushSettingsPatch();
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-purple-500/40 bg-purple-600/15 px-2.5 py-1 text-[11px] font-medium text-purple-200 hover:bg-purple-600/25"
                    >
                      <Plus className="h-3 w-3" />
                      Inserir personagens da sessão
                    </button>
                  )}
                </div>
                <textarea
                  rows={4}
                  value={settingsDraft.generalStoryConnections}
                  onChange={(e) => updateSettingsField('generalStoryConnections', e.target.value)}
                  onBlur={() => void flushSettingsPatch()}
                  placeholder="Como todos os personagens estão ligados no momento atual desta história..."
                  className="w-full rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] p-3 text-sm text-[var(--elly-text)]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--elly-muted)] mb-1">
                  Instruções permanentes / Prompt geral
                </label>
                <textarea
                  rows={3}
                  value={settingsDraft.permanentInstructions}
                  onChange={(e) => updateSettingsField('permanentInstructions', e.target.value)}
                  onBlur={() => void flushSettingsPatch()}
                  className="w-full rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] p-3 text-sm text-[var(--elly-text)]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--elly-muted)] mb-1">
                  Regras essenciais
                </label>
                <textarea
                  rows={2}
                  value={settingsDraft.essentialRules}
                  onChange={(e) => updateSettingsField('essentialRules', e.target.value)}
                  onBlur={() => void flushSettingsPatch()}
                  className="w-full rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] p-3 text-sm text-[var(--elly-text)]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--elly-muted)] mb-1">
                  Limites e avisos de conteúdo desta história
                </label>
                <textarea
                  rows={2}
                  value={settingsDraft.contentWarnings}
                  onChange={(e) => updateSettingsField('contentWarnings', e.target.value)}
                  onBlur={() => void flushSettingsPatch()}
                  placeholder="Ex: limites específicos ou avisos de conteúdo para esta história..."
                  className="w-full rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] p-3 text-sm text-[var(--elly-text)]"
                />
              </div>

              <NarrativeCustomizationSection
                value={story.narrativeCustomization}
                onChange={(nc) =>
                  void patchStory((latest) => ({ ...latest, narrativeCustomization: nc }))
                }
              />
              <div className="sticky bottom-0 flex items-center justify-end gap-2 border-t border-[var(--elly-border)] bg-[var(--elly-surface)]/95 pt-4 backdrop-blur-sm">
                <button
                  type="button"
                  onClick={async () => {
                    await flushSettingsPatch();
                    onToast('Configurações da história salvas com sucesso.');
                  }}
                  className="elly-btn-primary inline-flex min-h-[42px] items-center gap-2 rounded-xl px-5 text-sm font-semibold"
                >
                  <Save className="h-4 w-4" />
                  Salvar
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* DRAWER: 4D MEMORY + LEGACY NOTES */}
      {activeDrawer === 'memory' && memoryViewTab === '4d' && (
        <NarrativeMemoryDrawer
          story={story}
          memories={narrativeMemories}
          extracting={extractingNarrative}
          onExtractWithAi={handleExtractNarrativeNow}
          headerExtra={
            <div className="flex items-center gap-2 rounded-xl border border-[var(--elly-border)] bg-[var(--elly-surface)] p-1">
              <button
                type="button"
                onClick={() => setMemoryViewTab('4d')}
                className="flex-1 rounded-lg bg-purple-600/25 px-3 py-1.5 text-xs font-semibold text-purple-100"
              >
                Memória 4D ({narrativeMemories.length})
              </button>
              <button
                type="button"
                onClick={() => setMemoryViewTab('legacy')}
                className="flex-1 rounded-lg px-3 py-1.5 text-xs font-medium text-[var(--elly-muted)] hover:text-white"
              >
                Notas &amp; Resumo IA ({story.memories.length})
              </button>
            </div>
          }
          onSaveMemory={async (mem) => {
            const targetStoryId = storyRef.current.id;
            try {
              const res = await api.saveNarrativeMemory(targetStoryId, mem);
              setNarrativeMemories((prev) => {
                const exists = prev.some((m) => m.id === res.memory.id);
                const next = exists
                  ? prev.map((m) => (m.id === res.memory.id ? res.memory : m))
                  : [res.memory, ...prev];
                if (userId) {
                  void saveStoryNarrativeCache(userId, targetStoryId, {
                    memories: next,
                    scenePanel: narrativeRef.current.scenePanel,
                    evolutions: narrativeRef.current.evolutions,
                  });
                }
                return next;
              });
              onToast(res.deduplicated ? 'Memória duplicada atualizada sem duplicar.' : 'Memória 4D salva.');
            } catch (err) {
              if (userId && (!(err instanceof ApiError) || err.status >= 500 || !navigator.onLine)) {
                const now = Date.now();
                const optimistic: NarrativeMemoryItem = {
                  id: mem.id || `nmem-offline-${now}-${Math.random().toString(36).slice(2, 6)}`,
                  storyId: targetStoryId,
                  dimension: mem.dimension || 'geral',
                  characterName: mem.characterName,
                  targetCharacterName: mem.targetCharacterName,
                  witnesses: mem.witnesses,
                  excludedCharacters: mem.excludedCharacters,
                  knowledgePolarity: mem.knowledgePolarity,
                  importance: mem.importance || 'media',
                  status: mem.status || 'confirmada',
                  pinned: Boolean(mem.pinned),
                  inStoryDate: mem.inStoryDate,
                  content: mem.content,
                  tags: mem.tags,
                  createdAt: mem.createdAt || now,
                  updatedAt: now,
                };
                enqueueOfflineMutation(userId, {
                  kind: 'save_narrative_memory',
                  entityId: `${targetStoryId}:${optimistic.id}`,
                  payload: { storyId: targetStoryId, memory: mem },
                });
                onOfflineQueueChanged?.();
                setNarrativeMemories((prev) => {
                  const exists = prev.some((m) => m.id === optimistic.id);
                  const next = exists
                    ? prev.map((m) => (m.id === optimistic.id ? optimistic : m))
                    : [optimistic, ...prev];
                  void saveStoryNarrativeCache(userId, targetStoryId, {
                    memories: next,
                    scenePanel: narrativeRef.current.scenePanel,
                    evolutions: narrativeRef.current.evolutions,
                  });
                  return next;
                });
                onToast('Sem conexão: Memória 4D salva offline para sincronizar depois.');
                return;
              }
              throw err;
            }
          }}
          onDeleteMemory={async (memId) => {
            await api.deleteNarrativeMemory(storyRef.current.id, memId);
            setNarrativeMemories((prev) => prev.filter((m) => m.id !== memId));
            onToast('Memória 4D movida para a Lixeira (recuperável).');
          }}
          onRestoreVersion={async (memId, versionId) => {
            const res = await api.restoreMemoryVersion(story.id, memId, versionId);
            setNarrativeMemories((prev) =>
              prev.map((m) => (m.id === res.memory.id ? res.memory : m)),
            );
            onToast('Versão anterior da memória restaurada.');
          }}
          onClose={() => setActiveDrawer(null)}
        />
      )}

      {activeDrawer === 'memory' && memoryViewTab === 'legacy' && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/75 backdrop-blur-sm">
          <div className="elly-card w-full max-w-2xl h-full overflow-y-auto p-6 pt-[max(1.5rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))] space-y-5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="font-editorial text-2xl font-semibold text-[var(--elly-text)]">
                  Memória independente
                </h2>
                <p className="text-xs text-[var(--elly-muted)]">
                  Exclusiva de "{story.title}". Nenhuma história interfere na memória de outra.
                </p>
              </div>
              <button
                type="button"
                aria-label="Fechar memória"
                onClick={() => setActiveDrawer(null)}
                className="flex h-10 w-10 items-center justify-center rounded-xl text-[var(--elly-muted)] hover:bg-white/10"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex items-center gap-2 rounded-xl border border-[var(--elly-border)] bg-[var(--elly-surface)] p-1">
              <button
                type="button"
                onClick={() => setMemoryViewTab('4d')}
                className="flex-1 rounded-lg px-3 py-1.5 text-xs font-medium text-[var(--elly-muted)] hover:text-white"
              >
                Memória 4D ({narrativeMemories.length})
              </button>
              <button
                type="button"
                onClick={() => setMemoryViewTab('legacy')}
                className="flex-1 rounded-lg bg-purple-600/25 px-3 py-1.5 text-xs font-semibold text-purple-100"
              >
                Notas &amp; Resumo IA ({story.memories.length})
              </button>
            </div>

            <div className="elly-surface-alt rounded-xl p-4 space-y-3">
              <div className="flex flex-wrap gap-2">
                <select
                  value={newMemoryCat}
                  onChange={(e) => setNewMemoryCat(e.target.value as MemoryItem['category'])}
                  className="min-h-[40px] rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] px-3 text-xs text-[var(--elly-text)]"
                >
                  <option value="acontecimento">Acontecimento</option>
                  <option value="relacao">Relação</option>
                  <option value="segredo">Segredo</option>
                  <option value="conflito">Conflito</option>
                  <option value="promessa">Promessa</option>
                  <option value="emocional">Mudança emocional</option>
                  <option value="decisao">Decisão do usuário</option>
                  <option value="geral">Geral</option>
                </select>
                <button
                  type="button"
                  disabled={summarizing}
                  onClick={handleSummarizeMemory}
                  className="min-h-[40px] rounded-xl border border-purple-500/40 bg-purple-600/15 px-3 text-xs font-medium text-purple-200 hover:bg-purple-600/25"
                >
                  {summarizing ? 'Resumindo...' : 'Resumir história com IA'}
                </button>
                <button
                  type="button"
                  onClick={() => handleExportStory('txt')}
                  className="min-h-[40px] rounded-xl border border-[var(--elly-border)] px-3 text-xs text-[var(--elly-text)]"
                >
                  Exportar histórico
                </button>
              </div>

              <textarea
                rows={3}
                value={newMemoryText}
                onChange={(e) => setNewMemoryText(e.target.value)}
                placeholder="Registre acontecimento, segredo, promessa ou mudança emocional..."
                className="w-full rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] p-3 text-sm text-[var(--elly-text)]"
              />
              <div className="flex justify-between gap-2">
                <button
                  type="button"
                  onClick={() => patchStory((latest) => ({ ...latest, memories: [] }))}
                  className="min-h-[38px] rounded-xl px-3 text-xs text-rose-400 hover:bg-rose-500/15"
                >
                  Limpar memória
                </button>
                <button
                  type="button"
                  disabled={!newMemoryText.trim()}
                  onClick={async () => {
                    const item: MemoryItem = {
                      id: `mem-${Date.now()}`,
                      category: newMemoryCat,
                      content: newMemoryText.trim(),
                      createdAt: Date.now(),
                    };
                    await patchStory((latest) => ({
                      ...latest,
                      memories: [...latest.memories, item],
                    }));
                    void syncLegacyMemoryTo4D(storyRef.current.id, item.content, item.category);
                    setNewMemoryText('');
                  }}
                  className="elly-btn-primary min-h-[38px] rounded-xl px-4 text-xs font-semibold disabled:opacity-40"
                >
                  Guardar na memória
                </button>
              </div>
            </div>

            {story.memories.length === 0 ? (
              <p className="text-xs text-[var(--elly-muted)]">
                Nenhum registro de memória nesta história ainda.
              </p>
            ) : (
              <div className="space-y-2">
                {story.memories.map((m) => (
                  <div
                    key={m.id}
                    className="rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] p-3.5 flex items-start justify-between gap-3"
                  >
                    <div className="space-y-1">
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-purple-300">
                        {m.category}
                      </span>
                      <p className="text-xs leading-relaxed text-[var(--elly-text)]">{m.content}</p>
                    </div>
                    <button
                      type="button"
                      aria-label="Excluir item de memória"
                      onClick={() =>
                        patchStory((latest) => ({
                          ...latest,
                          memories: latest.memories.filter((x) => x.id !== m.id),
                        }))
                      }
                      className="text-rose-400 hover:text-rose-300"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* DRAWER: PAINEL DE CENA */}
      {activeDrawer === 'scene' && (
        <ScenePanelDrawer
          story={story}
          scenePanel={scenePanel}
          extracting={extractingNarrative}
          onExtractWithAi={handleExtractNarrativeNow}
          onSaveScene={async (nextScene) => {
            await handleSaveScenePanel(nextScene, 'Painel de cena salvo.');
          }}
          onClose={() => setActiveDrawer(null)}
        />
      )}

      {activeDrawer === 'locations' && (
        <LocationsDrawer
          story={story}
          onSave={async (locations) => {
            await patchStory((latest) => ({ ...latest, locations }));
            onToast('Locais e ambientes salvos nesta história.');
          }}
          onClose={() => setActiveDrawer(null)}
        />
      )}

      {/* DRAWER: EVOLUÇÃO DE PERSONAGENS */}
      {activeDrawer === 'evolution' && (
        <CharacterEvolutionDrawer
          story={story}
          evolutions={evolutions}
          extracting={extractingNarrative}
          onExtractWithAi={handleExtractNarrativeNow}
          onAddEvolution={async (evo) => {
            const targetStoryId = storyRef.current.id;
            try {
              const res = await api.addCharacterEvolution(targetStoryId, evo);
              setEvolutions((prev) => {
                const exists = prev.some((e) => e.id === res.evolution.id);
                const next = exists
                  ? prev.map((e) => (e.id === res.evolution.id ? res.evolution : e))
                  : [res.evolution, ...prev];
                if (userId) {
                  void saveStoryNarrativeCache(userId, targetStoryId, {
                    memories: narrativeRef.current.narrativeMemories,
                    scenePanel: narrativeRef.current.scenePanel,
                    evolutions: next,
                  });
                }
                return next;
              });
              onToast(
                res.updated
                  ? 'Registro existente atualizado e nova etapa adicionada ao histórico.'
                  : 'Registro de evolução criado.',
              );
            } catch (err) {
              if (userId && (!(err instanceof ApiError) || err.status >= 500 || !navigator.onLine)) {
                const now = Date.now();
                const optimistic: CharacterEvolutionEntry = {
                  ...evo,
                  id: `evo-offline-${now}-${Math.random().toString(36).slice(2, 6)}`,
                  storyId: targetStoryId,
                  createdAt: now,
                  updatedAt: now,
                };
                enqueueOfflineMutation(userId, {
                  kind: 'add_character_evolution',
                  entityId: `${targetStoryId}:${optimistic.id}`,
                  payload: { storyId: targetStoryId, evolution: evo },
                });
                onOfflineQueueChanged?.();
                setEvolutions((prev) => {
                  const next = [optimistic, ...prev];
                  void saveStoryNarrativeCache(userId, targetStoryId, {
                    memories: narrativeRef.current.narrativeMemories,
                    scenePanel: narrativeRef.current.scenePanel,
                    evolutions: next,
                  });
                  return next;
                });
                onToast('Sem conexão: Evolução salva offline para sincronizar depois.');
                return;
              }
              throw err;
            }
          }}
          onCorrectEvolution={async (evoId, patch) => {
            const targetStoryId = storyRef.current.id;
            const res = await api.correctCharacterEvolution(targetStoryId, evoId, patch);
            setEvolutions((prev) => {
              const next = prev.map((e) => (e.id === res.evolution.id ? res.evolution : e));
              if (userId) {
                void saveStoryNarrativeCache(userId, targetStoryId, {
                  memories: narrativeRef.current.narrativeMemories,
                  scenePanel: narrativeRef.current.scenePanel,
                  evolutions: next,
                });
              }
              return next;
            });
            onToast('Correção manual salva preservando o histórico anterior.');
          }}
          onDeleteEvolution={async (evoId) => {
            const targetStoryId = storyRef.current.id;
            await api.deleteCharacterEvolution(targetStoryId, evoId);
            setEvolutions((prev) => {
              const next = prev.filter((e) => e.id !== evoId);
              if (userId) {
                void saveStoryNarrativeCache(userId, targetStoryId, {
                  memories: narrativeRef.current.narrativeMemories,
                  scenePanel: narrativeRef.current.scenePanel,
                  evolutions: next,
                });
              }
              return next;
            });
            onToast('Registro de evolução removido.');
          }}
          onClose={() => setActiveDrawer(null)}
        />
      )}

      {/* MODAL: RAMIFICAÇÕES & COMPARAÇÃO DE LINHAS TEMPORAIS */}
      {showBranchesModal && (
        <BranchesManagerModal
          story={story}
          onOpenBranch={(branchStoryId) => {
            const target = allStories.find((s) => s.id === branchStoryId);
            if (target && onBranchStory) {
              void onBranchStory(target);
            }
          }}
          onCreatedBranch={async (branchStory) => {
            if (onBranchStory) {
              await onBranchStory(branchStory);
            }
          }}
          onDeleteBranch={
            onDeleteStory
              ? async (branchId) => {
                  await onDeleteStory(branchId);
                }
              : undefined
          }
          onClose={() => setShowBranchesModal(false)}
          onToast={onToast}
        />
      )}

      {/* DRAWER: STORY GENERAL FILES */}
      {activeDrawer === 'files' && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/75 backdrop-blur-sm">
          <div className="elly-card w-full max-w-2xl h-full overflow-y-auto p-6 pt-[max(1.5rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))] space-y-5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="font-editorial text-2xl font-semibold text-[var(--elly-text)]">
                  Arquivos gerais da história
                </h2>
                <p className="text-xs text-[var(--elly-muted)]">
                  Documentos de referência, regras do mundo e anexos lidos continuamente nesta sessão.
                </p>
              </div>
              <button
                type="button"
                aria-label="Fechar arquivos"
                onClick={() => setActiveDrawer(null)}
                className="flex h-10 w-10 items-center justify-center rounded-xl text-[var(--elly-muted)] hover:bg-white/10"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <GeneralFilesPicker
              title="Arquivos vinculados a esta sessão"
              subtitle="Adicione novos arquivos ou importe da sua biblioteca de arquivos gerais da conta."
              files={story.generalFiles || []}
              accountFiles={accountFiles}
              onChange={(nextFiles) =>
                patchStory((latest) => ({ ...latest, generalFiles: nextFiles }))
              }
              onSaveToAccount={onSaveGeneralFile}
            />
          </div>
        </div>
      )}

      {/* DRAWER: AI PROVIDER & MODEL PER STORY */}
      {activeDrawer === 'ai' && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/75 backdrop-blur-sm">
          <div className="elly-card w-full max-w-2xl h-full overflow-y-auto p-6 pt-[max(1.5rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))] space-y-5">
            <div className="flex items-center justify-between gap-3">
              <h2 className="font-editorial text-2xl font-semibold text-[var(--elly-text)]">
                Chave de IA desta história
              </h2>
              <button
                type="button"
                aria-label="Fechar configurações de IA"
                onClick={() => setActiveDrawer(null)}
                className="flex h-10 w-10 items-center justify-center rounded-xl text-[var(--elly-muted)] hover:bg-white/10"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <AiSettingsPanel
              selectedProvider={story.provider}
              selectedModel={story.model}
              useDefaultGeminiKey={story.useDefaultKey}
              onSelectProviderModel={(provider, model, useDefaultKey) =>
                patchStory((latest) => ({ ...latest, provider, model, useDefaultKey }))
              }
              onToast={onToast}
            />
          </div>
        </div>
      )}

      {/* MODAL: COMMANDS (/menucomandos) */}
      {showCommandsModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
          <div className="elly-card w-full max-w-lg rounded-2xl p-6 space-y-4 max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="font-editorial text-2xl font-semibold text-white">
                Comandos da ELLY.ia
              </h3>
              <button
                type="button"
                aria-label="Fechar comandos"
                onClick={() => setShowCommandsModal(false)}
                className="flex h-9 w-9 items-center justify-center rounded-xl text-[var(--elly-muted)] hover:bg-white/10"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="divide-y divide-[var(--elly-border)]">
              {SLASH_COMMANDS.map((cmd) => (
                <button
                  key={cmd.command}
                  type="button"
                  onClick={() => {
                    setShowCommandsModal(false);
                    if (
                      cmd.command.includes('texto') ||
                      cmd.command.includes('3')
                    ) {
                      setInput(cmd.command.split(' ')[0] + ' ');
                    } else {
                      handleSlashCommand(cmd.command);
                    }
                  }}
                  className="w-full py-2.5 flex items-center justify-between gap-4 text-left hover:bg-white/5 px-2 rounded-lg transition-colors"
                >
                  <span className="font-mono-tabular text-xs font-medium text-purple-300 shrink-0">
                    {cmd.command}
                  </span>
                  <span className="text-xs text-[var(--elly-muted)] text-right">
                    {cmd.description}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* MODAL: PERSONALIZAÇÃO */}
      {showPersonalizeModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
          <div className="elly-card w-full max-w-md rounded-2xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold text-white flex items-center gap-2">
                <Sliders className="h-4 w-4 text-purple-400" />
                Personalização
              </h3>
              <button
                type="button"
                aria-label="Fechar personalização"
                onClick={() => setShowPersonalizeModal(false)}
                className="flex h-9 w-9 items-center justify-center rounded-xl text-[var(--elly-muted)] hover:bg-white/10"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--elly-muted)] mb-1">
                Modo desta conversa
              </label>
              <select
                value={persMode}
                onChange={(e) => setPersMode(e.target.value as ChatPersonalizationMode)}
                className="w-full min-h-[42px] rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] px-3 text-sm text-[var(--elly-text)]"
              >
                {CHAT_PERSONALIZATION_MODES.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--elly-muted)] mb-1">
                Como a ELLY.ia deve agir nesta conversa?
              </label>
              <textarea
                rows={3}
                value={persInstruction}
                onChange={(e) => setPersInstruction(e.target.value)}
                placeholder="Ex.: Seja minha parceira de roteiro e aponte furos de continuidade."
                className="w-full rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] p-3 text-sm text-[var(--elly-text)]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--elly-muted)] mb-1">
                Adicionar à memória deste chat (lore, personagens, sua OC)
              </label>
              <textarea
                rows={2}
                value={persChatMem}
                onChange={(e) => setPersChatMem(e.target.value)}
                placeholder="Digite uma informação permanente e clique em Salvar. Ela aparecerá em Memória > Notas & Resumo IA."
                className="w-full rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] p-3 text-sm text-[var(--elly-text)]"
              />
              <p className="mt-1 text-[11px] text-[var(--elly-muted)]">
                {story.memories.length} registro(s) já salvo(s) nesta história.
              </p>
            </div>

            <button
              type="button"
              onClick={async () => {
                const memToAdd = persChatMem.trim();
                const savedStory = await patchStory((latest) => ({
                  ...latest,
                  chatMode: persMode,
                  chatCustomInstruction: persInstruction.trim(),
                  memories: memToAdd
                    ? [
                        ...(latest.memories || []),
                        {
                          id: `mem-${Date.now()}`,
                          category: 'geral' as const,
                          content: memToAdd,
                          createdAt: Date.now(),
                        },
                      ]
                    : latest.memories || [],
                }));
                if (memToAdd) {
                  await syncLegacyMemoryTo4D(savedStory.id, memToAdd, 'geral');
                }
                setPersChatMem('');
                setShowPersonalizeModal(false);
                if (memToAdd) {
                  setMemoryViewTab('legacy');
                  setActiveDrawer('memory');
                  onToast(
                    `Memória salva nesta história. ${savedStory.memories.length} registro(s) agora estão em “Notas & Resumo IA”.`,
                  );
                } else {
                  onToast('Personalização aplicada.');
                }
              }}
              className="elly-btn-primary w-full min-h-[44px] rounded-xl text-sm font-semibold"
            >
              Salvar
            </button>
          </div>
        </div>
      )}

      {/* QUICK MODAL: CRIAR / EDITAR PERSONAGEM SECUNDÁRIO (SOMENTE NESTA HISTÓRIA) */}
      {editingSecondary && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
          <div className="elly-card w-full max-w-lg rounded-2xl p-6 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="font-editorial text-xl font-semibold text-white">
                  {editingSecondary === 'new'
                    ? 'Criar personagem secundário'
                    : `Editar secundário: ${editingSecondary.name}`}
                </h3>
                <p className="text-[11px] text-[var(--elly-muted)] mt-0.5">
                  Vinculado apenas a esta história (não vai para a biblioteca global automaticamente). Nomes iguais a pessoas reais são tratados como fictícios.
                </p>
              </div>
              <button
                type="button"
                aria-label="Fechar personagem secundário"
                onClick={() => setEditingSecondary(null)}
                className="flex h-9 w-9 items-center justify-center rounded-xl text-[var(--elly-muted)] hover:bg-white/10"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-[var(--elly-muted)] mb-1">
                  Nome *
                </label>
                <input
                  type="text"
                  required
                  value={secName}
                  onChange={(e) => setSecName(e.target.value)}
                  placeholder="Ex: Marcos, Recepcionista Clara, Guarda Park..."
                  className="w-full min-h-[42px] rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] px-3 text-base sm:text-sm text-[var(--elly-text)]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--elly-muted)] mb-1">
                  Personalidade *
                </label>
                <textarea
                  rows={2}
                  required
                  value={secPersonality}
                  onChange={(e) => setSecPersonality(e.target.value)}
                  placeholder="Ex: Discreto, observador, educado mas desconfiado de desconhecidos."
                  className="w-full rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] p-3 text-base sm:text-sm text-[var(--elly-text)]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[var(--elly-muted)] mb-1">
                    Função na história (opcional)
                  </label>
                  <input
                    type="text"
                    list="secondary-roles-list"
                    value={secRole}
                    onChange={(e) => setSecRole(e.target.value)}
                    placeholder="Assistente, Segurança, Motorista..."
                    className="w-full min-h-[40px] rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] px-3 text-base sm:text-xs text-[var(--elly-text)]"
                  />
                  <datalist id="secondary-roles-list">
                    <option value="Assistente" />
                    <option value="Segurança" />
                    <option value="Motorista" />
                    <option value="Secretário(a)" />
                    <option value="Médico(a)" />
                    <option value="Professor(a)" />
                    <option value="Vizinho(a)" />
                    <option value="Colega de trabalho" />
                    <option value="Funcionário(a)" />
                    <option value="Garçom / Garçonete" />
                    <option value="Membro da equipe" />
                    <option value="Amigo ou conhecido" />
                    <option value="Outros personagens necessários para a cena" />
                  </datalist>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[var(--elly-muted)] mb-1">
                    Relação com os principais (opcional)
                  </label>
                  <input
                    type="text"
                    value={secRelationToMains}
                    onChange={(e) => setSecRelationToMains(e.target.value)}
                    placeholder="Ex: Chefe da segurança, amigo antigo..."
                    className="w-full min-h-[40px] rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] px-3 text-base sm:text-xs text-[var(--elly-text)]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--elly-muted)] mb-1">
                  Cor de identificação (opcional)
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  {CHARACTER_COLOR_PALETTE.slice(0, 6).map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => setSecColor(hex)}
                      className={`h-7 w-7 rounded-full border-2 ${
                        secColor === hex ? 'border-white scale-110' : 'border-transparent opacity-80'
                      }`}
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                  <input
                    type="color"
                    value={secColor}
                    onChange={(e) => setSecColor(e.target.value)}
                    className="h-7 w-9 cursor-pointer bg-transparent border-0"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--elly-muted)] mb-1">
                  Instrução curta de interpretação (opcional)
                </label>
                <input
                  type="text"
                  value={secInstruction}
                  onChange={(e) => setSecInstruction(e.target.value)}
                  placeholder="Ex: Fala de forma formal e só entra na cena quando chamado."
                  className="w-full min-h-[40px] rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] px-3 text-base sm:text-xs text-[var(--elly-text)]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--elly-muted)] mb-1">
                  Tags específicas (opcional, separadas por vírgula)
                </label>
                <input
                  type="text"
                  value={secTagsText}
                  onChange={(e) => setSecTagsText(e.target.value)}
                  placeholder="Ex: Leal, Tensão, Aliado"
                  className="w-full min-h-[40px] rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] px-3 text-base sm:text-xs text-[var(--elly-text)]"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingSecondary(null)}
                className="min-h-[40px] rounded-xl border border-[var(--elly-border)] px-4 text-xs text-[var(--elly-muted)]"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={!secName.trim() || !secPersonality.trim()}
                onClick={async () => {
                  const now = Date.now();
                  const existing = editingSecondary === 'new' ? undefined : editingSecondary;
                  const parsedTags = secTagsText
                    .split(',')
                    .map((s) => s.trim())
                    .filter(Boolean)
                    .map((tName, idx) => ({
                      id: `sec-tag-${now}-${idx}`,
                      name: tName,
                      instruction: `Aplicar "${tName}" à interpretação de ${secName.trim()}.`,
                      active: true,
                      order: idx,
                    }));

                  const secondaryChar: Character = existing
                    ? {
                        ...existing,
                        name: secName.trim(),
                        personality: secPersonality.trim(),
                        storyRole: secRole.trim(),
                        relationToMains: secRelationToMains.trim(),
                        relationships: secRelationToMains.trim(),
                        color: secColor,
                        exclusiveInstructions: secInstruction.trim(),
                        tags: parsedTags.length > 0 ? parsedTags : existing.tags,
                        updatedAt: now,
                      }
                    : {
                        id: `char-sec-${now}-${Math.random().toString(36).slice(2, 6)}`,
                        name: secName.trim(),
                        age: '',
                        universe: story.universe || 'História atual',
                        category: 'OC',
                        favorite: false,
                        nickname: '',
                        characteristics: secRole.trim() || 'Personagem secundário de apoio',
                        personality: secPersonality.trim(),
                        physicalDescription: '',
                        behaviors: '',
                        history: '',
                        abilities: '',
                        limits: '',
                        relationships: secRelationToMains.trim(),
                        secrets: '',
                        speechStyle: '',
                        likes: '',
                        dislikes: '',
                        additionalInfo:
                          'Personagem secundário criado somente nesta história (tratado como fictício).',
                        relevantConditions: '',
                        vicesAndHabits: '',
                        objectivesAndMotivations: '',
                        customPrompt: '',
                        exclusiveInstructions: secInstruction.trim(),
                        color: secColor,
                        tags: parsedTags,
                        attachments: [],
                        controlMode: 'ai',
                        narrativeRole: 'secondary',
                        isSecondary: true,
                        storyRole: secRole.trim(),
                        relationToMains: secRelationToMains.trim(),
                        archived: false,
                        savedInGlobalLibrary: false,
                        updatedAt: now,
                      };

                  const existsInStory = storyRef.current.characters.some((c) => c.id === secondaryChar.id);
                  await patchStory((latest) => {
                    const exists = latest.characters.some((c) => c.id === secondaryChar.id);
                    const nextChars = exists
                      ? latest.characters.map((c) => (c.id === secondaryChar.id ? secondaryChar : c))
                      : [...latest.characters, secondaryChar];
                    return {
                      ...latest,
                      characters: normalizeMainNarratorPriorities(nextChars, latest.userCharacter),
                    };
                  });
                  setEditingSecondary(null);
                  onToast(
                    existsInStory
                      ? `Personagem secundário "${secondaryChar.name}" atualizado nesta história.`
                      : `Personagem secundário "${secondaryChar.name}" criado apenas nesta história.`,
                  );
                }}
                className="elly-btn-primary min-h-[40px] rounded-xl px-5 text-xs font-semibold disabled:opacity-40"
              >
                Salvar personagem secundário
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: CRIAR PERSONAGENS RELACIONADOS DENTRO DA HISTÓRIA */}
      {relatedPickerSourceChar && (
        <div className="fixed inset-0 z-[65] flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
          <div className="elly-card w-full max-w-xl max-h-[88vh] flex flex-col rounded-2xl p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="font-editorial text-xl font-semibold text-white">
                  Criar personagens relacionados a {relatedPickerSourceChar.name}
                </h3>
                <p className="text-[11px] text-[var(--elly-muted)] mt-0.5">
                  Confirme ou edite antes de inserir nesta história. Pessoas não públicas permanecem como ficha fictícia editável (“A definir”).
                </p>
              </div>
              <button
                type="button"
                aria-label="Fechar relacionados da história"
                onClick={() => setRelatedPickerSourceChar(null)}
                className="flex h-9 w-9 items-center justify-center rounded-xl text-[var(--elly-muted)] hover:bg-white/10"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setStoryRelatedDetailMode('full_sheet')}
                className={`rounded-xl border p-2.5 text-left text-xs ${
                  storyRelatedDetailMode === 'full_sheet'
                    ? 'border-purple-500 bg-purple-600/20 text-white'
                    : 'border-[var(--elly-border)] bg-[var(--elly-bg)] text-[var(--elly-muted)]'
                }`}
              >
                <p className="font-semibold">Criar ficha completa para cada pessoa pública selecionada</p>
              </button>
              <button
                type="button"
                onClick={() => setStoryRelatedDetailMode('relation_only')}
                className={`rounded-xl border p-2.5 text-left text-xs ${
                  storyRelatedDetailMode === 'relation_only'
                    ? 'border-purple-500 bg-purple-600/20 text-white'
                    : 'border-[var(--elly-border)] bg-[var(--elly-bg)] text-[var(--elly-muted)]'
                }`}
              >
                <p className="font-semibold">Criar apenas a relação, sem ficha detalhada</p>
              </button>
            </div>

            <div className="flex-1 overflow-y-auto space-y-2.5 pr-1">
              {storyRelatedDrafts.map((rd) => (
                <div
                  key={rd.id}
                  className="rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] p-3 space-y-2"
                >
                  <label className="flex items-start gap-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={rd.selected}
                      onChange={(e) =>
                        setStoryRelatedDrafts((prev) =>
                          prev.map((x) => (x.id === rd.id ? { ...x, selected: e.target.checked } : x)),
                        )
                      }
                      className="h-4 w-4 mt-0.5 accent-purple-500 shrink-0"
                    />
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <p className="text-xs font-semibold text-white">
                        {rd.name} <span className="text-purple-300 font-normal">· {rd.relation}</span>
                      </p>
                      <p className="text-[11px] text-[var(--elly-muted)]">
                        {rd.isPublicFigure
                          ? 'Pessoa pública — pode gerar ficha pública com fontes'
                          : 'Pessoa não pública — ficha fictícia editável (demais campos: A definir)'}
                      </p>
                      {rd.sourceTitle && (
                        <p className="text-[10px] text-sky-300">Fonte: {rd.sourceTitle}</p>
                      )}
                    </div>
                  </label>
                  {rd.selected && storyRelatedDetailMode === 'full_sheet' && (
                    <input
                      type="text"
                      value={rd.personality}
                      onChange={(e) =>
                        setStoryRelatedDrafts((prev) =>
                          prev.map((x) => (x.id === rd.id ? { ...x, personality: e.target.value } : x)),
                        )
                      }
                      placeholder={rd.isPublicFigure ? 'Personalidade na ficção (opcional)' : 'Personalidade fictícia (ou "A definir")'}
                      className="w-full min-h-[36px] rounded-lg border border-[var(--elly-border)] bg-[var(--elly-surface)] px-2.5 text-base sm:text-xs text-white"
                    />
                  )}
                </div>
              ))}
            </div>

            <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-[var(--elly-border)]">
              <button
                type="button"
                onClick={() => setRelatedPickerSourceChar(null)}
                className="min-h-[40px] rounded-xl border border-[var(--elly-border)] px-4 text-xs text-[var(--elly-muted)]"
              >
                Não adicionar
              </button>
              <button
                type="button"
                disabled={creatingStoryRelated || storyRelatedDrafts.every((d) => !d.selected)}
                onClick={async () => {
                  const chosen = storyRelatedDrafts.filter((d) => d.selected && d.name.trim());
                  if (chosen.length === 0) return;
                  setCreatingStoryRelated(true);
                  try {
                    if (storyRelatedDetailMode === 'relation_only') {
                      const summary = chosen.map((d) => `${d.name} (${d.relation})`).join('; ');
                      await patchStory((latest) => ({
                        ...latest,
                        characters: latest.characters.map((sc) =>
                          sc.id === relatedPickerSourceChar.id
                            ? {
                                ...sc,
                                relationships: [sc.relationships, `Relações confirmadas: ${summary}`]
                                  .filter(Boolean)
                                  .join('\n'),
                                updatedAt: Date.now(),
                              }
                            : sc,
                        ),
                      }));
                      setRelatedPickerSourceChar(null);
                      onToast(`${chosen.length} relação(ões) adicionada(s) a ${relatedPickerSourceChar.name}.`);
                      return;
                    }

                    const newChars: Character[] = [];
                    const currentCharsSnapshot = storyRef.current.characters;
                    for (let i = 0; i < chosen.length; i++) {
                      const item = chosen[i];
                      if (
                        currentCharsSnapshot.some(
                          (sc) => sc.name.toLowerCase() === item.name.toLowerCase(),
                        )
                      ) {
                        continue;
                      }
                      let relPub: PublicFigureProfile | undefined;
                      if (item.isPublicFigure) {
                        try {
                          const resp = await api.getCelebrityProfile({
                            q: item.name,
                            title: item.name,
                            qid: item.qid,
                          });
                          relPub = resp.profile;
                        } catch {
                          relPub = undefined;
                        }
                      }
                      const fic = {
                        ...createEmptyFictionalInput(relPub, item.isPublicFigure),
                        name: item.name,
                        personality: item.personality.trim() || (item.isPublicFigure ? relPub?.publicBehavior || '' : 'A definir'),
                        narrativeRole: item.relation,
                        relationships: `${item.relation} de ${relatedPickerSourceChar.name}`,
                        storyUniverse: storyRef.current.universe || (item.isPublicFigure ? 'Ficção com referência pública' : 'A definir'),
                      };
                      const dos = buildCompleteDossier({
                        usesRealName: item.isPublicFigure,
                        usageMode: item.isPublicFigure ? 'fictional_inspired' : 'original_reference',
                        publicProfile: relPub,
                        fictional: fic,
                      });
                      const built = compileDeveloperToCharacter({
                        usesRealName: item.isPublicFigure,
                        usageMode: item.isPublicFigure ? 'fictional_inspired' : 'original_reference',
                        publicProfile: relPub,
                        fictional: fic,
                        dossier: dos,
                        color:
                          CHARACTER_COLOR_PALETTE[
                            (currentCharsSnapshot.length + i + 1) % CHARACTER_COLOR_PALETTE.length
                          ],
                        controlMode: 'ai',
                      });
                      newChars.push({
                        ...built,
                        isSecondary: true,
                        storyRole: item.relation,
                        relationToMains: `${item.relation} de ${relatedPickerSourceChar.name}`,
                        savedInGlobalLibrary: false,
                        updatedAt: Date.now(),
                      });
                    }
                    if (newChars.length > 0) {
                      await patchStory((latest) => ({
                        ...latest,
                        characters: [...latest.characters, ...newChars],
                      }));
                      onToast(`${newChars.length} personagem(ns) relacionado(s) adicionado(s) a esta história.`);
                    } else {
                      onToast('Os personagens selecionados já estão nesta história.');
                    }
                    setRelatedPickerSourceChar(null);
                  } finally {
                    setCreatingStoryRelated(false);
                  }
                }}
                className="elly-btn-primary min-h-[40px] rounded-xl px-5 text-xs font-semibold disabled:opacity-50"
              >
                {creatingStoryRelated ? 'Criando...' : 'Confirmar e adicionar à história'}
              </button>
            </div>
          </div>
        </div>
      )}

      {narrationSettingsCharacter && (
        <CharacterNarrationSettingsModal
          character={narrationSettingsCharacter}
          onCancel={() => setNarrationSettingsCharacterId(null)}
          onSave={async (settings) => {
            await patchStory((latest) => ({
              ...latest,
              characters: latest.characters.map((character) =>
                character.id === narrationSettingsCharacter.id
                  ? { ...character, ...settings, updatedAt: Date.now() }
                  : character,
              ),
            }));
            setNarrationSettingsCharacterId(null);
            onToast(`Configurações narrativas de "${narrationSettingsCharacter.name}" salvas.`);
          }}
        />
      )}

      {/* INLINE CHARACTER EDITOR MODAL */}
      {editingCharacter && (
        <CharacterEditorModal
          initialCharacter={editingCharacter === 'new' ? undefined : editingCharacter}
          onCancel={() => setEditingCharacter(null)}
          onSave={async (savedChar) => {
            const now = Date.now();
            const isNewChar = editingCharacter === 'new';
            const storyClone: Character = {
              ...cloneCharacterForStory(savedChar),
              updatedAt: now,
            };
            await patchStory((latest) => {
              const existsInStory = latest.characters.some((c) => c.id === storyClone.id);
              const existingChar = latest.characters.find((c) => c.id === storyClone.id);
              const mergedChar: Character = existingChar
                ? {
                    ...storyClone,
                    narrativeRole: storyClone.narrativeRole ?? existingChar.narrativeRole,
                    narratorPriority: storyClone.narratorPriority ?? existingChar.narratorPriority,
                    updatedAt: now,
                  }
                : storyClone;
              const nextChars = existsInStory
                ? latest.characters.map((c) => (c.id === mergedChar.id ? mergedChar : c))
                : [...latest.characters, mergedChar];
              return {
                ...latest,
                characters: normalizeMainNarratorPriorities(nextChars, latest.userCharacter),
              };
            });
            onToast(
              isNewChar
                ? `Personagem "${savedChar.name}" criado exclusivamente nesta história.`
                : `"${savedChar.name}" atualizado apenas nesta história (outras histórias permanecem isoladas).`,
            );
            setEditingCharacter(null);
          }}
        />
      )}
    </div>
  );
};
