import React, { useMemo, useState } from 'react';
import { ArrowLeft, BookOpen, Clock, MapPin, Plus, ShieldAlert, Trash2, UserPlus, X } from 'lucide-react';
import {
  CREATIVE_FREEDOM_LEVELS,
  DEFAULT_STORY_TAGS,
  NARRATIVE_INTENSITIES,
  WRITING_MODES,
} from '../data/presets';
import {
  AttachmentItem,
  Character,
  CreativeFreedom,
  GeneralFileItem,
  GoldenRuleItem,
  NarrativeCustomization,
  NarrativeIntensity,
  Perspective,
  ResponseSize,
  ScenePanelState,
  Story,
  UserProfile,
  WritingMode,
} from '../types/elly';
import { cloneCharacterForStory } from '../utils/characterDeveloper';
import { DEFAULT_NARRATIVE_CUSTOMIZATION } from '../utils/narrativeEngine';
import { normalizeMainNarratorPriorities } from '../utils/narratorEngine';
import { CharacterEditorModal } from './CharacterEditorModal';
import { GeneralFilesPicker } from './GeneralFilesManager';
import { GoldenRulesPanel } from './GoldenRulesPanel';
import { NarrativeCustomizationSection } from './NarrativeCustomizationSection';
import { TagManager } from './TagManager';

interface StoryFormModalProps {
  profile: UserProfile;
  libraryCharacters: Character[];
  accountFiles?: GeneralFileItem[];
  presetMode?: WritingMode;
  initialTemplate?: Partial<Story>;
  onCancel: () => void;
  onCreate: (story: Story) => Promise<void>;
  onSaveCharacter?: (char: Character) => Promise<void>;
  onOpenDevelopCharacter?: () => void;
  onSaveToAccount?: (file: GeneralFileItem) => Promise<void>;
}

export const StoryFormModal: React.FC<StoryFormModalProps> = ({
  profile,
  libraryCharacters,
  accountFiles = [],
  presetMode,
  initialTemplate,
  onCancel,
  onCreate,
  onSaveCharacter,
  onOpenDevelopCharacter,
  onSaveToAccount,
}) => {
  const [title, setTitle] = useState(initialTemplate?.title || '');
  const [universe, setUniverse] = useState(initialTemplate?.universe || '');
  const [folder, setFolder] = useState(initialTemplate?.folder || '');
  const [synopsis, setSynopsis] = useState(initialTemplate?.synopsis || '');
  const [writingModes, setWritingModes] = useState<WritingMode[]>(() => {
    const configured = initialTemplate?.writingModes?.filter(Boolean) as WritingMode[] | undefined;
    return configured?.length
      ? configured
      : [presetMode || initialTemplate?.writingMode || profile.defaultMode || 'RPG'];
  });
  const writingMode = writingModes[0] || 'RPG';
  const [canonSystem, setCanonSystem] = useState(initialTemplate?.canonSystem || 'Canon original');
  const [startingPoint, setStartingPoint] = useState(initialTemplate?.startingPoint || '');
  const [sceneLocation, setSceneLocation] = useState(initialTemplate?.scenePanel?.location || '');
  const [sceneDate, setSceneDate] = useState(initialTemplate?.scenePanel?.inStoryDate || '');
  const [sceneClimate, setSceneClimate] = useState(initialTemplate?.scenePanel?.climate || '');
  const [sceneSummary, setSceneSummary] = useState(
    initialTemplate?.scenePanel?.currentSceneSummary || '',
  );
  const [sceneEvents, setSceneEvents] = useState<string[]>(
    initialTemplate?.scenePanel?.pendingEvents || [],
  );
  const [newSceneEvent, setNewSceneEvent] = useState('');
  const [generalStoryConnections, setGeneralStoryConnections] = useState(
    initialTemplate?.generalStoryConnections || '',
  );
  const [userCharacter, setUserCharacter] = useState(
    initialTemplate?.userCharacter || `${profile.callName || 'Protagonista'}`,
  );
  const [selectedCharIds, setSelectedCharIds] = useState<string[]>(
    () => (initialTemplate?.characters || []).map((c) => c.id),
  );
  const [localExtraChars, setLocalExtraChars] = useState<Character[]>(
    () => initialTemplate?.characters || [],
  );
  const [editingInlineChar, setEditingInlineChar] = useState<null | 'new' | Character>(null);
  const [permanentInstructions, setPermanentInstructions] = useState(
    initialTemplate?.permanentInstructions || '',
  );
  const [essentialRules, setEssentialRules] = useState(
    initialTemplate?.essentialRules || 'Nunca controlar, pensar ou agir pela minha personagem.',
  );
  const [responseSize, setResponseSize] = useState<ResponseSize>(
    initialTemplate?.responseSize || profile.defaultResponseSize || 'longa',
  );
  const [perspective, setPerspective] = useState<Perspective>(
    initialTemplate?.perspective || profile.preferredPerspective || 'terceira',
  );
  const [narrativeStyle, setNarrativeStyle] = useState(
    initialTemplate?.narrativeStyle || profile.narrativeStyle || '',
  );
  const [intensity, setIntensity] = useState<NarrativeIntensity>(
    initialTemplate?.intensity || 2,
  );
  const [creativeFreedom, setCreativeFreedom] = useState<CreativeFreedom>(
    initialTemplate?.creativeFreedom || 'padrao',
  );
  const [tags, setTags] = useState(initialTemplate?.tags || []);
  const [chatGoldenRules, setChatGoldenRules] = useState<GoldenRuleItem[]>(
    initialTemplate?.chatGoldenRules || [],
  );
  const [storyGoldenRules, setStoryGoldenRules] = useState<GoldenRuleItem[]>(
    initialTemplate?.storyGoldenRules || [],
  );
  const [generalFiles, setGeneralFiles] = useState<AttachmentItem[]>(() => {
    const preDefault = accountFiles.filter((f) => f.defaultActive);
    const initial = initialTemplate?.generalFiles || [];
    const seen = new Set<string>();
    return [...initial, ...preDefault].filter((f) => {
      if (seen.has(f.id)) return false;
      seen.add(f.id);
      return true;
    });
  });
  const [isAdult20, setIsAdult20] = useState(
    Boolean(initialTemplate?.isAdult20) || presetMode === 'Conteúdo maduro +20',
  );
  const [adultConfirmed, setAdultConfirmed] = useState(profile.ageVerified20);
  const [contentWarnings, setContentWarnings] = useState(initialTemplate?.contentWarnings || '');
  const [narrativeCustomization, setNarrativeCustomization] = useState<NarrativeCustomization>(() => ({
    ...DEFAULT_NARRATIVE_CUSTOMIZATION,
    ...(initialTemplate?.narrativeCustomization || {}),
    rpgMode:
      initialTemplate?.narrativeCustomization?.rpgMode ??
      (initialTemplate?.writingModes || [presetMode || initialTemplate?.writingMode || profile.defaultMode || 'RPG']).includes('RPG'),
  }));
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const hasAdultTagActive = tags.some((t) => t.active && (t.isAdult || t.name === '+20'));
  const hasAdultRequirement =
    isAdult20 || writingModes.includes('Conteúdo maduro +20') || hasAdultTagActive;

  const availableCharacters = useMemo(() => {
    const map = new Map<string, Character>();
    for (const c of libraryCharacters) map.set(c.id, c);
    for (const c of localExtraChars) map.set(c.id, c);
    return Array.from(map.values());
  }, [libraryCharacters, localExtraChars]);

  const selectedCharacters = useMemo(
    () => availableCharacters.filter((c) => selectedCharIds.includes(c.id)),
    [availableCharacters, selectedCharIds],
  );

  const toggleCharacter = (id: string) => {
    setSelectedCharIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setError('O título da história é obrigatório.');
      return;
    }
    if (hasAdultRequirement && !adultConfirmed) {
      setError('Confirme que você tem +20 anos para habilitar conteúdo maduro.');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      const now = Date.now();
      const chosenChars = normalizeMainNarratorPriorities(
        availableCharacters
          .filter((c) => selectedCharIds.includes(c.id))
          .map(cloneCharacterForStory),
        userCharacter.trim(),
      );
      const finalSceneEvents = newSceneEvent.trim()
        ? [...sceneEvents, newSceneEvent.trim()]
        : sceneEvents;
      const hasInitialScene = Boolean(
        sceneLocation.trim() ||
          sceneDate.trim() ||
          sceneClimate.trim() ||
          sceneSummary.trim() ||
          finalSceneEvents.length > 0,
      );
      const initialScenePanel: ScenePanelState | undefined = hasInitialScene
        ? {
            location: sceneLocation.trim(),
            inStoryDate: sceneDate.trim(),
            inStoryTime: '',
            climate: sceneClimate.trim(),
            currentSceneSummary: sceneSummary.trim(),
            previousScenes: [],
            presentCharacters: [],
            absentCharacters: [],
            characterStatuses: [],
            activeRelationships: generalStoryConnections.trim()
              ? [generalStoryConnections.trim()]
              : [],
            pendingEvents: finalSceneEvents,
            confirmedFields: {},
            sceneMode: 'starting_point',
            appliedAtMessageCount: 0,
            isPinned: false,
            updatedAt: now,
          }
        : undefined;

      const newStory: Story = {
        id: `story-${now}-${Math.random().toString(36).slice(2, 6)}`,
        kind: writingModes.includes('RPG') ? 'rpg' : 'story',
        title: title.trim(),
        universe: universe.trim(),
        folder: folder.trim(),
        synopsis: synopsis.trim(),
        writingMode,
        writingModes,
        canonSystem,
        startingPoint: startingPoint.trim(),
        generalStoryConnections: generalStoryConnections.trim(),
        userCharacter: userCharacter.trim(),
        permanentInstructions: permanentInstructions.trim(),
        essentialRules: essentialRules.trim(),
        responseSize,
        perspective,
        narrativeStyle: narrativeStyle.trim(),
        intensity,
        creativeFreedom,
        isAdult20: hasAdultRequirement,
        contentWarnings: contentWarnings.trim(),
        provider: profile.defaultProvider,
        model: profile.defaultModel,
        useDefaultKey: false,
        creativity: 0.85,
        maxTokensLimit: 0,
        detailLevel: 'profundo',
        narratorColor: '#C084FC',
        thoughtColor: '#D8CCF0',
        tags,
        characters: chosenChars,
        memories: [],
        generalFiles,
        chatGoldenRules,
        storyGoldenRules,
        messages: [],
        chatMode: 'geral',
        chatCustomInstruction: '',
        chatAmigo: false,
        archived: false,
        favorite: false,
        narrativeCustomization,
        ...(initialScenePanel ? { scenePanel: initialScenePanel } : {}),
        createdAt: now,
        updatedAt: now,
      };
      await onCreate(newStory);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao criar história.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto overscroll-contain bg-[var(--elly-bg)]/95 backdrop-blur-md">
      <div className="mx-auto max-w-3xl px-4 py-6 pt-[max(1.5rem,env(safe-area-inset-top))] pb-[calc(6rem+env(safe-area-inset-bottom))]">
        <div className="sticky top-0 z-30 -mx-4 mb-4 flex items-center bg-[var(--elly-bg)]/95 px-4 py-2 backdrop-blur-md">
          <button
            type="button"
            onClick={onCancel}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium text-[var(--elly-muted)] hover:text-[var(--elly-text)] hover:bg-white/5"
          >
            <ArrowLeft className="h-4 w-4" />
            Voltar
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-6">
          <div>
            <h2 className="font-editorial text-3xl font-semibold text-[var(--elly-text)]">
              Nova história
            </h2>
            <p className="mt-1 text-xs text-[var(--elly-muted)]">
              Defina o universo, o modo, a intensidade, as tags editáveis e quem entra em cena. Você pode mudar tudo depois.
            </p>
          </div>

          {error && (
            <div role="alert" className="rounded-xl border border-rose-500/40 bg-rose-950/30 p-3 text-xs text-rose-200">
              {error}
            </div>
          )}

          {/* Core Identity */}
          <div className="elly-card rounded-2xl p-5 space-y-4">
            <div>
              <label className="block text-xs font-medium text-[var(--elly-muted)] mb-1">
                Título *
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Ex: A Herdeira de Vênus"
                className="w-full min-h-[44px] rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] px-3 text-sm text-[var(--elly-text)] focus:border-purple-500 focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-[var(--elly-muted)] mb-1">
                  Universo / Fandom
                </label>
                <input
                  type="text"
                  value={universe}
                  onChange={(e) => setUniverse(e.target.value)}
                  placeholder="The Walking Dead, BNHA, original..."
                  className="w-full min-h-[44px] rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] px-3 text-sm text-[var(--elly-text)] focus:border-purple-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--elly-muted)] mb-1">
                  Pasta
                </label>
                <input
                  type="text"
                  value={folder}
                  onChange={(e) => setFolder(e.target.value)}
                  placeholder="Meus RPGs, Sagas..."
                  className="w-full min-h-[44px] rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] px-3 text-sm text-[var(--elly-text)] focus:border-purple-500 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-medium text-[var(--elly-muted)]">
                  Pauta ou descrição geral
                </label>
                <span className="font-mono-tabular text-[11px] text-[var(--elly-muted)]">
                  {synopsis.length.toLocaleString('pt-BR')} caracteres
                </span>
              </div>
              <textarea
                rows={3}
                value={synopsis}
                onChange={(e) => setSynopsis(e.target.value)}
                placeholder="Resumo do enredo, clima e premissa principal"
                className="w-full rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] p-3 text-sm text-[var(--elly-text)] focus:border-purple-500 focus:outline-none"
              />
            </div>
          </div>

          {/* Writing Mode Grid */}
          <div className="elly-card rounded-2xl p-5 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-sm font-semibold text-[var(--elly-text)]">Modo de escrita</h3>
              <span className="text-[11px] text-[var(--elly-muted)]">Selecione um ou vários</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {writingModes.map((mode) => (
                <span key={mode} className="rounded-full bg-purple-500/15 px-2.5 py-1 text-[11px] text-purple-200">
                  {mode}
                </span>
              ))}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {WRITING_MODES.map((m) => {
                const active = writingModes.includes(m.mode);
                return (
                  <button
                    key={m.mode}
                    type="button"
                    onClick={() => {
                      setWritingModes((prev) => {
                        if (prev.includes(m.mode)) {
                          return prev.length > 1 ? prev.filter((mode) => mode !== m.mode) : prev;
                        }
                        return [...prev, m.mode];
                      });
                      if (m.mode === 'Conteúdo maduro +20') setIsAdult20(true);
                      if (m.mode === 'RPG') {
                        setNarrativeCustomization((prev) => ({
                          ...prev,
                          rpgMode: true,
                          hierarchicalViewpoints: true,
                          speakerFormatting: true,
                        }));
                      }
                    }}
                    className={`text-left rounded-xl border p-3.5 transition-colors ${
                      active
                        ? 'border-purple-500 bg-purple-600/20'
                        : 'border-[var(--elly-border)] bg-[var(--elly-bg)] hover:border-purple-500/40'
                    }`}
                  >
                    <p className="text-sm font-semibold text-[var(--elly-text)]">{m.mode}</p>
                    <p className="mt-0.5 text-xs text-[var(--elly-muted)]">{m.description}</p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Canon, Starting Point, User Character */}
          <div className="elly-card rounded-2xl p-5 space-y-4">
            <div>
              <label className="block text-xs font-medium text-[var(--elly-muted)] mb-1">
                Sistema de canon
              </label>
              <select
                value={canonSystem}
                onChange={(e) => setCanonSystem(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] px-3 text-sm text-[var(--elly-text)] focus:border-purple-500 focus:outline-none"
              >
                <option value="Canon original">Canon original</option>
                <option value="Canon divergente (AU)">Canon divergente (AU)</option>
                <option value="Universo alternativo completo">Universo alternativo completo</option>
                <option value="Universo original do zero">Universo original do zero</option>
              </select>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-medium text-[var(--elly-muted)]">
                  Temporada, episódio ou ponto de partida
                </label>
                <span className="font-mono-tabular text-[11px] text-[var(--elly-muted)]">
                  {startingPoint.length.toLocaleString('pt-BR')} caracteres
                </span>
              </div>
              <textarea
                rows={2}
                value={startingPoint}
                onChange={(e) => setStartingPoint(e.target.value)}
                placeholder="Ex: começa na 4ª temporada, após a queda da prisão."
                className="w-full rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] p-3 text-sm text-[var(--elly-text)] focus:border-purple-500 focus:outline-none"
              />
            </div>

            {/* Ponto de partida da cena inicial (não fica fixado) */}
            <div className="rounded-xl border border-purple-500/30 bg-purple-950/15 p-4 space-y-3">
              <div>
                <h4 className="text-xs font-semibold text-white flex items-center gap-1.5">
                  <MapPin className="h-3.5 w-3.5 text-purple-400" />
                  <span>Cena inicial — iniciar a história a partir daqui (não fica fixado)</span>
                </h4>
                <p className="text-[11px] text-[var(--elly-muted)] mt-0.5">
                  Opcional: preencha o que está acontecendo agora e os acontecimentos iniciais para começar a cena a partir deste ponto. Depois do início, a história evolui livremente.
                </p>
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--elly-muted)] mb-1">
                  Local inicial da cena
                </label>
                <input
                  type="text"
                  value={sceneLocation}
                  onChange={(e) => setSceneLocation(e.target.value)}
                  placeholder="Ex: Cobertura em Seul, sala de ensaio, restaurante..."
                  className="w-full min-h-[42px] rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] px-3 text-sm text-[var(--elly-text)] focus:border-purple-500 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[var(--elly-muted)] mb-1 flex items-center gap-1">
                    <Clock className="h-3 w-3" />
                    <span>Data / Época na história</span>
                  </label>
                  <input
                    type="text"
                    value={sceneDate}
                    onChange={(e) => setSceneDate(e.target.value)}
                    placeholder="Ex: Sexta-feira à noite · Outono"
                    className="w-full min-h-[40px] rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] px-3 text-sm text-[var(--elly-text)] focus:border-purple-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--elly-muted)] mb-1">
                    Horário / Clima
                  </label>
                  <input
                    type="text"
                    value={sceneClimate}
                    onChange={(e) => setSceneClimate(e.target.value)}
                    placeholder="Ex: Chuva fina · Clima tenso"
                    className="w-full min-h-[40px] rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] px-3 text-sm text-[var(--elly-text)] focus:border-purple-500 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--elly-muted)] mb-1">
                  O que está acontecendo agora
                </label>
                <textarea
                  rows={3}
                  value={sceneSummary}
                  onChange={(e) => setSceneSummary(e.target.value)}
                  placeholder="Descreva a situação exata em que a história deve começar..."
                  className="w-full rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] p-3 text-sm text-[var(--elly-text)] focus:border-purple-500 focus:outline-none"
                />
              </div>

              <div className="space-y-2">
                <label className="block text-xs font-medium text-[var(--elly-muted)]">
                  Acontecimentos / Ganchos iniciais
                </label>
                {sceneEvents.map((ev, idx) => (
                  <div
                    key={`${ev}-${idx}`}
                    className="flex items-start justify-between gap-2 rounded-lg bg-[var(--elly-bg)] px-3 py-2 text-xs text-[var(--elly-text)]"
                  >
                    <span className="flex-1">{ev}</span>
                    <button
                      type="button"
                      aria-label={`Remover acontecimento ${ev}`}
                      onClick={() => setSceneEvents((prev) => prev.filter((_, i) => i !== idx))}
                      className="text-rose-400 hover:text-rose-300"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={newSceneEvent}
                    onChange={(e) => setNewSceneEvent(e.target.value)}
                    placeholder="Ex: Chegada inesperada de alguém ou revelação pendente..."
                    className="flex-1 min-h-[40px] rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] px-3 text-xs text-[var(--elly-text)] focus:border-purple-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (!newSceneEvent.trim()) return;
                      setSceneEvents((prev) => [...prev, newSceneEvent.trim()]);
                      setNewSceneEvent('');
                    }}
                    className="rounded-xl border border-purple-500/40 bg-purple-600/20 px-3 text-xs font-semibold text-purple-100 hover:bg-purple-600/30"
                  >
                    Adicionar
                  </button>
                </div>
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-medium text-[var(--elly-muted)]">
                  Sua personagem (ELLY.ia nunca controla essa personagem)
                </label>
                <span className="font-mono-tabular text-[11px] text-[var(--elly-muted)]">
                  {userCharacter.length.toLocaleString('pt-BR')} caracteres
                </span>
              </div>
              <textarea
                rows={2}
                value={userCharacter}
                onChange={(e) => setUserCharacter(e.target.value)}
                placeholder="Nome, idade e o que ela é no mundo."
                className="w-full rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] p-3 text-sm text-[var(--elly-text)] focus:border-purple-500 focus:outline-none"
              />
            </div>
          </div>

          {/* Participating Characters (Create Inline + Select) */}
          <div className="elly-card rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-[var(--elly-text)]">
                  Personagens participantes ({selectedCharIds.length})
                </h3>
                <p className="text-xs text-[var(--elly-muted)] mt-0.5">
                  Crie novos personagens aqui mesmo ou selecione os da sua biblioteca.
                </p>
              </div>
              <button
                type="button"
                onClick={() => (onOpenDevelopCharacter ? onOpenDevelopCharacter() : setEditingInlineChar('new'))}
                className="elly-btn-primary inline-flex min-h-[38px] items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold shrink-0"
              >
                <UserPlus className="h-3.5 w-3.5" />
                Criar personagem completo
              </button>
            </div>
            {availableCharacters.length === 0 ? (
              <p className="text-xs text-[var(--elly-muted)]">
                Nenhum personagem salvo ainda. Clique em “Criar personagem completo” para salvar e vincular agora mesmo.
              </p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {availableCharacters.map((c) => {
                  const picked = selectedCharIds.includes(c.id);
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => toggleCharacter(c.id)}
                      className={`min-h-[40px] rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors flex items-center gap-2 ${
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

            {selectedCharacters.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2 border-t border-[var(--elly-border)]">
                {selectedCharacters.map((c) => (
                  <div
                    key={c.id}
                    className="rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] p-3 flex items-start justify-between gap-2"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <p className="text-xs font-semibold truncate" style={{ color: c.color }}>
                        {c.name}
                      </p>
                      <p className="text-[11px] text-[var(--elly-muted)] line-clamp-2">
                        {c.personality || c.characteristics || 'Ficha vinculada à história.'}
                      </p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => setEditingInlineChar(c)}
                        className="rounded-lg px-2 py-1 text-[11px] font-medium text-purple-300 hover:bg-purple-600/20"
                      >
                        Editar
                      </button>
                      <button
                        type="button"
                        aria-label={`Remover ${c.name}`}
                        onClick={() => toggleCharacter(c.id)}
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
          <div className="elly-card rounded-2xl p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-[var(--elly-text)] flex items-center gap-2">
                  <BookOpen className="h-4 w-4 text-purple-400" />
                  História geral & interligação atual dos personagens
                </h3>
                <p className="text-xs text-[var(--elly-muted)] mt-0.5">
                  Junte todos os personagens e descreva como cada um está interligado no momento atual do começo da história.
                </p>
              </div>
              {selectedCharacters.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    const charLines = selectedCharacters
                      .map((c) => `- ${c.name}: [papel e ligação atual com os outros]`)
                      .join('\n');
                    const template = `Cenário e momento atual da história:\n\nComo os personagens estão interligados agora:\n${charLines}`;
                    setGeneralStoryConnections((prev) =>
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
              rows={5}
              value={generalStoryConnections}
              onChange={(e) => setGeneralStoryConnections(e.target.value)}
              placeholder="Ex: Todos se encontram na Estação Neblina após o apagão. Dante deve a vida a Lyra, mas esconde dela um segredo antigo; enquanto isso, sua personagem chega buscando respostas..."
              className="w-full rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] p-3 text-sm text-[var(--elly-text)] focus:border-purple-500 focus:outline-none"
            />
            <div className="text-right font-mono-tabular text-[11px] text-[var(--elly-muted)]">
              {generalStoryConnections.length.toLocaleString('pt-BR')} caracteres
            </div>
          </div>

          {/* Narrative Intensity & Creative Freedom */}
          <div className="elly-card rounded-2xl p-5 space-y-4">
            <div>
              <h3 className="text-sm font-semibold text-[var(--elly-text)]">
                Intensidade narrativa
              </h3>
              <p className="text-xs text-[var(--elly-muted)] mt-0.5">
                Define tom, profundidade emocional e estilo de descrição. O app não adiciona um filtro editorial próprio, mas o provedor de IA e as leis aplicáveis podem impor limites.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 mt-3">
                {NARRATIVE_INTENSITIES.map((item) => (
                  <button
                    key={item.level}
                    type="button"
                    onClick={() => setIntensity(item.level)}
                    className={`text-left rounded-xl border p-3 transition-colors ${
                      intensity === item.level
                        ? 'border-purple-500 bg-purple-600/20'
                        : 'border-[var(--elly-border)] bg-[var(--elly-bg)]'
                    }`}
                  >
                    <p className="text-xs font-semibold text-[var(--elly-text)]">
                      {item.level}. {item.title}
                    </p>
                    <p className="mt-0.5 text-[11px] text-[var(--elly-muted)]">{item.subtitle}</p>
                  </button>
                ))}
              </div>
            </div>

            <div>
              <h3 className="text-sm font-semibold text-[var(--elly-text)]">
                Liberdade criativa
              </h3>
              <div className="flex flex-wrap gap-2 mt-2">
                {CREATIVE_FREEDOM_LEVELS.map((lvl) => (
                  <button
                    key={lvl.id}
                    type="button"
                    onClick={() => setCreativeFreedom(lvl.id)}
                    className={`min-h-[38px] rounded-xl border px-3 py-1.5 text-xs font-medium ${
                      creativeFreedom === lvl.id
                        ? 'border-purple-500 bg-purple-600/20 text-purple-200'
                        : 'border-[var(--elly-border)] bg-[var(--elly-bg)] text-[var(--elly-muted)]'
                    }`}
                  >
                    {lvl.label}
                  </button>
                ))}
              </div>
              <p className="mt-2 text-xs text-[var(--elly-muted)]">
                {CREATIVE_FREEDOM_LEVELS.find((l) => l.id === creativeFreedom)?.description}
              </p>
            </div>
          </div>

          {/* Editable Story Tags */}
          <div className="elly-card rounded-2xl p-5">
            <TagManager
              title="Tags da história (editáveis)"
              subtitle="Ative múltiplas tags e edite dentro de cada tag as instruções exatas que a IA deve seguir."
              tags={tags}
              presets={DEFAULT_STORY_TAGS}
              allowAdult20={true}
              onChange={setTags}
            />
          </div>

          {/* Optional Golden Rules (Chat & History) */}
          <details className="elly-card rounded-2xl p-5 space-y-4">
            <summary className="cursor-pointer text-sm font-semibold text-[var(--elly-text)]">
              Regras de Ouro (Chat & História) — Opcional ({chatGoldenRules.length + storyGoldenRules.length})
            </summary>
            <div className="pt-3 border-t border-[var(--elly-border)]">
              <GoldenRulesPanel
                chatRules={chatGoldenRules}
                storyRules={storyGoldenRules}
                onChangeChatRules={setChatGoldenRules}
                onChangeStoryRules={setStoryGoldenRules}
              />
            </div>
          </details>

          {/* General Files Before Starting */}
          <div className="elly-card rounded-2xl p-5">
            <GeneralFilesPicker
              files={generalFiles}
              accountFiles={accountFiles}
              onChange={setGeneralFiles}
              onSaveToAccount={onSaveToAccount}
            />
          </div>

          {/* +20 Age Gate */}
          {hasAdultRequirement && (
            <div className="rounded-2xl border border-amber-500/40 bg-amber-950/20 p-4 space-y-2">
              <div className="flex items-center gap-2 text-amber-300 text-xs font-semibold">
                <ShieldAlert className="h-4 w-4" />
                Histórias +20 — Confirmação de idade e responsabilidade
              </div>
              <p className="text-xs text-amber-100/80">
                A ELLY.ia oferece o acesso +20 para temas adultos, sombrios ou maduros entre personagens adultos sem um filtro editorial próprio. O provedor de IA e as leis aplicáveis ainda podem impor limites; conteúdos envolvendo menores são proibidos e não prometemos suporte a conteúdo sexual envolvendo incesto.
              </p>
              <label className="flex items-center gap-2 text-xs text-white pt-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={adultConfirmed}
                  onChange={(e) => setAdultConfirmed(e.target.checked)}
                  className="h-4 w-4 rounded accent-purple-500"
                />
                Confirmo que tenho 20 anos ou mais e desejo acessar narrativas maduras.
              </label>
            </div>
          )}

          {/* Instructions, Rules, Length, Perspective, Style */}
          <div className="elly-card rounded-2xl p-5 space-y-4">
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-medium text-[var(--elly-muted)]">
                  Instruções permanentes
                </label>
                <span className="font-mono-tabular text-[11px] text-[var(--elly-muted)]">
                  {permanentInstructions.length.toLocaleString('pt-BR')} caracteres
                </span>
              </div>
              <textarea
                rows={3}
                value={permanentInstructions}
                onChange={(e) => setPermanentInstructions(e.target.value)}
                placeholder="Narre em terceira pessoa. Não apresse relacionamentos. Preserve os segredos..."
                className="w-full rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] p-3 text-sm text-[var(--elly-text)] focus:border-purple-500 focus:outline-none"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-medium text-[var(--elly-muted)]">
                  Regras essenciais (prioridade máxima)
                </label>
                <span className="font-mono-tabular text-[11px] text-[var(--elly-muted)]">
                  {essentialRules.length.toLocaleString('pt-BR')} caracteres
                </span>
              </div>
              <textarea
                rows={2}
                value={essentialRules}
                onChange={(e) => setEssentialRules(e.target.value)}
                placeholder="Ex: nunca controlar minha personagem."
                className="w-full rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] p-3 text-sm text-[var(--elly-text)] focus:border-purple-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--elly-muted)] mb-2">
                Tamanho padrão das cenas
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {[
                  { id: 'curta', title: 'Curta', sub: '1 a 3 parágrafos' },
                  { id: 'media', title: 'Média', sub: '3 a 6 parágrafos' },
                  { id: 'longa', title: 'Longa', sub: '6 a 12 parágrafos' },
                  { id: 'extensa', title: 'Extensa', sub: 'Capítulo completo' },
                ].map((sz) => (
                  <button
                    key={sz.id}
                    type="button"
                    onClick={() => setResponseSize(sz.id as ResponseSize)}
                    className={`text-left rounded-xl border p-3 transition-colors ${
                      responseSize === sz.id
                        ? 'border-purple-500 bg-purple-600/20'
                        : 'border-[var(--elly-border)] bg-[var(--elly-bg)]'
                    }`}
                  >
                    <p className="text-xs font-semibold text-[var(--elly-text)]">{sz.title}</p>
                    <p className="text-[11px] text-[var(--elly-muted)]">{sz.sub}</p>
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-[var(--elly-muted)] mb-1">
                  Perspectiva padrão
                </label>
                <select
                  value={perspective}
                  onChange={(e) => setPerspective(e.target.value as Perspective)}
                  className="w-full min-h-[44px] rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] px-3 text-base sm:text-sm text-[var(--elly-text)] focus:border-purple-500 focus:outline-none"
                >
                  <option value="terceira">Terceira pessoa</option>
                  <option value="primeira">Primeira pessoa</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--elly-muted)] mb-1">
                  Estilo narrativo padrão
                </label>
                <input
                  type="text"
                  value={narrativeStyle}
                  onChange={(e) => setNarrativeStyle(e.target.value)}
                  placeholder="Sombrio, poético, cinematográfico..."
                  className="w-full min-h-[44px] rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] px-3 text-base sm:text-sm text-[var(--elly-text)] focus:border-purple-500 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--elly-muted)] mb-1">
                Limites e avisos de conteúdo desta história (opcional)
              </label>
              <textarea
                rows={2}
                value={contentWarnings}
                onChange={(e) => setContentWarnings(e.target.value)}
                placeholder="Ex: Evitar determinados gatilhos, manter foco psicológico, temas permitidos ou limites específicos..."
                className="w-full rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] p-3 text-sm text-[var(--elly-text)] focus:border-purple-500 focus:outline-none"
              />
            </div>
          </div>

          <div className="elly-card rounded-2xl p-5">
            <NarrativeCustomizationSection
              value={narrativeCustomization}
              onChange={setNarrativeCustomization}
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="elly-btn-primary w-full min-h-[48px] rounded-xl px-5 py-3 text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-60"
          >
            <Plus className="h-4 w-4" />
            {submitting ? 'Criando...' : 'Criar e começar'}
          </button>
        </form>
      </div>

      {editingInlineChar && (
        <CharacterEditorModal
          initialCharacter={editingInlineChar === 'new' ? undefined : editingInlineChar}
          titleLabel={
            editingInlineChar === 'new'
              ? 'Criar personagem nesta história'
              : `Editar ${editingInlineChar.name}`
          }
          onCancel={() => setEditingInlineChar(null)}
          onSave={async (savedChar) => {
            const isNewCharacter = editingInlineChar === 'new';
            if (isNewCharacter && onSaveCharacter) {
              await onSaveCharacter(savedChar);
            }
            setLocalExtraChars((prev) => {
              const exists = prev.some((c) => c.id === savedChar.id);
              return exists ? prev.map((c) => (c.id === savedChar.id ? savedChar : c)) : [...prev, savedChar];
            });
            setSelectedCharIds((prev) =>
              prev.includes(savedChar.id) ? prev : [...prev, savedChar.id],
            );
            setEditingInlineChar(null);
            if (!isNewCharacter) {
              setError('Alteração aplicada somente à cópia desta história.');
            }
          }}
        />
      )}
    </div>
  );
};
