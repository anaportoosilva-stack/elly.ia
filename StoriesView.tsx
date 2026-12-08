import React, { useMemo, useState } from 'react';
import {
  Archive,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Clapperboard,
  Copy,
  FolderOpen,
  MessageSquare,
  PenLine,
  Plus,
  Search,
  ShieldAlert,
  Sparkles,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { DEFAULT_STORY_TAGS, WRITING_TEMPLATES } from '../data/presets';
import { api } from '../services/api';
import { AttachmentItem, Character, GeneralFileItem, Story, UserProfile } from '../types/elly';
import { cloneCharacterForStory } from '../utils/characterDeveloper';
import { composeDirectBriefingPrompt } from '../utils/promptBuilder';
import { CharacterEditorModal } from './CharacterEditorModal';
import { GeneralFilesPicker } from './GeneralFilesManager';
import { StoryFormModal } from './StoryFormModal';

interface StoriesViewProps {
  stories: Story[];
  characters: Character[];
  accountFiles: GeneralFileItem[];
  profile: UserProfile;
  initialSubTab?: string;
  onSaveStory: (story: Story) => Promise<void>;
  onDeleteStory: (id: string) => Promise<void>;
  onDuplicateStory: (storyId: string, title?: string) => Promise<void>;
  onSaveCharacter: (char: Character) => Promise<void>;
  onOpenStory: (story: Story) => void;
  onOpenSimplifiedStory: () => void;
  onOpenGeneralFiles: () => void;
  onOpenTrash?: () => void;
  onSaveGeneralFile: (file: GeneralFileItem) => Promise<void>;
  onUpdateProfile: (profile: UserProfile) => Promise<void>;
  onToast: (msg: string) => void;
}

export const StoriesView: React.FC<StoriesViewProps> = ({
  stories,
  characters,
  accountFiles,
  profile,
  initialSubTab,
  onSaveStory,
  onDeleteStory,
  onDuplicateStory,
  onSaveCharacter,
  onOpenStory,
  onOpenSimplifiedStory,
  onOpenGeneralFiles,
  onOpenTrash,
  onSaveGeneralFile,
  onUpdateProfile,
  onToast,
}) => {
  const [subTab, setSubTab] = useState<'minhas' | 'modelos' | 'cinema' | 'conversas' | 'direta'>(
    (initialSubTab as 'minhas' | 'modelos' | 'cinema' | 'conversas' | 'direta') || 'minhas',
  );
  const [search, setSearch] = useState('');
  const [showArchived, setShowArchived] = useState(false);
  const [filterAdult20, setFilterAdult20] = useState(false);
  const [showAgeModal, setShowAgeModal] = useState(false);
  const [showStoryForm, setShowStoryForm] = useState(false);
  const [templateDraft, setTemplateDraft] = useState<Partial<Story> | undefined>(undefined);
  const [duplicateTarget, setDuplicateTarget] = useState<Story | null>(null);
  const [duplicateTitle, setDuplicateTitle] = useState('');
  const [duplicating, setDuplicating] = useState(false);

  // Cinema form state
  const [showCinemaForm, setShowCinemaForm] = useState(false);
  const [cinemaName, setCinemaName] = useState('');
  const [cinemaImportId, setCinemaImportId] = useState('');
  const [cinemaContent, setCinemaContent] = useState('');
  const [cinemaChunkSize, setCinemaChunkSize] = useState<'curto' | 'medio' | 'longo'>('medio');
  const [cinemaObservers, setCinemaObservers] = useState<string[]>([]);
  const [cinemaGeneralHistory, setCinemaGeneralHistory] = useState('');

  // Conversa modal state
  const [showConversaModal, setShowConversaModal] = useState(false);
  const [conversaName, setConversaName] = useState('');
  const [conversaStyle, setConversaStyle] = useState<'casual' | 'rpg_turnos'>('casual');
  const [conversaCharIds, setConversaCharIds] = useState<string[]>([]);
  const [conversaGeneralHistory, setConversaGeneralHistory] = useState('');

  // História direta state
  const [directTitle, setDirectTitle] = useState('');
  const [directCharIds, setDirectCharIds] = useState<string[]>([]);
  const [directGeneralHistory, setDirectGeneralHistory] = useState('');
  const [inlineCharModal, setInlineCharModal] = useState<
    null | { target: 'direta' | 'cinema' | 'conversa'; char: 'new' | Character }
  >(null);
  const [briefing, setBriefing] = useState('');
  const [briefingAttachments, setBriefingAttachments] = useState<AttachmentItem[]>([]);
  const [briefingLoading, setBriefingLoading] = useState(false);
  const [briefingError, setBriefingError] = useState('');

  const directSelectedChars = useMemo(
    () => characters.filter((c) => directCharIds.includes(c.id)),
    [characters, directCharIds],
  );
  const cinemaSelectedChars = useMemo(
    () => characters.filter((c) => cinemaObservers.includes(c.id)),
    [characters, cinemaObservers],
  );
  const conversaSelectedChars = useMemo(
    () => characters.filter((c) => conversaCharIds.includes(c.id)),
    [characters, conversaCharIds],
  );

  const regularStories = useMemo(() => {
    return stories.filter((s) => {
      if (s.kind === 'fale_comigo' || s.kind === 'cinema' || s.kind === 'conversa') return false;
      if (s.archived !== showArchived) return false;
      if (filterAdult20 && !s.isAdult20) return false;
      if (!search.trim()) return true;
      const q = search.toLowerCase();
      return (
        s.title.toLowerCase().includes(q) ||
        s.universe.toLowerCase().includes(q) ||
        s.folder.toLowerCase().includes(q)
      );
    });
  }, [stories, showArchived, filterAdult20, search]);

  const cinemaSessions = useMemo(
    () => stories.filter((s) => s.kind === 'cinema' && !s.archived),
    [stories],
  );

  const conversasList = useMemo(
    () => stories.filter((s) => s.kind === 'conversa' && !s.archived),
    [stories],
  );

  const handleToggleAdult20Filter = () => {
    if (!filterAdult20 && !profile.ageVerified20) {
      setShowAgeModal(true);
      return;
    }
    setFilterAdult20((v) => !v);
  };

  const handleConfirmAge20 = async () => {
    await onUpdateProfile({ ...profile, ageVerified20: true, allowAdult20Content: true });
    setShowAgeModal(false);
    setFilterAdult20(true);
    onToast('Área +20 liberada na sua conta.');
  };

  const handleConfirmDuplicate = async () => {
    if (!duplicateTarget || duplicating) return;
    setDuplicating(true);
    try {
      await onDuplicateStory(duplicateTarget.id, duplicateTitle.trim() || undefined);
      setDuplicateTarget(null);
      setDuplicateTitle('');
    } catch (error) {
      onToast(error instanceof Error ? error.message : 'Não foi possível duplicar a história.');
    } finally {
      setDuplicating(false);
    }
  };

  const handleCreateCinema = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cinemaName.trim() || !cinemaContent.trim()) {
      onToast('Informe o nome da sessão e o conteúdo exibido.');
      return;
    }
    const now = Date.now();
    const observers = characters
      .filter((c) => cinemaObservers.includes(c.id))
      .map(cloneCharacterForStory);
    const session: Story = {
      id: `cinema-${now}-${Math.random().toString(36).slice(2, 6)}`,
      kind: 'cinema',
      title: cinemaName.trim(),
      universe: 'Cinema ELLY.ia',
      folder: 'Cinema',
      synopsis: 'Sessão de observação sem alterar o canon original.',
      writingMode: 'Narrador',
      canonSystem: 'Canon preservado (observação)',
      startingPoint: '',
      generalStoryConnections: cinemaGeneralHistory.trim(),
      userCharacter: profile.callName || 'Autora',
      permanentInstructions:
        'Os observadores assistem ao trecho exibido e reagem mantendo personalidade, memórias e relações sem alterar o canon original.',
      essentialRules: 'Não alterar a linha temporal original dos personagens.',
      responseSize: 'media',
      perspective: 'terceira',
      narrativeStyle: 'Reações em sala de cinema com diálogos expressivos',
      intensity: 2,
      creativeFreedom: 'madura',
      isAdult20: false,
      contentWarnings: '',
      provider: profile.defaultProvider,
      model: profile.defaultModel,
      useDefaultKey: false,
      creativity: 0.85,
      maxTokensLimit: 0,
      detailLevel: 'equilibrado',
      narratorColor: '#C084FC',
      thoughtColor: '#D8CCF0',
      tags: [],
      characters: observers,
      memories: [],
      generalFiles: accountFiles.filter((f) => f.defaultActive),
      messages: [
        {
          id: `msg-${now}`,
          role: 'assistant',
          content: `Narrador: A sala do Cinema ELLY.ia acende sua tela. ${observers.length > 0 ? observers.map((o) => o.name).join(', ') + ' acomodam-se para assistir.' : 'A sessão está pronta.'}\n\n[Trecho exibido]:\n${cinemaContent.trim()}`,
          variations: [
            `Narrador: A sala do Cinema ELLY.ia acende sua tela. ${observers.length > 0 ? observers.map((o) => o.name).join(', ') + ' acomodam-se para assistir.' : 'A sessão está pronta.'}\n\n[Trecho exibido]:\n${cinemaContent.trim()}`,
          ],
          activeVariationIndex: 0,
          createdAt: now,
        },
      ],
      chatMode: 'geral',
      chatCustomInstruction: '',
      chatAmigo: false,
      cinemaContent: cinemaContent.trim(),
      cinemaChunkSize,
      archived: false,
      favorite: false,
      createdAt: now,
      updatedAt: now,
    };
    await onSaveStory(session);
    setShowCinemaForm(false);
    setCinemaName('');
    setCinemaContent('');
    setCinemaObservers([]);
    setCinemaGeneralHistory('');
    onOpenStory(session);
  };

  const handleCreateConversa = async (e: React.FormEvent) => {
    e.preventDefault();
    const chosen = characters
      .filter((c) => conversaCharIds.includes(c.id))
      .map(cloneCharacterForStory);
    const autoName =
      conversaName.trim() ||
      (chosen.length > 0 ? chosen.map((c) => c.name).join(', ') : 'Nova conversa');
    const now = Date.now();
    const conv: Story = {
      id: `conv-${now}-${Math.random().toString(36).slice(2, 6)}`,
      kind: 'conversa',
      title: autoName,
      universe: chosen[0]?.universe || 'Conversa privada',
      folder: 'Conversas',
      synopsis:
        conversaStyle === 'rpg_turnos'
          ? 'RPG por turnos em conversa privada.'
          : 'Conversa casual mantendo personalidade e memória.',
      writingMode: conversaStyle === 'rpg_turnos' ? 'RPG' : 'Realismo',
      canonSystem: 'Canon original',
      startingPoint: '',
      generalStoryConnections: conversaGeneralHistory.trim(),
      userCharacter: profile.callName || 'Você',
      permanentInstructions: '',
      essentialRules: 'Manter voz própria e memória de cada personagem.',
      responseSize: 'curta',
      perspective: 'primeira',
      narrativeStyle: conversaStyle === 'rpg_turnos' ? 'Turnos de RPG' : 'Conversa natural e imediata',
      intensity: 2,
      creativeFreedom: 'padrao',
      isAdult20: false,
      contentWarnings: '',
      provider: profile.defaultProvider,
      model: profile.defaultModel,
      useDefaultKey: false,
      creativity: 0.85,
      maxTokensLimit: 0,
      detailLevel: 'equilibrado',
      narratorColor: '#C084FC',
      thoughtColor: '#D8CCF0',
      tags: [],
      characters: chosen,
      memories: [],
      generalFiles: accountFiles.filter((f) => f.defaultActive),
      messages: [],
      chatMode: 'geral',
      chatCustomInstruction: '',
      chatAmigo: false,
      conversaStyle,
      archived: false,
      favorite: false,
      createdAt: now,
      updatedAt: now,
    };
    await onSaveStory(conv);
    setShowConversaModal(false);
    setConversaName('');
    setConversaCharIds([]);
    setConversaGeneralHistory('');
    onOpenStory(conv);
  };

  const handleStartDirectStory = async () => {
    if (!briefing.trim() && !directGeneralHistory.trim()) {
      setBriefingError(
        'Preencha a história geral (como os personagens estão interligados) ou escreva o briefing inicial.',
      );
      return;
    }
    setBriefingLoading(true);
    setBriefingError('');
    try {
      const combinedGeneralFiles = [
        ...briefingAttachments,
        ...accountFiles.filter(
          (f) => f.defaultActive && !briefingAttachments.some((b) => b.id === f.id),
        ),
      ];
      const composedPrompt = composeDirectBriefingPrompt({
        title: directTitle,
        generalHistory: directGeneralHistory,
        briefing,
        characters: directSelectedChars,
      });

      const res = await api.analyzeBriefing({
        briefing: composedPrompt,
        attachments: combinedGeneralFiles,
        provider: profile.defaultProvider,
        model: profile.defaultModel,
        useDefaultKey: false,
      });

      const now = Date.now();
      const titleSource = directTitle.trim() || directGeneralHistory.trim() || briefing.trim();
      const resolvedTitle =
        titleSource
          .split('\n')[0]
          .replace(/^#+\s*/, '')
          .slice(0, 56) || 'História Direta';

      const initialMemories = [];
      if (directGeneralHistory.trim()) {
        initialMemories.push({
          id: `mem-gh-${now}`,
          category: 'relacao' as const,
          content: `História geral & interligação inicial: ${directGeneralHistory.trim()}`,
          createdAt: now,
        });
      }
      if (briefing.trim()) {
        initialMemories.push({
          id: `mem-br-${now + 1}`,
          category: 'geral' as const,
          content: `Briefing inicial: ${briefing.trim()}`,
          createdAt: now + 1,
        });
      }

      const directStory: Story = {
        id: `direta-${now}-${Math.random().toString(36).slice(2, 6)}`,
        kind: 'direta',
        title: resolvedTitle,
        universe: directSelectedChars[0]?.universe || 'Briefing Direto',
        folder: 'História Direta',
        synopsis: directGeneralHistory.trim() || briefing.trim(),
        writingMode: 'COSMOS',
        canonSystem: 'Definido no briefing e na história geral',
        startingPoint:
          directGeneralHistory.trim() || 'Início imediato via História Direta',
        generalStoryConnections: directGeneralHistory.trim(),
        userCharacter: profile.callName || 'Autora',
        permanentInstructions: [directGeneralHistory.trim(), briefing.trim()]
          .filter(Boolean)
          .join('\n\n'),
        essentialRules: 'Nunca controlar a personagem do usuário.',
        responseSize: profile.defaultResponseSize || 'longa',
        perspective: profile.preferredPerspective || 'terceira',
        narrativeStyle: profile.narrativeStyle || 'Cinematográfico',
        intensity: 2,
        creativeFreedom: 'madura',
        isAdult20: false,
        contentWarnings: '',
        provider: profile.defaultProvider,
        model: profile.defaultModel,
        useDefaultKey: false,
        creativity: 0.85,
        maxTokensLimit: 0,
        detailLevel: 'profundo',
        narratorColor: '#C084FC',
        thoughtColor: '#D8CCF0',
        tags: [],
        characters: directSelectedChars.map(cloneCharacterForStory),
        memories: initialMemories,
        generalFiles: combinedGeneralFiles,
        messages: [
          {
            id: `msg-u-${now}`,
            role: 'user',
            content: composedPrompt,
            attachments: combinedGeneralFiles,
            createdAt: now,
          },
          {
            id: `msg-a-${now + 1}`,
            role: 'assistant',
            content: res.text,
            variations: [res.text],
            activeVariationIndex: 0,
            createdAt: now + 1,
          },
        ],
        chatMode: 'geral',
        chatCustomInstruction: '',
        chatAmigo: false,
        archived: false,
        favorite: false,
        createdAt: now,
        updatedAt: now,
      };
      await onSaveStory(directStory);
      setDirectTitle('');
      setDirectCharIds([]);
      setDirectGeneralHistory('');
      setBriefing('');
      setBriefingAttachments([]);
      onOpenStory(directStory);
    } catch (err) {
      setBriefingError(
        err instanceof Error
          ? err.message
          : 'Erro ao iniciar história. Seus dados continuam salvos aqui.',
      );
    } finally {
      setBriefingLoading(false);
    }
  };

  const tabs: { id: typeof subTab; label: string }[] = [
    { id: 'minhas', label: 'Minhas histórias' },
    { id: 'modelos', label: 'Modelos de escrita' },
    { id: 'cinema', label: 'Cinema ELLY.ia' },
    { id: 'conversas', label: 'Conversas' },
    { id: 'direta', label: 'História direta' },
  ];

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 pb-24 lg:pb-10 space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-editorial text-3xl sm:text-4xl font-semibold text-[var(--elly-text)]">
            {subTab === 'modelos'
              ? 'Modelos de escrita'
              : subTab === 'cinema'
                ? 'Cinema ELLY.ia'
                : subTab === 'conversas'
                  ? 'Conversas'
                  : subTab === 'direta'
                    ? 'História direta'
                    : 'Histórias'}
          </h1>
          <p className="mt-1 text-sm text-[var(--elly-muted)]">
            {subTab === 'modelos'
              ? 'Um ponto de partida pronto — você ajusta tudo antes de começar.'
              : subTab === 'cinema'
                ? 'Seus personagens assistem a outras realidades e reagem — sem alterar o canon original.'
                : subTab === 'conversas'
                  ? 'Chats privados com um personagem ou grupos inteiros — conversa casual ou RPG por turnos.'
                  : subTab === 'direta'
                    ? 'Cole o briefing inteiro e a ELLY.ia começa a narrativa na mesma hora — sem etapas.'
                    : 'Fanfics, RPGs e universos originais — cada um com memória, regras, tags editáveis e personagens próprios.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onOpenSimplifiedStory}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-purple-500/45 bg-purple-600/15 px-4 py-2 text-xs font-semibold text-purple-100 hover:bg-purple-600/25 whitespace-nowrap shrink-0"
          >
            <Sparkles className="h-4 w-4 text-purple-300" />
            História simplificada
          </button>
          <button
            type="button"
            onClick={onOpenGeneralFiles}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[var(--elly-border)] bg-[var(--elly-surface)] px-4 py-2 text-xs font-semibold text-purple-200 hover:border-purple-500/60 whitespace-nowrap shrink-0"
          >
            <FolderOpen className="h-4 w-4 text-purple-400" />
            Arquivos gerais ({accountFiles.length})
          </button>
          {onOpenTrash && (
            <button
              type="button"
              onClick={onOpenTrash}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[var(--elly-border)] bg-[var(--elly-surface)] px-3.5 py-2 text-xs font-semibold text-[var(--elly-muted)] hover:text-white hover:border-purple-500/60 whitespace-nowrap shrink-0"
            >
              <Trash2 className="h-4 w-4 text-purple-400" />
              Lixeira
            </button>
          )}
          {subTab === 'cinema' ? (
            <button
              type="button"
              onClick={() => setShowCinemaForm(true)}
              className="elly-btn-primary inline-flex min-h-[44px] items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold whitespace-nowrap shrink-0"
            >
              <Plus className="h-4 w-4" />
              Nova sessão
            </button>
          ) : subTab === 'conversas' ? (
            <button
              type="button"
              onClick={() => setShowConversaModal(true)}
              className="elly-btn-primary inline-flex min-h-[44px] items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold whitespace-nowrap shrink-0"
            >
              <Plus className="h-4 w-4" />
              Nova conversa
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                setTemplateDraft(undefined);
                setShowStoryForm(true);
              }}
              className="elly-btn-primary inline-flex min-h-[44px] items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold whitespace-nowrap shrink-0"
            >
              <Plus className="h-4 w-4" />
              Nova história
            </button>
          )}
        </div>
      </div>

      {/* Sub-navigation Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setSubTab(t.id)}
            className={`min-h-[40px] rounded-xl px-4 py-1.5 text-xs font-medium border transition-colors whitespace-nowrap shrink-0 ${
              subTab === t.id
                ? 'border-purple-500 bg-purple-600/20 text-purple-200'
                : 'border-[var(--elly-border)] bg-[var(--elly-surface)] text-[var(--elly-muted)] hover:text-[var(--elly-text)]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* SUBTAB 1: MINHAS HISTÓRIAS */}
      {subTab === 'minhas' && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-purple-500/40 bg-[linear-gradient(135deg,rgba(147,51,234,0.18),rgba(21,17,31,0.95))] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3 min-w-0">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-purple-600/25 border border-purple-400/35 text-purple-200 shrink-0">
                <Sparkles className="h-5 w-5" />
              </span>
              <div className="min-w-0">
                <h2 className="text-sm font-semibold text-white">História simplificada</h2>
                <p className="text-xs text-[#D7CBEB]">
                  Envie PDFs, DOCX, TXT ou cole um prompt para extrair as 14 seções, fichas dos personagens e tags antes de iniciar o chat.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onOpenSimplifiedStory}
              className="elly-btn-primary inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold whitespace-nowrap shrink-0"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Criar história simplificada
            </button>
          </div>
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--elly-muted)]" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar por título, universo ou pasta"
                className="w-full min-h-[44px] rounded-xl border border-[var(--elly-border)] bg-[var(--elly-surface)] pl-10 pr-4 text-sm text-[var(--elly-text)] focus:border-purple-500 focus:outline-none"
              />
            </div>
            <button
              type="button"
              onClick={() => setShowArchived((v) => !v)}
              className={`inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border px-4 py-2 text-xs font-medium whitespace-nowrap ${
                showArchived
                  ? 'border-purple-500 bg-purple-600/20 text-purple-200'
                  : 'border-[var(--elly-border)] bg-[var(--elly-surface)] text-[var(--elly-text)]'
              }`}
            >
              <Archive className="h-4 w-4" />
              {showArchived ? 'Voltar às ativas' : 'Ver arquivadas'}
            </button>
            <button
              type="button"
              onClick={handleToggleAdult20Filter}
              className={`inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border px-4 py-2 text-xs font-medium whitespace-nowrap ${
                filterAdult20
                  ? 'border-amber-500 bg-amber-500/20 text-amber-200'
                  : 'border-[var(--elly-border)] bg-[var(--elly-surface)] text-[var(--elly-muted)]'
              }`}
            >
              <ShieldAlert className="h-4 w-4" />
              Histórias +20
            </button>
          </div>

          {regularStories.length === 0 ? (
            <div className="elly-card rounded-2xl p-10 text-center space-y-4">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-purple-600/15 text-purple-400">
                <BookOpen className="h-6 w-6" />
              </div>
              <div className="space-y-1">
                <h2 className="text-base font-semibold text-[var(--elly-text)]">
                  {showArchived ? 'Nenhuma história arquivada' : 'Sua primeira história começa agora'}
                </h2>
                <p className="mx-auto max-w-md text-xs text-[var(--elly-muted)]">
                  Escolha o modo, o universo e os personagens. A ELLY.ia lembra de tudo o que acontecer em cada história de forma independente.
                </p>
              </div>
              {!showArchived && (
                <button
                  type="button"
                  onClick={() => {
                    setTemplateDraft(undefined);
                    setShowStoryForm(true);
                  }}
                  className="elly-btn-primary inline-flex min-h-[44px] items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold"
                >
                  Criar história
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {regularStories.map((story) => (
                <div
                  key={story.id}
                  className="elly-card rounded-2xl p-5 flex flex-col justify-between gap-4 hover:border-purple-500/50 transition-colors"
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => onOpenStory(story)}
                        className="text-left group flex-1 min-w-0"
                      >
                        <h3 className="text-lg font-semibold text-[var(--elly-text)] group-hover:text-purple-300 transition-colors truncate">
                          {story.title}
                        </h3>
                        <p className="text-xs text-[var(--elly-muted)] mt-0.5 truncate">
                          {story.writingMode} · {story.universe || 'Original'}
                          {story.folder ? ` · ${story.folder}` : ''}
                        </p>
                      </button>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          aria-label={`Duplicar história ${story.title}`}
                          title="Duplicar história"
                          onClick={() => {
                            setDuplicateTarget(story);
                            setDuplicateTitle(`${story.title} (cópia)`);
                          }}
                          className="flex h-9 w-9 items-center justify-center rounded-lg text-[var(--elly-muted)] hover:bg-purple-500/15 hover:text-purple-200"
                        >
                          <Copy className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          aria-label={story.archived ? 'Desarquivar história' : 'Arquivar história'}
                          onClick={() => onSaveStory({ ...story, archived: !story.archived })}
                          className="flex h-9 w-9 items-center justify-center rounded-lg text-[var(--elly-muted)] hover:bg-white/10"
                        >
                          <Archive className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Excluir história ${story.title}`}
                          onClick={() => onDeleteStory(story.id)}
                          className="flex h-9 w-9 items-center justify-center rounded-lg text-rose-400 hover:bg-rose-500/15"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>

                    <p className="text-xs text-[var(--elly-muted)] line-clamp-2">
                      {story.synopsis || 'Sem sinopse cadastrada.'}
                    </p>

                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-purple-300">
                      <span>Intensidade {story.intensity}/4</span>
                      <span>·</span>
                      <span>{story.characters.length} personagem(ns)</span>
                      <span>·</span>
                      <span>{story.messages.length} msgs</span>
                      {story.tags.filter((t) => t.active).length > 0 && (
                        <>
                          <span>·</span>
                          <span>
                            {story.tags
                              .filter((t) => t.active)
                              .map((t) => t.name)
                              .join(', ')}
                          </span>
                        </>
                      )}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onOpenStory(story)}
                    className="elly-btn-primary w-full min-h-[42px] rounded-xl px-4 py-2 text-xs font-semibold flex items-center justify-center gap-2"
                  >
                    <span>Abrir história</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* SUBTAB 2: MODELOS DE ESCRITA */}
      {subTab === 'modelos' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {WRITING_TEMPLATES.map((tpl) => (
            <div
              key={tpl.id}
              className="elly-card rounded-2xl p-5 flex flex-col justify-between gap-4 hover:border-purple-500/50 transition-colors"
            >
              <div className="space-y-2.5">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-purple-600/15 text-purple-400">
                  <PenLine className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-base font-semibold text-[var(--elly-text)]">{tpl.name}</h3>
                  <p className="text-[11px] font-semibold tracking-wider text-purple-400 mt-0.5">
                    {tpl.category}
                  </p>
                </div>
                <p className="text-xs leading-relaxed text-[var(--elly-muted)]">
                  {tpl.description}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setTemplateDraft({
                    writingMode: tpl.writingMode,
                    permanentInstructions: tpl.starterPrompt,
                    intensity: tpl.intensity,
                    tags: DEFAULT_STORY_TAGS.slice(0, 2).map((t, idx) => ({
                      ...t,
                      active: false,
                      order: idx,
                    })),
                  });
                  setShowStoryForm(true);
                }}
                className="inline-flex min-h-[40px] items-center gap-1.5 text-xs font-semibold text-purple-300 hover:text-purple-200"
              >
                <span>Usar modelo</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* SUBTAB 3: CINEMA ELLY.ia */}
      {subTab === 'cinema' && (
        <div>
          {cinemaSessions.length === 0 ? (
            <div className="elly-card rounded-2xl p-10 text-center space-y-4">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-purple-600/15 text-purple-400">
                <Clapperboard className="h-6 w-6" />
              </div>
              <div className="space-y-1">
                <h2 className="text-base font-semibold text-[var(--elly-text)]">A sala está vazia</h2>
                <p className="mx-auto max-w-md text-xs text-[var(--elly-muted)]">
                  Escolha um trecho de uma história sua e quem vai assistir. Cada observador reage do seu jeito sem alterar o canon original.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCinemaForm(true)}
                className="elly-btn-primary inline-flex min-h-[44px] items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold"
              >
                Abrir a sala
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {cinemaSessions.map((sess) => (
                <div key={sess.id} className="elly-card rounded-2xl p-5 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="text-base font-semibold text-[var(--elly-text)]">{sess.title}</h3>
                      <p className="text-xs text-[var(--elly-muted)]">
                        {sess.characters.length} observador(es) · Trecho {sess.cinemaChunkSize || 'médio'}
                      </p>
                    </div>
                    <button
                      type="button"
                      aria-label={`Excluir sessão ${sess.title}`}
                      onClick={() => onDeleteStory(sess.id)}
                      className="flex h-9 w-9 items-center justify-center rounded-lg text-rose-400 hover:bg-rose-500/15"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenStory(sess)}
                    className="elly-btn-primary w-full min-h-[42px] rounded-xl text-xs font-semibold"
                  >
                    Entrar na sala
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* SUBTAB 4: CONVERSAS */}
      {subTab === 'conversas' && (
        <div>
          {conversasList.length === 0 ? (
            <div className="elly-card rounded-2xl p-10 text-center space-y-4">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-purple-600/15 text-purple-400">
                <MessageSquare className="h-6 w-6" />
              </div>
              <div className="space-y-1">
                <h2 className="text-base font-semibold text-[var(--elly-text)]">Nenhuma conversa ainda</h2>
                <p className="mx-auto max-w-md text-xs text-[var(--elly-muted)]">
                  Chame um personagem da sua biblioteca para conversar — ele mantém a personalidade e a memória.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowConversaModal(true)}
                className="elly-btn-primary inline-flex min-h-[44px] items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold"
              >
                Começar conversa
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {conversasList.map((conv) => (
                <div key={conv.id} className="elly-card rounded-2xl p-5 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="text-base font-semibold text-[var(--elly-text)]">{conv.title}</h3>
                      <p className="text-xs text-[var(--elly-muted)]">
                        {conv.conversaStyle === 'rpg_turnos' ? 'RPG por turnos' : 'Conversa casual'} · {conv.characters.length} personagem(ns)
                      </p>
                    </div>
                    <button
                      type="button"
                      aria-label={`Excluir conversa ${conv.title}`}
                      onClick={() => onDeleteStory(conv.id)}
                      className="flex h-9 w-9 items-center justify-center rounded-lg text-rose-400 hover:bg-rose-500/15"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenStory(conv)}
                    className="elly-btn-primary w-full min-h-[42px] rounded-xl text-xs font-semibold"
                  >
                    Abrir conversa
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* SUBTAB 5: HISTÓRIA DIRETA */}
      {subTab === 'direta' && (
        <div className="space-y-5">
          {/* Título opcional */}
          <div className="elly-card rounded-2xl p-5 space-y-3">
            <label className="block text-xs font-medium text-[var(--elly-muted)]">
              Nome da história (opcional)
            </label>
            <input
              type="text"
              value={directTitle}
              onChange={(e) => setDirectTitle(e.target.value)}
              placeholder="Ex: O Pacto das Três Casas"
              className="w-full min-h-[44px] rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] px-3.5 text-sm text-[var(--elly-text)] focus:border-purple-500 focus:outline-none"
            />
          </div>

          {/* Criar ou selecionar personagens lá mesmo */}
          <div className="elly-card rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-[var(--elly-text)] flex items-center gap-2">
                  <Users className="h-4 w-4 text-purple-400" />
                  Personagens desta história ({directSelectedChars.length})
                </h2>
                <p className="text-xs text-[var(--elly-muted)] mt-0.5">
                  Crie os personagens aqui mesmo ou selecione os da sua biblioteca antes de começar.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInlineCharModal({ target: 'direta', char: 'new' })}
                className="elly-btn-primary inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold shrink-0"
              >
                <UserPlus className="h-3.5 w-3.5" />
                Criar personagem aqui
              </button>
            </div>

            {characters.length > 0 ? (
              <div className="space-y-2">
                <p className="text-[11px] font-medium text-[var(--elly-muted)]">
                  Biblioteca de personagens (clique para incluir ou remover desta história):
                </p>
                <div className="flex flex-wrap gap-2">
                  {characters.map((c) => {
                    const picked = directCharIds.includes(c.id);
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() =>
                          setDirectCharIds((prev) =>
                            prev.includes(c.id)
                              ? prev.filter((id) => id !== c.id)
                              : [...prev, c.id],
                          )
                        }
                        className={`min-h-[38px] rounded-xl border px-3 py-1.5 text-xs font-medium flex items-center gap-2 transition-colors ${
                          picked
                            ? 'border-purple-500 bg-purple-600/20 text-white'
                            : 'border-[var(--elly-border)] bg-[var(--elly-bg)] text-[var(--elly-muted)] hover:text-[var(--elly-text)]'
                        }`}
                      >
                        <span
                          className="h-2.5 w-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: c.color }}
                        />
                        <span>{c.name}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : (
              <p className="text-xs text-[var(--elly-muted)]">
                Nenhum personagem criado ainda. Clique em “Criar personagem aqui” acima para montar o elenco.
              </p>
            )}

            {directSelectedChars.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2 border-t border-[var(--elly-border)]">
                {directSelectedChars.map((c) => (
                  <div
                    key={c.id}
                    className="rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] p-3 flex items-start justify-between gap-2"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <p className="text-xs font-semibold truncate" style={{ color: c.color }}>
                        {c.name}
                      </p>
                      <p className="text-[11px] text-[var(--elly-muted)] line-clamp-2">
                        {c.personality || c.characteristics || 'Ficha vinculada à história direta.'}
                      </p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => setInlineCharModal({ target: 'direta', char: c })}
                        className="rounded-lg px-2 py-1 text-[11px] font-medium text-purple-300 hover:bg-purple-600/20"
                      >
                        Editar
                      </button>
                      <button
                        type="button"
                        aria-label={`Remover ${c.name}`}
                        onClick={() =>
                          setDirectCharIds((prev) => prev.filter((id) => id !== c.id))
                        }
                        className="rounded-lg p-1 text-rose-400 hover:bg-rose-500/15"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* História geral & interligação atual dos personagens */}
          <div className="elly-card rounded-2xl p-5 sm:p-6 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-[var(--elly-text)] flex items-center gap-2">
                  <BookOpen className="h-4 w-4 text-purple-400" />
                  História geral & interligação atual dos personagens
                </h2>
                <p className="text-xs text-[var(--elly-muted)] mt-0.5">
                  Junte todos os personagens e descreva o cenário geral e como cada um está interligado no momento atual do começo da história.
                </p>
              </div>
              {directSelectedChars.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    const charLines = directSelectedChars
                      .map((c) => `- ${c.name}: [papel e ligação atual com os outros]`)
                      .join('\n');
                    const template = `Cenário e momento atual da história:\n\nComo os personagens estão interligados agora:\n${charLines}`;
                    setDirectGeneralHistory((prev) =>
                      prev.trim() ? `${prev.trim()}\n\n${template}` : template,
                    );
                  }}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-purple-500/40 bg-purple-600/15 px-3 text-xs font-medium text-purple-200 hover:bg-purple-600/25"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Inserir personagens selecionados
                </button>
              )}
            </div>

            <textarea
              rows={6}
              value={directGeneralHistory}
              onChange={(e) => setDirectGeneralHistory(e.target.value)}
              placeholder="Ex: Todos se reúnem na Estação Neblina após o apagão. Dante deve a vida a Lyra, mas esconde dela o dossiê da sua família; enquanto isso, a personagem da autora chega procurando o mesmo contato..."
              className="w-full rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] p-4 text-sm text-[var(--elly-text)] focus:border-purple-500 focus:outline-none"
            />
            <div className="text-right font-mono-tabular text-[11px] text-[var(--elly-muted)]">
              {directGeneralHistory.length.toLocaleString('pt-BR')} caracteres
            </div>
          </div>

          {/* Briefing / Regras / Cena de Abertura + Arquivos Gerais */}
          <div className="elly-card rounded-2xl p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-[var(--elly-text)]">
                <Sparkles className="h-4 w-4 text-purple-400" />
                Seu briefing & primeira cena
              </div>
              <span className="font-mono-tabular text-[11px] text-[var(--elly-muted)]">
                {briefing.length.toLocaleString('pt-BR')} caracteres
              </span>
            </div>

            <textarea
              rows={6}
              value={briefing}
              onChange={(e) => setBriefing(e.target.value)}
              placeholder="Quem é a sua personagem, clima, estilo, regras que não podem ser quebradas e exatamente onde a primeira cena deve começar..."
              className="w-full rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] p-4 text-sm text-[var(--elly-text)] focus:border-purple-500 focus:outline-none"
            />

            <div className="rounded-2xl border border-[var(--elly-border)] bg-[var(--elly-bg)]/60 p-4">
              <GeneralFilesPicker
                title="Arquivos gerais e anexos iniciais"
                subtitle="Adicione PDF, DOC, DOCX, TXT, imagens ou escolha seus arquivos gerais salvos."
                files={briefingAttachments}
                accountFiles={accountFiles}
                onChange={setBriefingAttachments}
                onSaveToAccount={onSaveGeneralFile}
              />
            </div>

            {briefingError && (
              <div
                role="alert"
                className="rounded-xl border border-rose-500/40 bg-rose-950/30 p-3 text-xs text-rose-200"
              >
                {briefingError}
              </div>
            )}

            <button
              type="button"
              disabled={briefingLoading}
              onClick={handleStartDirectStory}
              className="elly-btn-primary min-h-[46px] rounded-xl px-6 py-2.5 text-sm font-semibold inline-flex items-center gap-2 disabled:opacity-60"
            >
              <Sparkles className="h-4 w-4" />
              {briefingLoading ? 'Analisando briefing...' : 'Começar a história'}
            </button>

            <ul className="space-y-1 text-xs text-[var(--elly-muted)] pt-2 border-t border-[var(--elly-border)]">
              <li>
                • A ELLY.ia integra os personagens criados, a história geral com as interligações atuais, o briefing e os arquivos gerais.
              </li>
              <li>
                • A primeira cena é escrita já respeitando as conexões entre cada personagem; depois você continua em tempo real.
              </li>
              <li>
                • Se o provedor de IA falhar, nada se perde: tudo fica salvo aqui para você tentar novamente.
              </li>
            </ul>
          </div>
        </div>
      )}

      {/* Nova História Modal */}
      {showStoryForm && (
        <StoryFormModal
          profile={profile}
          libraryCharacters={characters}
          accountFiles={accountFiles}
          initialTemplate={templateDraft}
          onCancel={() => setShowStoryForm(false)}
          onSaveCharacter={onSaveCharacter}
          onSaveToAccount={onSaveGeneralFile}
          onCreate={async (story) => {
            await onSaveStory(story);
            setShowStoryForm(false);
            onOpenStory(story);
          }}
        />
      )}

      {/* Nova Sessão de Cinema Modal */}
      {showCinemaForm && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-[var(--elly-bg)]/95 backdrop-blur-md">
          <div className="mx-auto max-w-2xl px-4 py-6 pb-24">
            <button
              type="button"
              onClick={() => setShowCinemaForm(false)}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium text-[var(--elly-muted)] hover:text-[var(--elly-text)] mb-4"
            >
              <ArrowLeft className="h-4 w-4" />
              Voltar
            </button>

            <form onSubmit={handleCreateCinema} className="space-y-5">
              <div>
                <h2 className="font-editorial text-3xl font-semibold text-[var(--elly-text)]">
                  Nova sessão de cinema
                </h2>
                <p className="text-xs text-[var(--elly-muted)]">
                  Escolha o que será exibido e quem vai assistir.
                </p>
              </div>

              <div className="elly-card rounded-2xl p-5 space-y-4">
                <div>
                  <label className="block text-xs font-medium text-[var(--elly-muted)] mb-1">
                    Nome da sessão *
                  </label>
                  <input
                    type="text"
                    required
                    value={cinemaName}
                    onChange={(e) => setCinemaName(e.target.value)}
                    placeholder="Ex: Eles assistem ao RPG de Vênus"
                    className="w-full min-h-[44px] rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] px-3 text-sm text-[var(--elly-text)]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[var(--elly-muted)] mb-1">
                    Importar de uma história
                  </label>
                  <select
                    value={cinemaImportId}
                    onChange={(e) => {
                      const id = e.target.value;
                      setCinemaImportId(id);
                      const found = stories.find((s) => s.id === id);
                      if (found) {
                        const text = found.messages
                          .map((m) => m.content)
                          .join('\n\n');
                        setCinemaContent(text || found.synopsis);
                      }
                    }}
                    className="w-full min-h-[44px] rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] px-3 text-sm text-[var(--elly-text)]"
                  >
                    <option value="">Escolher história...</option>
                    {stories.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.title}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-medium text-[var(--elly-muted)]">
                      Conteúdo exibido *
                    </label>
                    <span className="font-mono-tabular text-[11px] text-[var(--elly-muted)]">
                      {cinemaContent.length.toLocaleString('pt-BR')} caracteres
                    </span>
                  </div>
                  <textarea
                    required
                    rows={6}
                    value={cinemaContent}
                    onChange={(e) => setCinemaContent(e.target.value)}
                    placeholder="Cole aqui o trecho, capítulo ou cena que os personagens vão assistir."
                    className="w-full rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] p-3 text-sm text-[var(--elly-text)]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[var(--elly-muted)] mb-1">
                    Tamanho de cada trecho exibido
                  </label>
                  <select
                    value={cinemaChunkSize}
                    onChange={(e) => setCinemaChunkSize(e.target.value as typeof cinemaChunkSize)}
                    className="w-full min-h-[44px] rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] px-3 text-sm text-[var(--elly-text)]"
                  >
                    <option value="curto">Curto — pausas frequentes</option>
                    <option value="medio">Médio — uma cena por vez</option>
                    <option value="longo">Longo — capítulo por vez</option>
                  </select>
                </div>

                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="block text-xs font-medium text-[var(--elly-muted)]">
                      Observadores ({cinemaObservers.length})
                    </label>
                    <button
                      type="button"
                      onClick={() => setInlineCharModal({ target: 'cinema', char: 'new' })}
                      className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl border border-purple-500/40 bg-purple-600/15 px-3 text-xs font-semibold text-purple-200 hover:bg-purple-600/25"
                    >
                      <UserPlus className="h-3.5 w-3.5" />
                      Criar personagem aqui
                    </button>
                  </div>
                  {characters.length === 0 ? (
                    <p className="text-xs text-[var(--elly-muted)]">
                      Nenhum personagem ainda. Clique em “Criar personagem aqui” acima para criar observadores.
                    </p>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      {characters.map((c) => {
                        const picked = cinemaObservers.includes(c.id);
                        return (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() =>
                              setCinemaObservers((prev) =>
                                prev.includes(c.id) ? prev.filter((x) => x !== c.id) : [...prev, c.id],
                              )
                            }
                            className={`min-h-[38px] rounded-xl border px-3 py-1 text-xs font-medium flex items-center gap-2 ${
                              picked
                                ? 'border-purple-500 bg-purple-600/20 text-white'
                                : 'border-[var(--elly-border)] bg-[var(--elly-bg)] text-[var(--elly-muted)]'
                            }`}
                          >
                            <span
                              className="h-2.5 w-2.5 rounded-full"
                              style={{ backgroundColor: c.color }}
                            />
                            {c.name}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="space-y-2 pt-2 border-t border-[var(--elly-border)]">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="text-xs font-medium text-[var(--elly-muted)]">
                      História geral & interligação atual dos personagens
                    </label>
                    {cinemaSelectedChars.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          const charLines = cinemaSelectedChars
                            .map((c) => `- ${c.name}: [papel e ligação atual com os outros]`)
                            .join('\n');
                          const template = `Cenário e momento atual antes da sessão:\n\nComo os personagens estão interligados agora:\n${charLines}`;
                          setCinemaGeneralHistory((prev) =>
                            prev.trim() ? `${prev.trim()}\n\n${template}` : template,
                          );
                        }}
                        className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-purple-500/40 bg-purple-600/15 px-2.5 text-[11px] font-medium text-purple-200 hover:bg-purple-600/25"
                      >
                        <Plus className="h-3 w-3" />
                        Inserir personagens selecionados
                      </button>
                    )}
                  </div>
                  <textarea
                    rows={4}
                    value={cinemaGeneralHistory}
                    onChange={(e) => setCinemaGeneralHistory(e.target.value)}
                    placeholder="Explique como os observadores estão ligados entre si no momento atual da história..."
                    className="w-full rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] p-3 text-sm text-[var(--elly-text)]"
                  />
                </div>
              </div>

              <button
                type="submit"
                className="elly-btn-primary w-full min-h-[48px] rounded-xl text-sm font-semibold flex items-center justify-center gap-2"
              >
                <Clapperboard className="h-4 w-4" />
                Abrir a sala
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Nova Conversa Modal */}
      {showConversaModal && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 p-0 sm:p-4 backdrop-blur-sm">
          <div className="elly-card w-full max-w-lg max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-2xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold text-[var(--elly-text)]">Nova conversa</h3>
              <button
                type="button"
                aria-label="Fechar modal de conversa"
                onClick={() => setShowConversaModal(false)}
                className="flex h-9 w-9 items-center justify-center rounded-lg text-[var(--elly-muted)] hover:bg-white/10"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleCreateConversa} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-[var(--elly-muted)] mb-1">
                  Nome da conversa
                </label>
                <input
                  type="text"
                  value={conversaName}
                  onChange={(e) => setConversaName(e.target.value)}
                  placeholder="Opcional — usamos o nome dos personagens"
                  className="w-full min-h-[44px] rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] px-3 text-sm text-[var(--elly-text)]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--elly-muted)] mb-1.5">
                  Modo
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setConversaStyle('casual')}
                    className={`min-h-[42px] rounded-xl border text-xs font-medium ${
                      conversaStyle === 'casual'
                        ? 'border-purple-500 bg-purple-600/20 text-white'
                        : 'border-[var(--elly-border)] bg-[var(--elly-bg)] text-[var(--elly-muted)]'
                    }`}
                  >
                    Conversa casual
                  </button>
                  <button
                    type="button"
                    onClick={() => setConversaStyle('rpg_turnos')}
                    className={`min-h-[42px] rounded-xl border text-xs font-medium ${
                      conversaStyle === 'rpg_turnos'
                        ? 'border-purple-500 bg-purple-600/20 text-white'
                        : 'border-[var(--elly-border)] bg-[var(--elly-bg)] text-[var(--elly-muted)]'
                    }`}
                  >
                    RPG por turnos
                  </button>
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="block text-xs font-medium text-[var(--elly-muted)]">
                    Personagens ({conversaCharIds.length})
                  </label>
                  <button
                    type="button"
                    onClick={() => setInlineCharModal({ target: 'conversa', char: 'new' })}
                    className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl border border-purple-500/40 bg-purple-600/15 px-3 text-xs font-semibold text-purple-200 hover:bg-purple-600/25"
                  >
                    <UserPlus className="h-3.5 w-3.5" />
                    Criar personagem aqui
                  </button>
                </div>
                {characters.length === 0 ? (
                  <p className="text-xs text-[var(--elly-muted)]">
                    Crie personagens aqui mesmo ou inicie sem seleção para conversar diretamente.
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-2 max-h-40 overflow-y-auto">
                    {characters.map((c) => {
                      const picked = conversaCharIds.includes(c.id);
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() =>
                            setConversaCharIds((prev) =>
                              prev.includes(c.id) ? prev.filter((x) => x !== c.id) : [...prev, c.id],
                            )
                          }
                          className={`min-h-[38px] rounded-xl border px-3 py-1 text-xs font-medium flex items-center gap-2 ${
                            picked
                              ? 'border-purple-500 bg-purple-600/20 text-white'
                              : 'border-[var(--elly-border)] bg-[var(--elly-bg)] text-[var(--elly-muted)]'
                          }`}
                        >
                          <span
                            className="h-2.5 w-2.5 rounded-full"
                            style={{ backgroundColor: c.color }}
                          />
                          {c.name}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="block text-xs font-medium text-[var(--elly-muted)]">
                    História geral & interligação atual dos personagens
                  </label>
                  {conversaSelectedChars.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        const charLines = conversaSelectedChars
                          .map((c) => `- ${c.name}: [papel e ligação atual com os outros]`)
                          .join('\n');
                        const template = `Cenário e momento atual:\n\nComo os personagens estão interligados agora:\n${charLines}`;
                        setConversaGeneralHistory((prev) =>
                          prev.trim() ? `${prev.trim()}\n\n${template}` : template,
                        );
                      }}
                      className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-purple-500/40 bg-purple-600/15 px-2.5 text-[11px] font-medium text-purple-200 hover:bg-purple-600/25"
                    >
                      <Plus className="h-3 w-3" />
                      Inserir personagens selecionados
                    </button>
                  )}
                </div>
                <textarea
                  rows={4}
                  value={conversaGeneralHistory}
                  onChange={(e) => setConversaGeneralHistory(e.target.value)}
                  placeholder="Junte os personagens e explique como cada um está interligado no momento atual..."
                  className="w-full rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] p-3 text-sm text-[var(--elly-text)]"
                />
              </div>

              <button
                type="submit"
                className="elly-btn-primary w-full min-h-[46px] rounded-xl text-sm font-semibold"
              >
                Criar conversa
              </button>
            </form>
          </div>
        </div>
      )}

      {/* +20 Age Verification Modal */}
      {showAgeModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
          <div className="elly-card w-full max-w-md rounded-2xl p-6 space-y-4">
            <div className="flex items-center gap-2 text-amber-300">
              <ShieldAlert className="h-5 w-5" />
              <h3 className="text-lg font-semibold text-white">Histórias +20 — Confirmação</h3>
            </div>
            <p className="text-xs leading-relaxed text-[#D7CBEB]">
              Esta seção opcional reúne narrativas adultas e complexas entre personagens adultos (relações intensas, dark romance, conflitos psicológicos, terror, ação e temas maduros). O app não adiciona um filtro editorial próprio, mas o provedor de IA e as leis aplicáveis podem impor limites; conteúdos envolvendo menores são proibidos.
            </p>
            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowAgeModal(false)}
                className="flex-1 min-h-[44px] rounded-xl border border-[var(--elly-border)] text-xs font-medium text-[var(--elly-muted)]"
              >
                Sair da área
              </button>
              <button
                type="button"
                onClick={handleConfirmAge20}
                className="elly-btn-primary flex-1 min-h-[44px] rounded-xl text-xs font-semibold"
              >
                Tenho +20 anos
              </button>
            </div>
          </div>
        </div>
      )}

      {duplicateTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
          <div className="elly-card w-full max-w-md rounded-2xl p-6 space-y-4">
            <div className="flex items-center gap-2">
              <Copy className="h-5 w-5 text-purple-300" />
              <h3 className="text-lg font-semibold text-white">Duplicar história</h3>
            </div>
            <p className="text-xs leading-relaxed text-[var(--elly-muted)]">
              Será criada uma cópia independente de personagens, regras, personalização, mensagens,
              locais e memórias. A história original permanecerá intacta.
            </p>
            <label className="block text-xs font-medium text-[var(--elly-muted)]">
              Novo título
              <input
                autoFocus
                value={duplicateTitle}
                onChange={(event) => setDuplicateTitle(event.target.value)}
                maxLength={240}
                className="mt-1 w-full min-h-[44px] rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] px-3 text-sm text-[var(--elly-text)]"
                placeholder="Título da cópia"
              />
            </label>
            <div className="flex gap-2 pt-2">
              <button
                type="button"
                disabled={duplicating}
                onClick={() => {
                  setDuplicateTarget(null);
                  setDuplicateTitle('');
                }}
                className="flex-1 min-h-[44px] rounded-xl border border-[var(--elly-border)] text-xs font-medium text-[var(--elly-muted)] disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={duplicating || !duplicateTitle.trim()}
                onClick={() => void handleConfirmDuplicate()}
                className="elly-btn-primary flex-1 min-h-[44px] rounded-xl text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-50"
              >
                {duplicating ? 'Duplicando...' : 'Criar cópia'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Inline Character Creator / Editor across História direta, Cinema & Conversas */}
      {inlineCharModal && (
        <CharacterEditorModal
          initialCharacter={inlineCharModal.char === 'new' ? undefined : inlineCharModal.char}
          titleLabel={
            inlineCharModal.char === 'new'
              ? `Criar personagem (${
                  inlineCharModal.target === 'direta'
                    ? 'História direta'
                    : inlineCharModal.target === 'cinema'
                      ? 'Cinema ELLY.ia'
                      : 'Conversas'
                })`
              : `Editar ${inlineCharModal.char.name}`
          }
          onCancel={() => setInlineCharModal(null)}
          onSave={async (savedChar) => {
            await onSaveCharacter(savedChar);
            if (inlineCharModal.target === 'direta') {
              setDirectCharIds((prev) => (prev.includes(savedChar.id) ? prev : [...prev, savedChar.id]));
            } else if (inlineCharModal.target === 'cinema') {
              setCinemaObservers((prev) => (prev.includes(savedChar.id) ? prev : [...prev, savedChar.id]));
            } else {
              setConversaCharIds((prev) => (prev.includes(savedChar.id) ? prev : [...prev, savedChar.id]));
            }
            setInlineCharModal(null);
            onToast(`Personagem "${savedChar.name}" criado e selecionado.`);
          }}
        />
      )}
    </div>
  );
};
