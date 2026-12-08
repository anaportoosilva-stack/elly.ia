import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  Copy,
  Download,
  Edit3,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  HelpCircle,
  Info,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Star,
  Trash2,
  User,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { CHARACTER_COLOR_PALETTE } from '../data/presets';
import { api } from '../services/api';
import {
  Character,
  CharacterDossierSections,
  CharacterDeveloperFictionalInput,
  DossierOriginTag,
  DossierSectionKey,
  PublicFactClassification,
  PublicFigureCandidate,
  PublicFigureProfile,
  ReferenceUsageMode,
  RelatedPersonCandidate,
  Story,
  UserProfile,
} from '../types/elly';
import { getDefaultModelForProvider } from '../utils/apiKeyDetect';
import {
  DOSSIER_SECTION_META,
  REFERENCE_USAGE_MODES,
  buildCharacterOverviewReport,
  buildCompleteDossier,
  compileDeveloperToCharacter,
  createEmptyFictionalInput,
  detectMissingCharacterFields,
  formatDossierForExport,
  regenerateDossierSection,
  resolveCharacterDisplayName,
} from '../utils/characterDeveloper';

type WizardStep = 1 | 2 | 3 | 4 | 5 | 6 | 7;

const SUGGESTED_FIGURES = [
  'Jungkook',
  'IU',
  'Taylor Swift',
  'Neymar',
  'Zendaya',
  'Tom Holland',
];

const ORIGIN_BADGE_STYLES: Record<DossierOriginTag, string> = {
  'referência pública': 'border-sky-500/40 bg-sky-500/15 text-sky-200',
  'elemento fictício': 'border-purple-500/40 bg-purple-600/20 text-purple-200',
  'elemento narrativo': 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200',
  'não definido': 'border-amber-500/40 bg-amber-500/15 text-amber-200',
};

interface DevelopCharacterModalProps {
  profile: UserProfile;
  stories: Story[];
  initialCharacter?: Character;
  onSaveCharacter: (char: Character) => Promise<void>;
  onAttachToStories: (
    char: Character | Character[],
    storyIds: string[],
    perStoryMemoryNote?: string,
  ) => Promise<void>;
  onCreateStoryWithCharacter: (char: Character, relatedChars?: Character[]) => Promise<void>;
  onDeleteCharacter?: (id: string) => Promise<void>;
  onCancel: () => void;
  onToast: (msg: string) => void;
}

function hydrateFictionalFromCharacter(c?: Character): CharacterDeveloperFictionalInput {
  if (c?.referenceMeta?.fictionalDraft) {
    return { ...createEmptyFictionalInput(), ...c.referenceMeta.fictionalDraft };
  }
  if (!c) return createEmptyFictionalInput();
  return {
    ...createEmptyFictionalInput(),
    name: c.name || '',
    nickname: c.nickname || '',
    fictionalAge: c.age || '',
    appearance: c.physicalDescription || '',
    personality: c.personality || '',
    past: c.history || '',
    relationships: c.relationships || '',
    goals: c.objectivesAndMotivations || '',
    secrets: c.secrets || '',
    abilities: c.abilities || '',
    weaknesses: c.limits || '',
    likes: c.likes || '',
    dislikes: c.dislikes || '',
    quirks: c.vicesAndHabits || '',
    speechStyle: c.speechStyle || '',
    behaviors: c.behaviors || '',
    fictionalProfession: c.workAndCareer || '',
    workAndCareer: c.workAndCareer || '',
    wealthAndAssets: c.wealthAndAssets || '',
    storyUniverse: c.universe || '',
    psychologicalConditions: c.relevantConditions || '',
    interpretationRules: c.customPrompt || '',
    exclusiveInstructions: c.exclusiveInstructions || '',
  };
}

function downloadTextFile(filename: string, content: string, mime = 'text/plain;charset=utf-8'): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export const DevelopCharacterModal: React.FC<DevelopCharacterModalProps> = ({
  profile,
  stories,
  initialCharacter,
  onSaveCharacter,
  onAttachToStories,
  onCreateStoryWithCharacter,
  onDeleteCharacter,
  onCancel,
  onToast,
}) => {
  const isEditing = Boolean(initialCharacter);
  const [step, setStep] = useState<WizardStep>(() =>
    initialCharacter?.referenceMeta?.dossier ? 5 : initialCharacter ? 3 : 1,
  );

  // Step 1: Public figure search
  const [searchQuery, setSearchQuery] = useState(
    initialCharacter?.referenceMeta?.publicProfile?.query || '',
  );
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState('');
  const [candidates, setCandidates] = useState<PublicFigureCandidate[]>([]);
  const [loadingProfile, setLoadingProfile] = useState(false);
  const [publicProfile, setPublicProfile] = useState<PublicFigureProfile | undefined>(
    initialCharacter?.referenceMeta?.publicProfile,
  );

  // Step 3: Name mode, usage mode, fictional inputs
  const [usesRealName, setUsesRealName] = useState<boolean>(
    initialCharacter?.referenceMeta?.usesRealName ?? true,
  );
  const [usageMode, setUsageMode] = useState<ReferenceUsageMode>(
    initialCharacter?.referenceMeta?.usageMode || 'fictional_inspired',
  );
  const [fictional, setFictional] = useState<CharacterDeveloperFictionalInput>(() =>
    hydrateFictionalFromCharacter(initialCharacter),
  );

  // Step 4: Missing questions & answers
  const [answeredQuestions, setAnsweredQuestions] = useState<Record<string, string>>(
    initialCharacter?.referenceMeta?.answeredQuestions || {},
  );
  const questionSectionRef = useRef<HTMLDivElement>(null);

  // Step 5 & 6: Dossier, overview & editing
  const [dossier, setDossier] = useState<CharacterDossierSections | undefined>(
    initialCharacter?.referenceMeta?.dossier,
  );
  const [generatingDossier, setGeneratingDossier] = useState(false);
  const [regeneratingSec, setRegeneratingSec] = useState<DossierSectionKey | null>(null);
  const [overviewText, setOverviewText] = useState('');
  const [showOverviewModal, setShowOverviewModal] = useState(false);
  const [quickNewInstruction, setQuickNewInstruction] = useState('');
  const [showAddInstructionBox, setShowAddInstructionBox] = useState(false);

  // Step 7: Visuals, Control, Library & Story Integration
  const [color, setColor] = useState(initialCharacter?.color || CHARACTER_COLOR_PALETTE[0]);
  const [controlMode, setControlMode] = useState<'ai' | 'user'>(
    initialCharacter?.controlMode || 'ai',
  );
  const [favorite, setFavorite] = useState(Boolean(initialCharacter?.favorite));
  const [selectedStoryIds, setSelectedStoryIds] = useState<string[]>([]);
  const [perStoryMemoryNote, setPerStoryMemoryNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  // Expanded Public Figure Profile (2.1 - 2.17) & Related Characters
  const [showUnconfirmedSection, setShowUnconfirmedSection] = useState(true);
  const [showRelatedModal, setShowRelatedModal] = useState(false);
  const [relatedMode, setRelatedMode] = useState<'selected' | 'all_public' | 'fictional_only'>('selected');
  const [relatedCreationDetail, setRelatedCreationDetail] = useState<'full_sheet' | 'relation_only'>('full_sheet');
  const [includeConfirmedRelatedInStory, setIncludeConfirmedRelatedInStory] = useState(false);
  const [creatingRelated, setCreatingRelated] = useState(false);
  const [relatedDrafts, setRelatedDrafts] = useState<
    Array<{
      id: string;
      selected: boolean;
      name: string;
      relation: string;
      isPublicFigure: boolean;
      qid?: string;
      publicSummary?: string;
      sourceTitle?: string;
      sourceUrl?: string;
      context?: string;
      personality: string;
      storyRole: string;
      interpretationRules: string;
      confirmedRelation: boolean;
    }>
  >(() =>
    (initialCharacter?.referenceMeta?.publicProfile?.relatedPeople || []).map((rp, i) => ({
      id: `rel-${i}-${rp.qid || rp.name}`,
      selected: rp.confirmed !== false,
      name: rp.name,
      relation: rp.relation,
      isPublicFigure: rp.isPublicFigure,
      qid: rp.qid,
      publicSummary: rp.publicSummary,
      sourceTitle: rp.sourceTitle || (rp.isPublicFigure ? 'Fontes abertas (Wikidata / Wikipédia)' : 'Informação manual do usuário'),
      sourceUrl: rp.sourceUrl,
      context: rp.context,
      personality: rp.isPublicFigure ? '' : 'A definir',
      storyRole: rp.relation,
      interpretationRules: rp.isPublicFigure
        ? `Respeitar o vínculo de "${rp.relation}" com ${initialCharacter?.referenceMeta?.publicProfile?.stageName || 'a referência principal'} dentro da ficção.`
        : 'A definir',
      confirmedRelation: rp.confirmed !== false,
    })),
  );
  const [manualRelName, setManualRelName] = useState('');
  const [manualRelRole, setManualRelRole] = useState('');
  const [manualRelConfirmed, setManualRelConfirmed] = useState(true);

  const missingQuestions = useMemo(
    () => detectMissingCharacterFields({ publicProfile, fictional, answeredQuestions }),
    [publicProfile, fictional, answeredQuestions],
  );

  const resolvedDisplayName = useMemo(
    () =>
      resolveCharacterDisplayName({
        usesRealName,
        usageMode,
        publicProfile,
        fictional,
      }),
    [usesRealName, usageMode, publicProfile, fictional],
  );

  const activeStoriesForAttach = useMemo(
    () => stories.filter((s) => !s.archived && s.kind !== 'fale_comigo'),
    [stories],
  );

  const updateFictional = <K extends keyof CharacterDeveloperFictionalInput>(
    key: K,
    val: CharacterDeveloperFictionalInput[K],
  ) => {
    setFictional((prev) => ({ ...prev, [key]: val }));
  };

  const handleRunSearch = async (queryOverride?: string) => {
    const q = (queryOverride ?? searchQuery).trim();
    if (!q) {
      setSearchError('Digite o nome, profissão, banda ou país de uma pessoa pública.');
      return;
    }
    if (queryOverride) setSearchQuery(queryOverride);
    setSearching(true);
    setSearchError('');
    try {
      const res = await api.searchCelebrities(q);
      setCandidates(res.candidates || []);
      if (!res.candidates || res.candidates.length === 0) {
        setSearchError(
          'Nenhum resultado confirmado em fontes abertas para esta busca. Você pode tentar outro termo ou continuar criando um personagem sem dados confirmados.',
        );
      }
    } catch (err) {
      setSearchError(
        err instanceof Error
          ? err.message
          : 'Não foi possível consultar as fontes abertas no momento.',
      );
    } finally {
      setSearching(false);
    }
  };

  const handleSelectCandidate = async (candidate: PublicFigureCandidate) => {
    setLoadingProfile(true);
    setSearchError('');
    try {
      const res = await api.getCelebrityProfile({
        q: searchQuery || candidate.title,
        title: candidate.title,
        lang: candidate.lang,
        qid: candidate.qid,
      });
      setPublicProfile(res.profile);
      setRelatedDrafts(
        (res.profile.relatedPeople || []).map((rp: RelatedPersonCandidate, idx: number) => ({
          id: `rel-${Date.now()}-${idx}`,
          selected: rp.isPublicFigure && rp.confirmed !== false,
          name: rp.name,
          relation: rp.relation,
          isPublicFigure: rp.isPublicFigure,
          qid: rp.qid,
          publicSummary: rp.publicSummary,
          sourceTitle: rp.sourceTitle || (rp.isPublicFigure ? 'Wikidata / Wikipédia' : 'Fonte aberta'),
          sourceUrl: rp.sourceUrl,
          context: rp.context,
          personality: rp.isPublicFigure ? '' : 'A definir',
          storyRole: rp.relation,
          interpretationRules: rp.isPublicFigure
            ? `Manter vínculo fictício (${rp.relation}) coerente com a narrativa.`
            : 'A definir',
          confirmedRelation: rp.confirmed !== false,
        })),
      );
      if (usesRealName && !fictional.name.trim() && res.profile.verificationStatus !== 'unconfirmed') {
        setFictional((prev) => ({ ...prev, name: res.profile.stageName }));
      }
      setStep(2);
    } catch (err) {
      setSearchError(
        err instanceof Error ? err.message : 'Erro ao carregar dados públicos verificados.',
      );
    } finally {
      setLoadingProfile(false);
    }
  };

  const handleContinueUnconfirmed = () => {
    const q = searchQuery.trim() || 'Referência manual';
    setPublicProfile({
      query: q,
      fullName: 'Não confirmado em fontes públicas consultadas',
      stageName: q,
      birthData: 'Não confirmado',
      originCountryCity: 'Não confirmado',
      profession: 'Não confirmado',
      field: 'Não confirmado',
      career: 'Não confirmado em fontes públicas consultadas.',
      knownWorks: [],
      groupOrOrganization: 'Não confirmado',
      languages: [],
      careerTraits: 'Não confirmado',
      artisticStyle: 'Não confirmado',
      awards: [],
      curiosities: [],
      summary:
        'Não encontramos dados confirmados em fontes públicas abertas. Nenhum fato real foi inventado — os campos abaixo serão tratados como criação fictícia.',
      sources: [],
      consultedAt: new Date().toISOString(),
      verificationStatus: 'unconfirmed',
      unconfirmedNotes: ['Dados públicos não confirmados; evitando suposições como fatos.'],
    });
    setStep(2);
  };

  const handleSwitchNameChoice = (keepReal: boolean) => {
    setUsesRealName(keepReal);
    if (keepReal) {
      if (usageMode === 'fictional_celebrity_no_real_name') {
        setUsageMode('fictional_inspired');
      }
      if (
        publicProfile?.stageName &&
        publicProfile.verificationStatus !== 'unconfirmed' &&
        !fictional.name.trim()
      ) {
        updateFictional('name', publicProfile.stageName);
      }
    } else {
      if (
        publicProfile?.stageName &&
        fictional.name.trim() === publicProfile.stageName
      ) {
        updateFictional('name', '');
      }
    }
  };

  const tryAiSectionEntries = async (
    sectionKey: DossierSectionKey,
    currentEntries: CharacterDossierSections[DossierSectionKey],
  ): Promise<Array<{ label: string; value: string; origin?: DossierOriginTag }> | undefined> => {
    try {
      const keyState = await api.getKeys();
      const activeProvider = profile.defaultProvider || 'gemini';
      const hasProviderKey = keyState.keys.some((k) => k.provider === activeProvider && k.hasKey);
      const canUseDefault = activeProvider === 'gemini' && keyState.hasDefaultGeminiKey;
      if (!hasProviderKey && !canUseDefault) {
        return undefined;
      }

      const prompt = [
        `Você é a assistente criativa da ELLY.ia montando APENAS a seção "${sectionKey}" de uma ficha de personagem fictício.`,
        `Nome na história: ${resolvedDisplayName}.`,
        `Uso da referência: ${usageMode} (usar nome real: ${usesRealName ? 'sim, em obra claramente fictícia' : 'não'}).`,
        publicProfile && publicProfile.verificationStatus !== 'unconfirmed'
          ? `Fatos públicos verificados (NUNCA invente fatos reais além disto): ${publicProfile.fullName}, ${publicProfile.profession}, ${publicProfile.originCountryCity}, estilo ${publicProfile.artisticStyle}.`
          : 'Sem dados reais confirmados: trate tudo como criação fictícia.',
        `Dados fictícios fornecidos pelo usuário: personalidade="${fictional.personality}", passado="${fictional.past}", relação com usuário="${fictional.relationToUser}", universo="${fictional.storyUniverse}", intensidade="${fictional.narrativeIntensity}", instruções exclusivas="${fictional.exclusiveInstructions}".`,
        'REGRAS: Nunca invente fatos, crimes ou diagnósticos sobre uma pessoa real. Nunca apague dados reais verificados. Para campos em que o usuário deixou em aberto, gere sugestões coerentes e envolventes marcando origin="elemento narrativo".',
        `Retorne APENAS um array JSON válido de objetos { "label": string, "value": string, "origin": "elemento fictício" | "elemento narrativo" } para estes exatos labels: ${currentEntries.map((e) => e.label).join(' | ')}`,
      ].join('\n');

      const res = await api.generate({
        provider: activeProvider,
        model: profile.defaultModel || getDefaultModelForProvider(activeProvider),
        useDefaultKey: !hasProviderKey && canUseDefault,
        systemInstruction:
          'Responda estritamente com JSON válido (um array de objetos com label, value e origin), sem blocos markdown extras se possível.',
        history: [{ role: 'user', content: prompt }],
        temperature: 0.75,
        maxTokens: 1200,
      });

      const raw = (res.text || '').trim();
      const jsonMatch = raw.match(/\[[\s\S]*\]/);
      if (!jsonMatch) return undefined;
      const parsed = JSON.parse(jsonMatch[0]);
      if (!Array.isArray(parsed)) return undefined;
      return parsed.filter((x) => x && typeof x.label === 'string' && typeof x.value === 'string');
    } catch {
      return undefined;
    }
  };

  const handleGenerateFullDossier = async () => {
    setGeneratingDossier(true);
    try {
      const base = buildCompleteDossier({
        usesRealName,
        usageMode,
        publicProfile,
        fictional,
        answeredQuestions,
      });
      setDossier(base);
      setStep(5);
    } finally {
      setGeneratingDossier(false);
    }
  };

  const handleRegenerateSection = async (section: DossierSectionKey) => {
    const activeDossier =
      dossier ||
      buildCompleteDossier({
        usesRealName,
        usageMode,
        publicProfile,
        fictional,
        answeredQuestions,
      });

    setRegeneratingSec(section);
    try {
      const aiEntries = await tryAiSectionEntries(section, activeDossier[section]);
      const updated = regenerateDossierSection({
        currentDossier: activeDossier,
        section,
        usesRealName,
        usageMode,
        publicProfile,
        fictional,
        answeredQuestions,
        aiEntries,
      });
      setDossier(updated);
      const secTitle = DOSSIER_SECTION_META.find((s) => s.key === section)?.title || section;
      onToast(`Seção "${secTitle}" regenerada sem apagar os demais campos.`);
    } finally {
      setRegeneratingSec(null);
    }
  };

  const handleUpdateDossierEntry = (
    section: DossierSectionKey,
    index: number,
    patch: Partial<{ value: string; origin: DossierOriginTag }>,
  ) => {
    if (!dossier) return;
    setDossier({
      ...dossier,
      [section]: dossier[section].map((item, idx) =>
        idx === index ? { ...item, ...patch } : item,
      ),
    });
  };

  const handleRequestOverview = () => {
    const activeDossier =
      dossier ||
      buildCompleteDossier({
        usesRealName,
        usageMode,
        publicProfile,
        fictional,
        answeredQuestions,
      });
    if (!dossier) setDossier(activeDossier);
    const report = buildCharacterOverviewReport({
      usesRealName,
      usageMode,
      publicProfile,
      fictional,
      dossier: activeDossier,
      answeredQuestions,
    });
    setOverviewText(report);
    setShowOverviewModal(true);
  };

  const buildCurrentCharacter = (override?: {
    asOriginalDuplicate?: boolean;
  }): Character => {
    const activeDossier =
      dossier ||
      buildCompleteDossier({
        usesRealName,
        usageMode,
        publicProfile,
        fictional,
        answeredQuestions,
      });

    if (override?.asOriginalDuplicate) {
      const ocName =
        fictional.nickname.trim() ||
        (usesRealName ? `${resolvedDisplayName} (Versão Original)` : resolvedDisplayName);
      const ocFictional: CharacterDeveloperFictionalInput = {
        ...fictional,
        name: ocName,
      };
      const ocDossier = buildCompleteDossier({
        usesRealName: false,
        usageMode: 'original_reference',
        publicProfile,
        fictional: ocFictional,
        answeredQuestions,
      });
      return compileDeveloperToCharacter({
        usesRealName: false,
        usageMode: 'original_reference',
        publicProfile,
        fictional: ocFictional,
        dossier: ocDossier,
        answeredQuestions,
        color,
        controlMode,
        favorite: false,
      });
    }

    return compileDeveloperToCharacter({
      existingId: initialCharacter?.id,
      usesRealName,
      usageMode,
      publicProfile,
      fictional,
      dossier: activeDossier,
      answeredQuestions,
      color,
      controlMode,
      favorite,
      existingCreatedAt: initialCharacter?.referenceMeta?.createdAt,
      existingTags: initialCharacter?.tags,
      existingAttachments: initialCharacter?.attachments,
      existingNarrativeRole: initialCharacter?.narrativeRole,
      existingNarratorPriority: initialCharacter?.narratorPriority,
      existingIsSecondary: initialCharacter?.isSecondary,
    });
  };

  const handleSaveToLibrary = async () => {
    setSaving(true);
    try {
      const compiled = buildCurrentCharacter();
      await onSaveCharacter(compiled);
      onToast(`Personagem "${compiled.name}" salvo na sua biblioteca.`);
      onCancel();
    } finally {
      setSaving(false);
    }
  };

  const buildRelatedCharactersList = async (
    targets: typeof relatedDrafts,
    mode: typeof relatedMode,
  ): Promise<Character[]> => {
    const created: Character[] = [];
    for (let i = 0; i < targets.length; i++) {
      const draft = targets[i];
      const usePublicSheet = mode !== 'fictional_only' && draft.isPublicFigure;
      let relPublicProfile: PublicFigureProfile | undefined;

      if (usePublicSheet) {
        try {
          const res = await api.getCelebrityProfile({
            q: draft.name,
            title: draft.name,
            qid: draft.qid,
          });
          relPublicProfile = res.profile;
        } catch {
          relPublicProfile = undefined;
        }
      }

      const relFictional: CharacterDeveloperFictionalInput = usePublicSheet
        ? {
            ...createEmptyFictionalInput(relPublicProfile, true),
            name: draft.name.trim(),
            personality:
              draft.personality.trim() ||
              (relPublicProfile?.publicBehavior || 'Personalidade pública observável em fontes abertas.'),
            narrativeRole: draft.storyRole.trim() || draft.relation,
            relationships: `${draft.relation} de ${resolvedDisplayName}${draft.context ? ` (${draft.context})` : ''}`,
            storyUniverse: fictional.storyUniverse || 'Ficção com referência pública',
            interpretationRules: draft.interpretationRules.trim(),
            exclusiveInstructions: draft.interpretationRules.trim(),
          }
        : {
            ...createEmptyFictionalInput(undefined, false),
            name: draft.name.trim(),
            nickname: 'A definir',
            fictionalAge: 'A definir',
            pronouns: 'A definir',
            appearance: 'A definir',
            personality:
              draft.personality.trim() && draft.personality.trim() !== 'A definir'
                ? draft.personality.trim()
                : 'A definir',
            lifeStory: 'A definir',
            past: 'A definir',
            fictionalFamily: 'A definir',
            relationships: `${draft.relation} de ${resolvedDisplayName}`,
            goals: 'A definir',
            fears: 'A definir',
            secrets: 'A definir',
            abilities: 'A definir',
            weaknesses: 'A definir',
            likes: 'A definir',
            dislikes: 'A definir',
            quirks: 'A definir',
            speechStyle: 'A definir',
            behaviors: 'A definir',
            fictionalProfession: 'A definir',
            storyUniverse: fictional.storyUniverse.trim() || 'A definir',
            narrativeRole: draft.storyRole.trim() || draft.relation || 'A definir',
            relationToUser: 'A definir',
            psychologicalConditions: 'A definir',
            romanceDramaConflictLevel: 'A definir',
            narrativeIntensity: 'A definir',
            storyTags: 'A definir',
            interpretationRules:
              draft.interpretationRules.trim() && draft.interpretationRules.trim() !== 'A definir'
                ? draft.interpretationRules.trim()
                : 'A definir',
            exclusiveInstructions:
              draft.interpretationRules.trim() && draft.interpretationRules.trim() !== 'A definir'
                ? draft.interpretationRules.trim()
                : 'A definir',
          };

      const relDossier = buildCompleteDossier({
        usesRealName: usePublicSheet,
        usageMode: usePublicSheet ? 'fictional_inspired' : 'original_reference',
        publicProfile: relPublicProfile,
        fictional: relFictional,
      });

      const relChar = compileDeveloperToCharacter({
        usesRealName: usePublicSheet,
        usageMode: usePublicSheet ? 'fictional_inspired' : 'original_reference',
        publicProfile: relPublicProfile,
        fictional: relFictional,
        dossier: relDossier,
        color: CHARACTER_COLOR_PALETTE[(i + 2) % CHARACTER_COLOR_PALETTE.length],
        controlMode: 'ai',
      });
      created.push(relChar);
    }
    return created;
  };

  const handleSaveAndAttach = async () => {
    if (selectedStoryIds.length === 0) {
      await handleSaveToLibrary();
      return;
    }
    setSaving(true);
    try {
      const compiled = buildCurrentCharacter();
      const confirmedTargets = includeConfirmedRelatedInStory
        ? relatedDrafts.filter((d) => d.selected && d.name.trim() && d.confirmedRelation)
        : [];

      let extraChars: Character[] = [];
      if (confirmedTargets.length > 0 && relatedCreationDetail === 'full_sheet') {
        extraChars = await buildRelatedCharactersList(confirmedTargets, relatedMode);
        for (const rc of extraChars) {
          await onSaveCharacter(rc);
        }
      } else if (confirmedTargets.length > 0 && relatedCreationDetail === 'relation_only') {
        const relSummary = confirmedTargets.map((d) => `${d.name} (${d.relation})`).join('; ');
        compiled.relationships = [compiled.relationships, `Relações vinculadas: ${relSummary}`]
          .filter(Boolean)
          .join('\n');
      }

      await onSaveCharacter(compiled);
      await onAttachToStories(
        [compiled, ...extraChars],
        selectedStoryIds,
        perStoryMemoryNote.trim(),
      );
      onToast(
        extraChars.length > 0
          ? `"${compiled.name}" e ${extraChars.length} relacionado(s) adicionados a ${selectedStoryIds.length} história(s).`
          : `"${compiled.name}" salvo e adicionado a ${selectedStoryIds.length} história(s) com cópia independente.`,
      );
      onCancel();
    } finally {
      setSaving(false);
    }
  };

  const handleCreateNewStory = async () => {
    setSaving(true);
    try {
      const compiled = buildCurrentCharacter();
      const confirmedTargets = includeConfirmedRelatedInStory
        ? relatedDrafts.filter((d) => d.selected && d.name.trim() && d.confirmedRelation)
        : [];
      let extraChars: Character[] = [];
      if (confirmedTargets.length > 0 && relatedCreationDetail === 'full_sheet') {
        extraChars = await buildRelatedCharactersList(confirmedTargets, relatedMode);
        for (const rc of extraChars) {
          await onSaveCharacter(rc);
        }
      } else if (confirmedTargets.length > 0 && relatedCreationDetail === 'relation_only') {
        const relSummary = confirmedTargets.map((d) => `${d.name} (${d.relation})`).join('; ');
        compiled.relationships = [compiled.relationships, `Relações vinculadas: ${relSummary}`]
          .filter(Boolean)
          .join('\n');
      }

      await onSaveCharacter(compiled);
      await onCreateStoryWithCharacter(compiled, extraChars);
    } finally {
      setSaving(false);
    }
  };

  const handleDuplicateAsOC = async () => {
    setSaving(true);
    try {
      const duplicate = buildCurrentCharacter({ asOriginalDuplicate: true });
      await onSaveCharacter(duplicate);
      onToast(`Cópia original "${duplicate.name}" criada na sua biblioteca.`);
    } finally {
      setSaving(false);
    }
  };

  const handleExportTxt = () => {
    const compiled = buildCurrentCharacter();
    const text = formatDossierForExport(compiled);
    downloadTextFile(`${compiled.name.replace(/\s+/g, '_').toLowerCase()}_ficha.txt`, text);
    onToast('Ficha exportada em TXT.');
  };

  const handleExportJson = () => {
    const compiled = buildCurrentCharacter();
    downloadTextFile(
      `${compiled.name.replace(/\s+/g, '_').toLowerCase()}_ficha.json`,
      JSON.stringify(compiled, null, 2),
      'application/json;charset=utf-8',
    );
    onToast('Ficha exportada em JSON.');
  };

  const handleConfirmCreateRelated = async () => {
    const targets =
      relatedMode === 'all_public'
        ? relatedDrafts.filter((d) => d.isPublicFigure && d.confirmedRelation)
        : relatedDrafts.filter((d) => d.selected && d.name.trim());
    if (targets.length === 0) {
      onToast('Selecione pelo menos um personagem relacionado para criar.');
      return;
    }

    setCreatingRelated(true);
    try {
      if (relatedCreationDetail === 'relation_only') {
        const summaryLines = targets
          .map(
            (d) =>
              `${d.name.trim()} — ${d.relation}${d.context ? ` (${d.context})` : ''}${d.sourceTitle ? ` [Fonte: ${d.sourceTitle}]` : ''}`,
          )
          .join('; ');
        const mergedRel = [fictional.relationships.trim(), summaryLines]
          .filter(Boolean)
          .join(' | ');
        updateFictional('relationships', mergedRel);
        if (dossier) {
          setDossier(
            regenerateDossierSection({
              currentDossier: dossier,
              section: 'relacoes',
              usesRealName,
              usageMode,
              publicProfile,
              fictional: { ...fictional, relationships: mergedRel },
              answeredQuestions,
            }),
          );
        }
        setShowRelatedModal(false);
        onToast(`${targets.length} relação(ões) vinculada(s) à ficha principal sem criar fichas separadas.`);
        return;
      }

      const createdChars = await buildRelatedCharactersList(targets, relatedMode);
      for (const relChar of createdChars) {
        await onSaveCharacter(relChar);
      }
      if (selectedStoryIds.length > 0 && createdChars.length > 0) {
        await onAttachToStories(createdChars, selectedStoryIds);
      }

      setShowRelatedModal(false);
      onToast(`${createdChars.length} ficha(s) de personagem(ns) relacionado(s) criada(s) com confirmação.`);
    } finally {
      setCreatingRelated(false);
    }
  };

  const stepsMeta: Array<{ id: WizardStep; label: string }> = [
    { id: 1, label: '1. Pesquisar' },
    { id: 2, label: '2. Info real' },
    { id: 3, label: '3. Personalizar' },
    { id: 4, label: '4. Faltantes' },
    { id: 5, label: '5. Ficha' },
    { id: 6, label: '6. Revisar' },
    { id: 7, label: '7. Salvar' },
  ];

  const ensuredDossier = useMemo(
    () =>
      dossier ||
      buildCompleteDossier({
        usesRealName,
        usageMode,
        publicProfile,
        fictional,
        answeredQuestions,
      }),
    [dossier, usesRealName, usageMode, publicProfile, fictional, answeredQuestions],
  );

  return (
    <>
      <div className="fixed inset-0 z-[65] overflow-y-auto bg-[var(--elly-bg)]/95 backdrop-blur-md pt-safe pb-safe">
      <div className="mx-auto max-w-4xl px-4 pt-[max(1.25rem,env(safe-area-inset-top))] pb-[calc(7rem+env(safe-area-inset-bottom))] space-y-5">
        {/* Top Bar */}
        <div className="sticky top-0 z-30 -mx-4 flex flex-wrap items-center justify-between gap-3 bg-[var(--elly-bg)]/95 px-4 py-2 backdrop-blur-md">
          <button
            type="button"
            onClick={onCancel}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium text-[var(--elly-muted)] hover:text-[var(--elly-text)] hover:bg-white/5"
          >
            <ArrowLeft className="h-4 w-4" />
            Voltar
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleRequestOverview}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-purple-500/40 bg-purple-600/15 px-3 py-1.5 text-xs font-semibold text-purple-200 hover:bg-purple-600/25"
            >
              <FileText className="h-3.5 w-3.5" />
              Solicitar informações gerais do personagem
            </button>
            <button
              type="button"
              onClick={() => setFavorite((f) => !f)}
              className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium ${
                favorite
                  ? 'border-amber-400/50 bg-amber-500/15 text-amber-300'
                  : 'border-[var(--elly-border)] text-[var(--elly-muted)]'
              }`}
            >
              <Star className={`h-4 w-4 ${favorite ? 'fill-amber-400 text-amber-400' : ''}`} />
              {favorite ? 'Favorito' : 'Favoritar'}
            </button>
          </div>
        </div>

        {/* Title */}
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-purple-400">
            ESTÚDIO DE PERSONAGENS · REFERÊNCIA + FICÇÃO
          </p>
          <h1 className="font-editorial text-2xl sm:text-3xl font-semibold text-[var(--elly-text)] mt-0.5">
            {isEditing ? `Desenvolver / Editar: ${resolvedDisplayName}` : 'Desenvolver personagem'}
          </h1>
          <p className="text-xs text-[var(--elly-muted)] mt-1">
            Pesquise uma pessoa pública em fontes abertas verificadas, separe fatos reais de criação autoral e monte uma ficha completa de RPG e narrativa.
          </p>
        </div>

        {/* Step Navigation */}
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
          {stepsMeta.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => {
                if ((s.id === 5 || s.id === 6) && !dossier) {
                  setDossier(
                    buildCompleteDossier({
                      usesRealName,
                      usageMode,
                      publicProfile,
                      fictional,
                      answeredQuestions,
                    }),
                  );
                }
                setStep(s.id);
              }}
              className={`min-h-[38px] rounded-xl px-3.5 py-1.5 text-xs font-medium border transition-colors whitespace-nowrap shrink-0 ${
                step === s.id
                  ? 'border-purple-500 bg-purple-600/25 text-white'
                  : 'border-[var(--elly-border)] bg-[var(--elly-surface)] text-[var(--elly-muted)] hover:text-[var(--elly-text)]'
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>

        {/* STEP 1: PESQUISA DE PESSOAS FAMOSAS */}
        {step === 1 && (
          <div className="space-y-4">
            <div className="elly-card rounded-2xl p-5 space-y-4">
              <div>
                <h2 className="text-base font-semibold text-[var(--elly-text)]">
                  Pesquise uma pessoa famosa ou figura pública
                </h2>
                <p className="text-xs text-[var(--elly-muted)] mt-1">
                  Pesquise por nome completo, nome artístico, profissão, país, área de atuação, grupo, banda, equipe, organização ou personagens públicos conhecidos.
                </p>
              </div>

              <div className="flex flex-col sm:flex-row gap-2.5">
                <div className="relative flex-1">
                  <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--elly-muted)]" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleRunSearch();
                      }
                    }}
                    placeholder="Pesquise uma celebridade ou pessoa famosa"
                    className="w-full min-h-[46px] rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] pl-10 pr-4 text-sm text-[var(--elly-text)] focus:border-purple-500 focus:outline-none"
                  />
                </div>
                <button
                  type="button"
                  disabled={searching}
                  onClick={() => handleRunSearch()}
                  className="elly-btn-primary min-h-[46px] rounded-xl px-5 text-sm font-semibold inline-flex items-center justify-center gap-2 shrink-0 disabled:opacity-60"
                >
                  {searching ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
                  Pesquisar
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] text-[var(--elly-muted)]">Exemplos:</span>
                {SUGGESTED_FIGURES.map((name) => (
                  <button
                    key={name}
                    type="button"
                    onClick={() => handleRunSearch(name)}
                    className="rounded-lg border border-[var(--elly-border)] bg-[var(--elly-bg)] px-2.5 py-1 text-xs text-purple-200 hover:border-purple-500/60"
                  >
                    {name}
                  </button>
                ))}
              </div>

              {searchError && (
                <div className="rounded-xl border border-amber-500/40 bg-amber-950/20 p-3.5 text-xs text-amber-200 space-y-2">
                  <p>{searchError}</p>
                  <button
                    type="button"
                    onClick={handleContinueUnconfirmed}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-amber-400/50 bg-amber-500/15 px-3 text-xs font-semibold text-amber-100"
                  >
                    Continuar sem dados confirmados (100% fictício)
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
            </div>

            {loadingProfile && (
              <div className="elly-card rounded-2xl p-6 flex items-center justify-center gap-3 text-sm text-purple-200">
                <Loader2 className="h-5 w-5 animate-spin" />
                Consultando fontes públicas abertas e verificando referências...
              </div>
            )}

            {candidates.length > 0 && !loadingProfile && (
              <div className="space-y-3">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--elly-muted)]">
                  Resultados encontrados em fontes abertas ({candidates.length})
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {candidates.map((cand) => (
                    <button
                      key={cand.id}
                      type="button"
                      onClick={() => handleSelectCandidate(cand)}
                      className="elly-card rounded-2xl p-4 text-left hover:border-purple-500/60 transition-colors flex items-start gap-3"
                    >
                      {cand.thumbnail ? (
                        <img
                          src={cand.thumbnail}
                          alt={cand.title}
                          className="h-14 w-14 rounded-xl object-cover shrink-0 border border-[var(--elly-border)]"
                        />
                      ) : (
                        <div className="h-14 w-14 rounded-xl bg-purple-600/15 flex items-center justify-center text-purple-300 shrink-0">
                          <User className="h-6 w-6" />
                        </div>
                      )}
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-sm font-semibold text-[var(--elly-text)] truncate">
                            {cand.title}
                          </p>
                          <span className="rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase bg-purple-600/20 text-purple-200 shrink-0">
                            {cand.lang}
                          </span>
                        </div>
                        {cand.description && (
                          <p className="text-xs font-medium text-purple-300 truncate">
                            {cand.description}
                          </p>
                        )}
                        <p className="text-xs text-[var(--elly-muted)] line-clamp-2">
                          {cand.extract || 'Abrir perfil público verificado'}
                        </p>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="flex justify-end">
              <button
                type="button"
                onClick={handleContinueUnconfirmed}
                className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-[var(--elly-border)] px-4 text-xs font-medium text-[var(--elly-muted)] hover:text-[var(--elly-text)]"
              >
                Pular busca e criar sem confirmação pública
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* STEP 2: PERFIL AMPLIADO (2.1 - 2.17), PERSONAGENS RELACIONADOS & SEPARAÇÃO EM 3 BLOCOS */}
        {step === 2 && (
          <div className="space-y-5">
            {/* Aviso de uso de referência */}
            <div className="rounded-2xl border border-sky-500/40 bg-sky-950/25 p-5 space-y-3">
              <div className="flex items-start gap-2.5">
                <ShieldCheck className="h-5 w-5 text-sky-300 shrink-0 mt-0.5" />
                <div className="space-y-2">
                  <p className="text-xs sm:text-sm font-medium text-sky-100 leading-relaxed">
                    “Este perfil usa informações públicas apenas como referência criativa. Os acontecimentos, diálogos e características fictícias pertencem à história e não afirmam fatos sobre a pessoa real.”
                  </p>
                  <ul className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px] text-sky-200/85 list-disc pl-4">
                    <li>Cada dado indica fonte, data da consulta, confiança e classificação.</li>
                    <li>Lacunas nunca são preenchidas com invenções (“Não encontrado” / “Não divulgado publicamente”).</li>
                    <li>Não afirmamos diagnósticos, crimes, acusações sem decisão legal ou vida íntima privada.</li>
                    <li>Você pode ocultar completamente a área de informações não confirmadas.</li>
                  </ul>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              {/* Área 1: Perfil Público Ampliado 2.1 - 2.17 */}
              <section className="lg:col-span-8 elly-card rounded-2xl p-5 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--elly-border)] pb-3">
                  <div>
                    <span className="inline-flex items-center gap-1 rounded-md border border-sky-500/40 bg-sky-500/15 px-2 py-0.5 text-[11px] font-semibold text-sky-200">
                      Perfil ampliado · Fontes abertas verificáveis
                    </span>
                    <h2 className="text-lg font-semibold text-[var(--elly-text)] mt-1">
                      Informações reais (2.1 – 2.17)
                    </h2>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setShowUnconfirmedSection((v) => !v)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/35 bg-amber-950/20 px-3 py-1.5 text-[11px] font-medium text-amber-200 hover:bg-amber-950/40"
                    >
                      {showUnconfirmedSection ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                      {showUnconfirmedSection ? 'Ocultar não confirmadas' : 'Mostrar não confirmadas'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setStep(1)}
                      className="rounded-xl border border-[var(--elly-border)] px-3 py-1.5 text-xs font-medium text-purple-300 hover:border-purple-500/50"
                    >
                      Trocar pesquisa
                    </button>
                  </div>
                </div>

                {!publicProfile ? (
                  <p className="text-xs text-[var(--elly-muted)]">
                    Nenhuma pessoa pública selecionada. Volte à pesquisa ou prossiga criando um personagem 100% fictício.
                  </p>
                ) : (
                  <div className="space-y-4">
                    {/* Header Cartão */}
                    <div className="flex items-start gap-4">
                      {publicProfile.imageUrl && (
                        <img
                          src={publicProfile.imageUrl}
                          alt={publicProfile.stageName}
                          className="h-20 w-20 rounded-2xl object-cover border border-[var(--elly-border)] shrink-0"
                        />
                      )}
                      <div className="space-y-1 min-w-0">
                        <p className="text-base font-semibold text-white">
                          {publicProfile.stageName}
                        </p>
                        <p className="text-xs text-[var(--elly-muted)]">
                          Nome completo: <span className="text-[var(--elly-text)]">{publicProfile.fullName}</span>
                        </p>
                        <p className="text-[11px] text-sky-300">
                          Data da consulta: {new Date(publicProfile.consultedAt).toLocaleString('pt-BR')} ·{' '}
                          Confiança:{' '}
                          {publicProfile.verificationStatus === 'verified'
                            ? 'Alta (fontes estruturadas)'
                            : publicProfile.verificationStatus === 'partial'
                              ? 'Parcial'
                              : 'Não confirmado'}
                        </p>
                      </div>
                    </div>

                    {publicProfile.summary && (
                      <p className="text-xs leading-relaxed text-[#D7CBEB] rounded-xl bg-[var(--elly-bg)] p-3 border border-[var(--elly-border)]">
                        {publicProfile.summary}
                      </p>
                    )}

                    {/* Seções 2.1 - 2.17 */}
                    {(() => {
                      const fmtVal = (v: string | undefined, fallback = 'Não divulgado publicamente') =>
                        v && v.trim() ? v : fallback;
                      const fmtArr = (arr: string[] | undefined, fallback = 'Não divulgado publicamente') =>
                        arr && arr.length > 0 ? arr.join(' · ') : fallback;
                      const confidenceLabel =
                        publicProfile.verificationStatus === 'verified'
                          ? 'Alta (fontes abertas estruturadas)'
                          : publicProfile.verificationStatus === 'partial'
                            ? 'Média / parcial'
                            : 'Baixa / não confirmado';

                      const badgeClass = (cls: PublicFactClassification) => {
                        if (cls === 'fato confirmado') return 'border-sky-500/40 bg-sky-500/15 text-sky-200';
                        if (cls === 'estimativa pública') return 'border-amber-500/40 bg-amber-500/15 text-amber-200';
                        if (cls === 'declaração da própria pessoa') return 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200';
                        return 'border-rose-500/40 bg-rose-500/15 text-rose-200';
                      };

                      const sectionsList: Array<{
                        code: string;
                        title: string;
                        classification: PublicFactClassification;
                        confidence: string;
                        note?: string;
                        rows: Array<{ label: string; value: string }>;
                      }> = [
                        {
                          code: '2.1',
                          title: 'Perfil básico',
                          classification:
                            publicProfile.verificationStatus === 'unconfirmed'
                              ? 'informação não confirmada'
                              : 'fato confirmado',
                          confidence: confidenceLabel,
                          rows: [
                            { label: 'Nome completo', value: fmtVal(publicProfile.fullName, 'Não encontrado') },
                            { label: 'Nome artístico', value: fmtVal(publicProfile.stageName, 'Não encontrado') },
                            { label: 'Idade atual (com data da consulta)', value: fmtVal(publicProfile.ageWithDate, 'Não confirmado') },
                            { label: 'Data e local de nascimento', value: [fmtVal(publicProfile.birthData, 'Não confirmado'), fmtVal(publicProfile.originCountryCity, 'Não divulgado publicamente')].join(' · ') },
                            { label: 'Nacionalidade', value: fmtVal(publicProfile.nationality || publicProfile.originCountryCity, 'Não confirmado') },
                            { label: 'Signo (calculado da data confirmada)', value: fmtVal(publicProfile.zodiacSign, 'Não confirmado') },
                            { label: 'Altura (fonte pública confiável)', value: fmtVal(publicProfile.height) },
                            { label: 'Peso (somente divulgação oficial, sem estimativa visual)', value: fmtVal(publicProfile.weight) },
                            { label: 'Tipo físico (descrição neutra)', value: fmtVal(publicProfile.bodyType) },
                            { label: 'Idiomas', value: fmtArr(publicProfile.languages, 'Não confirmado') },
                          ],
                        },
                        {
                          code: '2.2',
                          title: 'Aparência física detalhada',
                          classification: publicProfile.imageUrl ? 'fato confirmado' : 'informação não confirmada',
                          confidence: publicProfile.imageUrl ? 'Visual público disponível' : 'Não confirmado',
                          note: 'Sem julgamento de beleza, avaliação sexualizada, diagnóstico ou dedução de características íntimas por fotos.',
                          rows: [
                            { label: 'Formato geral do rosto e características visuais públicas', value: fmtVal(publicProfile.appearanceDetails) },
                            { label: 'Estilo visual e estilo de roupas', value: fmtVal(publicProfile.artisticStyle && !publicProfile.artisticStyle.includes('Não especificado') ? publicProfile.artisticStyle : undefined) },
                            { label: 'Cabelo (conforme aparições públicas)', value: 'Não divulgado publicamente como traço fixo · A definir na ficção' },
                            { label: 'Tatuagens e piercings publicamente confirmados', value: 'Não divulgado publicamente nas fontes estruturadas · A definir' },
                            { label: 'Cicatrizes públicas e detalhes únicos', value: 'Não divulgado publicamente' },
                            { label: 'Maneirismos observáveis em entrevistas/apresentações', value: 'Não confirmado em metadados estruturados · A definir' },
                          ],
                        },
                        {
                          code: '2.3',
                          title: 'Personalidade e comportamento público',
                          classification: publicProfile.verificationStatus === 'unconfirmed' ? 'informação não confirmada' : 'fato confirmado',
                          confidence: confidenceLabel,
                          note: 'A imagem pública observável não representa necessariamente a personalidade privada.',
                          rows: [
                            { label: 'Traços dominantes e temperamento observados publicamente', value: fmtVal(publicProfile.publicBehavior) },
                            { label: 'Hábitos e valores declarados publicamente', value: 'Não encontrado em registros estruturados · Não inferir sentimentos privados' },
                            { label: 'Como fala sobre fama, dinheiro e carreira', value: 'Não encontrado sem entrevista direta citada' },
                            { label: 'Limites conhecidos de exposição', value: 'Respeitar reserva privada fora de declarações públicas' },
                          ],
                        },
                        {
                          code: '2.4',
                          title: 'Trabalho e carreira',
                          classification: publicProfile.verificationStatus === 'unconfirmed' ? 'informação não confirmada' : 'fato confirmado',
                          confidence: confidenceLabel,
                          note: 'Diferencia estritamente projetos confirmados, anunciados e rumores.',
                          rows: [
                            { label: 'Profissão e área', value: `${fmtVal(publicProfile.profession, 'Não encontrado')} · ${fmtVal(publicProfile.field, 'Não encontrado')}` },
                            { label: 'Empresas públicas ou negócios associados', value: fmtArr(publicProfile.businesses) },
                            { label: 'Grupos, bandas, equipes ou organizações', value: fmtVal(publicProfile.groupOrOrganization, 'Não confirmado') },
                            { label: 'Trabalhos conhecidos [confirmado]', value: fmtArr(publicProfile.knownWorks, 'Não confirmado em fontes consultadas') },
                            { label: 'Prêmios e conquistas públicas [confirmado]', value: fmtArr(publicProfile.awards, 'Não confirmado em fontes consultadas') },
                            { label: 'Fontes de renda divulgadas e trajetória', value: fmtVal(publicProfile.career, 'Não encontrado') },
                            { label: 'Projetos atuais confirmados & futuros anunciados oficialmente', value: 'Consultar fontes linkadas abaixo; projetos especulados não são tratados como confirmados' },
                            { label: 'Parcerias e contratos publicamente confirmados', value: fmtArr(publicProfile.businesses, 'Não divulgado publicamente') },
                          ],
                        },
                        {
                          code: '2.5',
                          title: 'Riqueza e patrimônio',
                          classification: 'estimativa pública',
                          confidence: 'Somente estimativas públicas datadas',
                          note: 'Nunca exibe endereço, localização atual, matrícula, documentos, contas ou patrimônio oculto.',
                          rows: [
                            { label: 'Estimativas públicas de patrimônio líquido (com data e fonte)', value: fmtVal(publicProfile.financialInfo) },
                            { label: 'Imóveis publicamente divulgados', value: 'Não divulgado publicamente' },
                            { label: 'Carros, jatos, barcos ou outros bens confirmados', value: 'Não divulgado publicamente' },
                            { label: 'Investimentos, coleções e hábitos de consumo declarados', value: fmtArr(publicProfile.businesses, 'Não divulgado publicamente') },
                          ],
                        },
                        {
                          code: '2.6',
                          title: 'Família',
                          classification: publicProfile.family?.length ? 'fato confirmado' : 'informação não confirmada',
                          confidence: publicProfile.family?.length ? 'Alta (Wikidata)' : 'Não divulgado publicamente',
                          note: 'Nunca pesquisa nem expõe endereço, telefone, documentos, escola ou localização de familiares não públicos.',
                          rows: [
                            {
                              label: 'Pais, irmãos, filhos, cônjuge e parentes publicamente confirmados',
                              value: fmtArr(publicProfile.family),
                            },
                          ],
                        },
                        {
                          code: '2.8',
                          title: 'Amigos próximos e círculo social',
                          classification: publicProfile.socialCircle?.length ? 'fato confirmado' : 'informação não confirmada',
                          confidence: publicProfile.socialCircle?.length ? 'Confirmado em fontes abertas' : 'Não confirmado',
                          note: 'Não transforma rumores, fotos ou aparições casuais em confirmação de amizade.',
                          rows: [
                            {
                              label: 'Grupos associados, colegas de trabalho e círculo público confirmado',
                              value: fmtArr(publicProfile.socialCircle),
                            },
                          ],
                        },
                        {
                          code: '2.10 – 2.11',
                          title: 'Relacionamentos amorosos & Ex-parceiros',
                          classification: publicProfile.relationshipsPublic?.length ? 'fato confirmado' : 'informação não confirmada',
                          confidence: publicProfile.relationshipsPublic?.length ? 'Confirmado em registro público' : 'Não divulgado publicamente',
                          rows: [
                            { label: 'Relacionamentos publicamente confirmados e dinâmica descrita', value: fmtArr(publicProfile.relationshipsPublic) },
                            { label: 'Ex-parceiros publicamente confirmados', value: fmtArr(publicProfile.exPartners) },
                            { label: 'Motivo do término (somente se declarado publicamente)', value: 'Não divulgado publicamente (sem especulações)' },
                            { label: 'Relação atual (somente quando confirmada)', value: 'Não confirmado' },
                          ],
                        },
                        {
                          code: '2.12',
                          title: 'Problemas, polêmicas e escândalos (linha do tempo neutra)',
                          classification: publicProfile.controversies?.length ? 'fato confirmado' : 'informação não confirmada',
                          confidence: publicProfile.controversies?.length ? 'Registro público neutro' : 'Sem registros estruturados',
                          note: 'Linguagem neutra distinguindo acusação/alegação, investigação, processo, decisão judicial, retratação e rumor.',
                          rows: [
                            {
                              label: 'Processos, disputas, declarações e marcos públicos documentados',
                              value: fmtArr(publicProfile.controversies, 'Nenhum registro estruturado nas fontes abertas consultadas'),
                            },
                          ],
                        },
                        {
                          code: '2.13 – 2.14',
                          title: 'Traumas, dificuldades, vícios e comportamentos de risco',
                          classification: 'declaração da própria pessoa',
                          confidence: 'Somente declaração voluntária confirmada',
                          note: 'Sem diagnósticos, deduções por aparência/festas ou acusações sem base.',
                          rows: [
                            { label: 'Saúde física/mental, medos e fases difíceis divulgadas pela própria pessoa', value: fmtArr(publicProfile.difficultiesAndTraumas) },
                            { label: 'Uso de álcool/substâncias, medicamentos ou recuperação divulgados voluntariamente', value: fmtArr(publicProfile.addictionsAndRisks) },
                          ],
                        },
                        {
                          code: '2.15',
                          title: 'Sexualidade e vida íntima (proteção reforçada)',
                          classification: publicProfile.sexualityPublic && !publicProfile.sexualityPublic.includes('Não divulgado')
                            ? 'declaração da própria pessoa'
                            : 'informação não confirmada',
                          confidence: 'Proteção reforçada · Apenas declaração pública clara',
                          note: 'Nunca pesquisa, deduz ou inventa fetiches, práticas sexuais, histórico privado ou vazamentos.',
                          rows: [
                            {
                              label: 'Orientação, identidade de gênero ou posicionamentos declarados voluntariamente',
                              value: fmtVal(publicProfile.sexualityPublic),
                            },
                          ],
                        },
                        {
                          code: '2.16 – 2.17',
                          title: 'Curiosidades verificáveis & Perfil comportamental resumido',
                          classification: publicProfile.curiosities?.length ? 'fato confirmado' : 'informação não confirmada',
                          confidence: confidenceLabel,
                          note: 'Não afirma como fato como uma pessoa real age em situações privadas não documentadas.',
                          rows: [
                            { label: 'Curiosidades, habilidades, hobbies e citações com fonte', value: fmtArr(publicProfile.curiosities, 'Sem curiosidades extras confirmadas') },
                            { label: 'Perfil comportamental resumido (observação pública vs elemento fictício)', value: fmtVal(publicProfile.behavioralSummary, 'Não há informação confiável') },
                          ],
                        },
                      ];

                      return (
                        <div className="space-y-3">
                          {sectionsList.map((sec) => (
                            <details
                              key={sec.code}
                              open={['2.1', '2.4', '2.6', '2.8', '2.16 – 2.17'].includes(sec.code)}
                              className="rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] p-3.5"
                            >
                              <summary className="flex flex-wrap items-center justify-between gap-2 cursor-pointer list-none">
                                <span className="text-xs font-semibold text-[var(--elly-text)]">
                                  {sec.code} · {sec.title}
                                </span>
                                <span
                                  className={`rounded-md border px-2 py-0.5 text-[10px] font-medium ${badgeClass(sec.classification)}`}
                                >
                                  {sec.classification}
                                </span>
                              </summary>
                              {sec.note && (
                                <p className="mt-2 text-[11px] text-sky-200/80 italic">
                                  {sec.note}
                                </p>
                              )}
                              <div className="mt-2.5 grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                                {sec.rows.map((r) => (
                                  <div
                                    key={r.label}
                                    className="rounded-lg border border-[var(--elly-border)]/70 bg-[var(--elly-surface)]/50 p-2.5"
                                  >
                                    <p className="text-[11px] font-medium text-[var(--elly-muted)]">{r.label}</p>
                                    <p className="text-xs text-[var(--elly-text)] mt-0.5 leading-relaxed">{r.value}</p>
                                  </div>
                                ))}
                              </div>
                              <div className="mt-2.5 pt-2 border-t border-[var(--elly-border)]/50 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-[var(--elly-muted)]">
                                <span>
                                  Confiança: <strong className="text-[var(--elly-text)]">{sec.confidence}</strong>
                                </span>
                                <span>
                                  Consultado em: {new Date(publicProfile.consultedAt).toLocaleString('pt-BR')}
                                </span>
                                {publicProfile.sources.length > 0 ? (
                                  <span className="inline-flex flex-wrap items-center gap-2">
                                    Fontes:
                                    {publicProfile.sources.map((src) => (
                                      <a
                                        key={`${sec.code}-${src.url}`}
                                        href={src.url}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="inline-flex items-center gap-0.5 text-sky-300 underline hover:text-sky-200"
                                      >
                                        {src.publisher}
                                        <ExternalLink className="h-2.5 w-2.5" />
                                      </a>
                                    ))}
                                  </span>
                                ) : (
                                  <span>Fonte: Nenhuma fonte pública confirmada</span>
                                )}
                              </div>
                            </details>
                          ))}
                        </div>
                      );
                    })()}

                    {/* 2.7 & 2.9 & 4: Criação de personagens relacionados (Família, Amigos & Colegas) */}
                    <div className="rounded-2xl border border-purple-500/35 bg-purple-950/15 p-4 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h3 className="text-sm font-semibold text-white flex items-center gap-2">
                            <Users className="h-4 w-4 text-purple-300" />
                            Criar personagens relacionados (Família, Amigos & Colegas)
                          </h3>
                          <p className="text-[11px] text-[var(--elly-muted)] mt-0.5">
                            Pessoas públicas podem abrir ficha pública com fontes; pessoas não públicas geram apenas personagem fictício editável com campos como “A definir” (sem pesquisa privada).
                          </p>
                        </div>
                      </div>

                      {relatedDrafts.length > 0 ? (
                        <div className="space-y-2">
                          {relatedDrafts.map((rd) => (
                            <div
                              key={rd.id}
                              className="rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] p-3 flex flex-wrap items-start justify-between gap-2"
                            >
                              <label className="flex items-start gap-2.5 min-w-0 flex-1 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={rd.selected}
                                  onChange={(e) =>
                                    setRelatedDrafts((prev) =>
                                      prev.map((x) =>
                                        x.id === rd.id ? { ...x, selected: e.target.checked } : x,
                                      ),
                                    )
                                  }
                                  className="h-4 w-4 mt-0.5 rounded accent-purple-500 shrink-0"
                                />
                                <div className="min-w-0 space-y-0.5">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <p className="text-xs font-semibold text-white">{rd.name}</p>
                                    <span className="rounded bg-purple-600/20 px-1.5 py-0.5 text-[10px] text-purple-200">
                                      {rd.relation}
                                    </span>
                                    {!rd.confirmedRelation && (
                                      <span className="rounded border border-amber-500/40 bg-amber-500/15 px-1.5 py-0.5 text-[10px] text-amber-200">
                                        Relação não confirmada — não criar automaticamente sem confirmação
                                      </span>
                                    )}
                                  </div>
                                  <p className="text-[11px] text-[var(--elly-muted)]">
                                    {rd.isPublicFigure
                                      ? 'Pessoa pública — pode gerar ficha pública com fontes'
                                      : 'Pessoa não pública — criar apenas personagem fictício editável (campos em "A definir")'}
                                  </p>
                                  {(rd.sourceTitle || rd.sourceUrl) && (
                                    <p className="text-[10px] text-sky-300/90 flex flex-wrap items-center gap-1">
                                      <span>Fonte: {rd.sourceTitle || 'Fonte aberta'}</span>
                                      {rd.sourceUrl && (
                                        <a
                                          href={rd.sourceUrl}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          onClick={(e) => e.stopPropagation()}
                                          className="inline-flex items-center gap-0.5 underline hover:text-sky-200"
                                        >
                                          Abrir link <ExternalLink className="h-2.5 w-2.5" />
                                        </a>
                                      )}
                                    </p>
                                  )}
                                </div>
                              </label>
                              <button
                                type="button"
                                aria-label={`Cancelar ${rd.name}`}
                                onClick={() =>
                                  setRelatedDrafts((prev) => prev.filter((x) => x.id !== rd.id))
                                }
                                className="rounded-lg px-2 py-1 text-[11px] text-rose-300 hover:bg-rose-500/15"
                              >
                                Remover
                              </button>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <p className="text-[11px] text-[var(--elly-muted)]">
                          Nenhum familiar ou colega público listado nos metadados estruturados. Você pode adicionar manualmente abaixo como elemento fictício editável:
                        </p>
                      )}

                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                        <input
                          type="text"
                          value={manualRelName}
                          onChange={(e) => setManualRelName(e.target.value)}
                          placeholder="Nome (ou apelido fictício)"
                          className="sm:col-span-4 min-h-[38px] rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] px-3 text-base sm:text-xs text-[var(--elly-text)]"
                        />
                        <input
                          type="text"
                          value={manualRelRole}
                          onChange={(e) => setManualRelRole(e.target.value)}
                          placeholder="Relação (ex: Irmão, Melhor amigo)"
                          className="sm:col-span-4 min-h-[38px] rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] px-3 text-base sm:text-xs text-[var(--elly-text)]"
                        />
                        <label className="sm:col-span-2 flex items-center gap-1.5 text-[11px] text-[var(--elly-muted)] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={manualRelConfirmed}
                            onChange={(e) => setManualRelConfirmed(e.target.checked)}
                            className="h-3.5 w-3.5 accent-purple-500"
                          />
                          Confirmada
                        </label>
                        <button
                          type="button"
                          onClick={() => {
                            if (!manualRelName.trim()) return;
                            setRelatedDrafts((prev) => [
                              ...prev,
                              {
                                id: `rel-man-${Date.now()}`,
                                selected: manualRelConfirmed,
                                name: manualRelName.trim(),
                                relation: manualRelRole.trim() || 'Círculo social',
                                isPublicFigure: false,
                                sourceTitle: 'Informado manualmente pela autora',
                                personality: 'A definir',
                                storyRole: manualRelRole.trim() || 'Personagem relacionado',
                                interpretationRules: 'A definir',
                                confirmedRelation: manualRelConfirmed,
                              },
                            ]);
                            setManualRelName('');
                            setManualRelRole('');
                            setManualRelConfirmed(true);
                          }}
                          className="sm:col-span-2 min-h-[38px] rounded-xl border border-purple-500/40 bg-purple-600/20 px-3 text-xs font-semibold text-purple-200 hover:bg-purple-600/30"
                        >
                          + Adicionar
                        </button>
                      </div>

                      <div className="flex flex-wrap gap-2 pt-1">
                        <button
                          type="button"
                          disabled={relatedDrafts.length === 0}
                          onClick={() => {
                            setRelatedMode('selected');
                            setShowRelatedModal(true);
                          }}
                          className="min-h-[36px] rounded-xl border border-purple-500/40 bg-purple-600/20 px-3 text-xs font-semibold text-purple-100 disabled:opacity-40"
                        >
                          Criar personagem
                        </button>
                        <button
                          type="button"
                          disabled={!relatedDrafts.some((d) => d.isPublicFigure && d.confirmedRelation)}
                          onClick={() => {
                            setRelatedMode('all_public');
                            setShowRelatedModal(true);
                          }}
                          className="min-h-[36px] rounded-xl border border-sky-500/40 bg-sky-500/15 px-3 text-xs font-medium text-sky-200 disabled:opacity-40"
                        >
                          Criar todos os personagens públicos
                        </button>
                        <button
                          type="button"
                          disabled={relatedDrafts.length === 0}
                          onClick={() => {
                            setRelatedMode('fictional_only');
                            setShowRelatedModal(true);
                          }}
                          className="min-h-[36px] rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] px-3 text-xs font-medium text-[var(--elly-text)] disabled:opacity-40"
                        >
                          Criar versão fictícia editável
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setRelatedDrafts((prev) => prev.map((x) => ({ ...x, selected: false })));
                            setIncludeConfirmedRelatedInStory(false);
                          }}
                          className="min-h-[36px] rounded-xl border border-[var(--elly-border)] px-3 text-xs text-[var(--elly-muted)]"
                        >
                          Não adicionar
                        </button>
                      </div>
                    </div>

                    {publicProfile.sources.length > 0 && (
                      <div className="space-y-1.5 pt-2 border-t border-[var(--elly-border)]">
                        <p className="text-[11px] font-semibold text-[var(--elly-muted)]">
                          Fontes consultadas:
                        </p>
                        <div className="flex flex-wrap gap-2">
                          {publicProfile.sources.map((src) => (
                            <a
                              key={src.url}
                              href={src.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 rounded-lg border border-sky-500/30 bg-sky-500/10 px-2.5 py-1 text-xs text-sky-200 hover:bg-sky-500/20"
                            >
                              <span>{src.title}</span>
                              <ExternalLink className="h-3 w-3" />
                            </a>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* 3 Blocos separados ao final da ficha */}
                    <div className="grid grid-cols-1 gap-3 pt-2 border-t border-[var(--elly-border)]">
                      <div className="rounded-xl border border-sky-500/35 bg-sky-950/20 p-3.5 space-y-1">
                        <h4 className="text-xs font-semibold text-sky-200">
                          Dados públicos verificados
                        </h4>
                        <p className="text-[11px] text-sky-100/85">
                          Fontes: {publicProfile.sources.map((s) => s.title).join(' · ') || 'Nenhuma fonte confirmada'} · Consultado em {new Date(publicProfile.consultedAt).toLocaleString('pt-BR')}
                        </p>
                      </div>

                      {showUnconfirmedSection && (
                        <div className="rounded-xl border border-amber-500/35 bg-amber-950/20 p-3.5 space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <h4 className="text-xs font-semibold text-amber-200">
                              Dados públicos estimados ou não confirmados (Informações não confirmadas)
                            </h4>
                            <button
                              type="button"
                              onClick={() => setShowUnconfirmedSection(false)}
                              className="text-[10px] text-amber-300 underline"
                            >
                              Ocultar seção
                            </button>
                          </div>
                          {publicProfile.unconfirmedNotes.map((n, i) => (
                            <p key={i} className="text-[11px] text-amber-100/85">• {n}</p>
                          ))}
                          {(publicProfile.unconfirmedRumors || []).length > 0 &&
                            publicProfile.unconfirmedRumors?.map((rumor, idx) => (
                              <p key={idx} className="text-[11px] text-amber-100/85">• Rumor não confirmado: {rumor}</p>
                            ))}
                        </div>
                      )}

                      <div className="rounded-xl border border-purple-500/35 bg-purple-950/20 p-3.5 space-y-1">
                        <h4 className="text-xs font-semibold text-purple-200">
                          Elementos fictícios da história
                        </h4>
                        <p className="text-[11px] text-purple-100/85">
                          Todos os traços editáveis, universo, segredos, relações fictícias e cenas construídos a partir da próxima etapa pertencem exclusivamente à narrativa e nunca são afirmados como fatos sobre a pessoa real.
                        </p>
                      </div>
                    </div>
                  </div>
                )}
              </section>

              {/* Área 2: Elementos fictícios (Resumo separado) */}
              <aside className="lg:col-span-4 elly-card rounded-2xl p-5 space-y-4 self-start">
                <div>
                  <span className="inline-flex items-center gap-1 rounded-md border border-purple-500/40 bg-purple-600/20 px-2 py-0.5 text-[11px] font-semibold text-purple-200">
                    Criação do usuário
                  </span>
                  <h2 className="text-lg font-semibold text-[var(--elly-text)] mt-1">
                    Elementos fictícios
                  </h2>
                  <p className="text-xs text-[var(--elly-muted)] mt-1">
                    Os campos abaixo pertencem exclusivamente ao seu personagem na história e nunca são misturados aos fatos reais sem marcação de origem.
                  </p>
                </div>

                <div className="space-y-2 text-xs">
                  <div className="rounded-xl border border-dashed border-purple-500/40 bg-[var(--elly-bg)] p-3">
                    <p className="text-[11px] text-purple-300">Nome na história</p>
                    <p className="font-medium text-white mt-0.5">
                      {resolvedDisplayName || 'A definir na próxima etapa'}
                    </p>
                  </div>
                  <div className="rounded-xl border border-dashed border-purple-500/40 bg-[var(--elly-bg)] p-3">
                    <p className="text-[11px] text-purple-300">Universo, passado & relações</p>
                    <p className="text-[var(--elly-muted)] mt-0.5">
                      {fictional.storyUniverse || 'Aguardando preenchimento em "Personalize seu personagem"'}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setStep(3)}
                  className="elly-btn-primary w-full min-h-[46px] rounded-xl text-sm font-semibold flex items-center justify-center gap-2"
                >
                  Personalize seu personagem
                  <ArrowRight className="h-4 w-4" />
                </button>
              </aside>
            </div>
          </div>
        )}

        {/* STEP 3: PERSONALIZE SEU PERSONAGEM + ESCOLHA NOME REAL VS FICTÍCIO */}
        {step === 3 && (
          <div className="space-y-5">
            {/* Escolha entre pessoa real e personagem fictício */}
            <div className="elly-card rounded-2xl p-5 space-y-4">
              <div>
                <h2 className="text-base font-semibold text-[var(--elly-text)]">
                  Uso do nome e identidade na história
                </h2>
                <p className="text-xs text-[var(--elly-muted)] mt-0.5">
                  Escolha se você quer manter o nome da pessoa pública em uma obra fictícia ou criar uma versão alternativa/original. A ELLY.ia nunca substitui o nome escolhido sem o seu comando.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => handleSwitchNameChoice(true)}
                  className={`rounded-xl border p-4 text-left transition-colors ${
                    usesRealName
                      ? 'border-purple-500 bg-purple-600/20'
                      : 'border-[var(--elly-border)] bg-[var(--elly-bg)]'
                  }`}
                >
                  <p className="text-sm font-semibold text-white">Usar o nome real na história</p>
                  <p className="text-xs text-[var(--elly-muted)] mt-1">
                    Mantém o nome público como personagem dentro de uma obra claramente declarada como ficção.
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => handleSwitchNameChoice(false)}
                  className={`rounded-xl border p-4 text-left transition-colors ${
                    !usesRealName
                      ? 'border-purple-500 bg-purple-600/20'
                      : 'border-[var(--elly-border)] bg-[var(--elly-bg)]'
                  }`}
                >
                  <p className="text-sm font-semibold text-white">Criar uma versão alternativa ou fictícia</p>
                  <p className="text-xs text-[var(--elly-muted)] mt-1">
                    Usa o perfil apenas como inspiração e cria um nome e identidade totalmente próprios.
                  </p>
                </button>
              </div>

              {usesRealName && (
                <div className="rounded-xl border border-sky-500/35 bg-sky-950/20 p-3 text-xs text-sky-100 flex items-start gap-2">
                  <Info className="h-4 w-4 text-sky-300 shrink-0 mt-0.5" />
                  <span>
                    “Este personagem utiliza o nome de uma pessoa pública em uma narrativa fictícia. Os acontecimentos abaixo pertencem à história e não representam fatos reais.”
                  </span>
                </div>
              )}

              {/* Como você deseja usar esta referência? (5 opções) */}
              <div className="pt-2 border-t border-[var(--elly-border)] space-y-2.5">
                <h3 className="text-sm font-semibold text-[var(--elly-text)]">
                  Como você deseja usar esta referência?
                </h3>
                <p className="text-xs text-[var(--elly-muted)]">
                  Quanto mais elementos você alterar abaixo, mais independente e original será o personagem.
                </p>
                <div className="grid grid-cols-1 gap-2">
                  {REFERENCE_USAGE_MODES.map((opt) => {
                    const active = usageMode === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          setUsageMode(opt.id);
                          if (opt.id === 'fictional_celebrity_no_real_name') {
                            handleSwitchNameChoice(false);
                          }
                        }}
                        className={`rounded-xl border p-3.5 text-left transition-colors ${
                          active
                            ? 'border-purple-500 bg-purple-600/20'
                            : 'border-[var(--elly-border)] bg-[var(--elly-bg)] hover:border-purple-500/40'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs sm:text-sm font-semibold text-[var(--elly-text)]">
                            {opt.label}
                          </span>
                          {opt.recommended && (
                            <span className="rounded-md bg-purple-600/30 px-2 py-0.5 text-[10px] font-semibold text-purple-200">
                              Recomendado
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-[var(--elly-muted)] mt-1">{opt.description}</p>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Personalize seu personagem */}
            <div className="elly-card rounded-2xl p-5 space-y-5">
              <div>
                <h2 className="font-editorial text-2xl font-semibold text-[var(--elly-text)]">
                  Personalize seu personagem
                </h2>
                <p className="text-xs text-[var(--elly-muted)] mt-0.5">
                  Preencha quantos campos fictícios desejar. Os campos vazios poderão ser respondidos na etapa seguinte ou ficarão marcados como “Elemento fictício a definir”.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {[
                  { key: 'name', label: 'Nome do personagem', placeholder: usesRealName ? 'Ex: mantém o nome real ou digite outro' : 'Ex: Kaien Vance' },
                  { key: 'nickname', label: 'Apelido', placeholder: 'Como é chamado em cenas íntimas ou informais' },
                  { key: 'fictionalAge', label: 'Idade fictícia', placeholder: 'Ex: 25 anos, adulto, imortal...' },
                  { key: 'pronouns', label: 'Pronomes', placeholder: 'ele/dele, ela/dela, elu/delu' },
                  { key: 'fictionalProfession', label: 'Profissão fictícia', placeholder: 'Ex: Vocalista secreto, agente, herdeiro da máfia...' },
                  { key: 'storyUniverse', label: 'Universo da história', placeholder: 'Ex: Contemporâneo, Dark Romance, Fantasia Urbana, AU...' },
                  { key: 'narrativeRole', label: 'Papel na narrativa', placeholder: 'Ex: Protagonista, interesse romântico, antagonista...' },
                  { key: 'relationToUser', label: 'Relação com o personagem do usuário', placeholder: 'Ex: Aliado relutante, ex-amante, guarda-costas, rival...' },
                  { key: 'romanceDramaConflictLevel', label: 'Grau de romance, drama, suspense ou conflito', placeholder: 'Ex: Slow burn intenso + suspense psicológico' },
                  { key: 'narrativeIntensity', label: 'Intensidade narrativa', placeholder: 'Ex: Nível 3 (Sombria) ou Nível 4 (Intenso +20)' },
                ].map((fld) => (
                  <div key={fld.key}>
                    <label className="block text-xs font-medium text-[var(--elly-muted)] mb-1">
                      {fld.label}
                    </label>
                    <input
                      type="text"
                      value={fictional[fld.key as keyof CharacterDeveloperFictionalInput]}
                      onChange={(e) =>
                        updateFictional(
                          fld.key as keyof CharacterDeveloperFictionalInput,
                          e.target.value,
                        )
                      }
                      placeholder={fld.placeholder}
                      className="w-full min-h-[42px] rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] px-3 text-sm text-[var(--elly-text)] focus:border-purple-500 focus:outline-none"
                    />
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {[
                  { key: 'appearance', label: 'Aparência fictícia', placeholder: 'Vestimenta, postura, cicatrizes, traços marcantes na história' },
                  { key: 'personality', label: 'Personalidade', placeholder: 'Temperamento, contradições, vulnerabilidades' },
                  { key: 'lifeStory', label: 'História de vida', placeholder: 'Trajetória construída para o universo da história' },
                  { key: 'past', label: 'Passado', placeholder: 'Eventos decisivos, infância fictícia ou traumas' },
                  { key: 'fictionalFamily', label: 'Família fictícia', placeholder: 'Pais, irmãos, linhagem ou falta dela' },
                  { key: 'relationships', label: 'Relações com outros personagens', placeholder: 'Aliados, rivais e vínculos no enredo' },
                  { key: 'goals', label: 'Objetivos', placeholder: 'O que busca conquistar nesta história' },
                  { key: 'fears', label: 'Medos', placeholder: 'O que teme perder ou revelar' },
                  { key: 'secrets', label: 'Segredos', placeholder: 'Segredos ocultos do usuário ou do mundo' },
                  { key: 'abilities', label: 'Habilidades', placeholder: 'Talentos, poderes ou perícias fictícias' },
                  { key: 'weaknesses', label: 'Fraquezas', placeholder: 'Limites físicos, morais ou emocionais' },
                  { key: 'likes', label: 'Gostos', placeholder: 'Prazeres, lugares, hábitos apreciados' },
                  { key: 'dislikes', label: 'Aversões', placeholder: 'O que irrita, assusta ou repele' },
                  { key: 'quirks', label: 'Manias', placeholder: 'Tiques, rituais, gestos repetitivos' },
                  { key: 'speechStyle', label: 'Forma de falar', placeholder: 'Tom de voz, ritmo, gírias, formalidade' },
                  { key: 'behaviors', label: 'Comportamentos', placeholder: 'Reações sob tensão, carinho ou confronto' },
                  {
                    key: 'psychologicalConditions',
                    label: 'Condições ou características psicológicas fictícias (tratadas com responsabilidade)',
                    placeholder: 'Ex: Insônia severa, paranoia, ansiedade social fictícia...',
                  },
                  { key: 'storyTags', label: 'Tags da história', placeholder: 'Ex: Enemies to Lovers, +20, Dark Romance, Suspense' },
                ].map((area) => (
                  <div key={area.key}>
                    <label className="block text-xs font-medium text-[var(--elly-muted)] mb-1">
                      {area.label}
                    </label>
                    <textarea
                      rows={2}
                      value={fictional[area.key as keyof CharacterDeveloperFictionalInput]}
                      onChange={(e) =>
                        updateFictional(
                          area.key as keyof CharacterDeveloperFictionalInput,
                          e.target.value,
                        )
                      }
                      placeholder={area.placeholder}
                      className="w-full rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] p-3 text-sm text-[var(--elly-text)] focus:border-purple-500 focus:outline-none"
                    />
                  </div>
                ))}
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--elly-muted)] mb-1">
                  Regras específicas para interpretação
                </label>
                <textarea
                  rows={2}
                  value={fictional.interpretationRules}
                  onChange={(e) => updateFictional('interpretationRules', e.target.value)}
                  placeholder="Limites específicos, o que nunca fazer em cena, ritmo de evolução..."
                  className="w-full rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] p-3 text-sm text-[var(--elly-text)] focus:border-purple-500 focus:outline-none"
                />
              </div>

              {/* Grande campo obrigatório: Instruções exclusivas deste personagem */}
              <div className="rounded-2xl border border-purple-500/40 bg-purple-950/20 p-4 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-sm font-semibold text-purple-200">
                    Instruções exclusivas deste personagem
                  </label>
                  <span className="font-mono-tabular text-[11px] text-[var(--elly-muted)]">
                    {fictional.exclusiveInstructions.length.toLocaleString('pt-BR')} caracteres
                  </span>
                </div>
                <textarea
                  rows={5}
                  value={fictional.exclusiveInstructions}
                  onChange={(e) => updateFictional('exclusiveInstructions', e.target.value)}
                  placeholder="Descreva como a ELLY.ia deve interpretar este personagem em sua história. Inclui personalidade, tom de voz, comportamento, relação com os demais personagens e regras que devem ser respeitadas."
                  className="w-full rounded-xl border border-purple-500/30 bg-[var(--elly-bg)] p-3.5 text-sm text-[var(--elly-text)] focus:border-purple-400 focus:outline-none"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => setStep(2)}
                className="min-h-[44px] rounded-xl border border-[var(--elly-border)] px-4 text-xs font-medium text-[var(--elly-muted)] hover:text-[var(--elly-text)]"
              >
                Voltar às informações reais
              </button>
              <button
                type="button"
                onClick={() => setStep(4)}
                className="elly-btn-primary min-h-[46px] rounded-xl px-6 text-sm font-semibold inline-flex items-center gap-2"
              >
                Verificar informações faltantes
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}

        {/* STEP 4: DETECÇÃO DE INFORMAÇÕES QUE FALTAM PARA CONCLUIR */}
        {step === 4 && (
          <div className="space-y-5">
            <div ref={questionSectionRef} className="elly-card rounded-2xl p-5 space-y-4">
              <div className="flex items-start gap-3">
                <HelpCircle className="h-5 w-5 text-purple-400 shrink-0 mt-0.5" />
                <div>
                  <h2 className="text-lg font-semibold text-[var(--elly-text)]">
                    Informações que faltam para concluir o personagem
                  </h2>
                  <p className="text-xs text-[var(--elly-muted)] mt-1">
                    {missingQuestions.length > 0
                      ? `Identificamos ${missingQuestions.length} ponto(s) em aberto que deixam a interpretação ainda mais precisa. Você pode responder abaixo, pular por enquanto ou gerar agora mesmo.`
                      : 'Todos os pontos principais já estão preenchidos! Você pode gerar a ficha completa agora.'}
                  </p>
                </div>
              </div>

              {missingQuestions.length > 0 && (
                <div className="space-y-3">
                  {missingQuestions.map((q) => (
                    <div
                      key={q.id}
                      className="rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] p-4 space-y-2"
                    >
                      <label className="block text-xs font-semibold text-[var(--elly-text)]">
                        {q.question}
                      </label>
                      <input
                        type="text"
                        value={answeredQuestions[q.id] || ''}
                        onChange={(e) => {
                          const val = e.target.value;
                          setAnsweredQuestions((prev) => ({ ...prev, [q.id]: val }));
                          updateFictional(q.fieldKey, val);
                        }}
                        placeholder={q.placeholder}
                        className="w-full min-h-[42px] rounded-xl border border-[var(--elly-border)] bg-[var(--elly-surface)] px-3 text-sm text-[var(--elly-text)] focus:border-purple-500 focus:outline-none"
                      />
                    </div>
                  ))}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2.5 pt-2">
                <button
                  type="button"
                  disabled={generatingDossier}
                  onClick={handleGenerateFullDossier}
                  className="elly-btn-primary min-h-[46px] rounded-xl px-5 text-sm font-semibold inline-flex items-center gap-2"
                >
                  {generatingDossier ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Sparkles className="h-4 w-4" />
                  )}
                  Gerar ficha completa
                </button>
                {missingQuestions.length > 0 && (
                  <>
                    <button
                      type="button"
                      onClick={() => questionSectionRef.current?.querySelector('input')?.focus()}
                      className="min-h-[44px] rounded-xl border border-purple-500/40 bg-purple-600/15 px-4 text-xs font-semibold text-purple-200"
                    >
                      Responder agora
                    </button>
                    <button
                      type="button"
                      onClick={handleGenerateFullDossier}
                      className="min-h-[44px] rounded-xl border border-[var(--elly-border)] px-4 text-xs font-medium text-[var(--elly-text)] hover:border-purple-500/40"
                    >
                      Pular por enquanto
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={handleGenerateFullDossier}
                  className="min-h-[44px] rounded-xl border border-[var(--elly-border)] px-4 text-xs font-medium text-[var(--elly-text)] hover:border-purple-500/40"
                >
                  Gerar com as informações atuais
                </button>
                <button
                  type="button"
                  onClick={() => setStep(3)}
                  className="min-h-[44px] rounded-xl border border-[var(--elly-border)] px-4 text-xs font-medium text-[var(--elly-muted)] hover:text-[var(--elly-text)]"
                >
                  Editar ficha
                </button>
              </div>
            </div>
          </div>
        )}

        {/* STEP 5 & 6: FICHA COMPLETA EM 9 SEÇÕES + REVISÃO E EDIÇÃO */}
        {(step === 5 || step === 6) && (
          <div className="space-y-5">
            {/* Toolbar de Gestão */}
            <div className="elly-card rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className="min-h-[38px] rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] px-3 text-xs font-medium text-[var(--elly-text)] hover:border-purple-500/40"
                >
                  Alterar fatos de referência
                </button>
                <button
                  type="button"
                  onClick={() => setStep(3)}
                  className="min-h-[38px] rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] px-3 text-xs font-medium text-[var(--elly-text)] hover:border-purple-500/40"
                >
                  Alterar informações fictícias
                </button>
                <button
                  type="button"
                  onClick={() => setShowAddInstructionBox((v) => !v)}
                  className="min-h-[38px] rounded-xl border border-purple-500/40 bg-purple-600/15 px-3 text-xs font-semibold text-purple-200"
                >
                  Adicionar novas instruções
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleDuplicateAsOC}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] px-3 text-xs font-medium text-[var(--elly-text)] hover:border-purple-500/50"
                >
                  <Copy className="h-3.5 w-3.5 text-purple-300" />
                  Duplicar como personagem original
                </button>
                <button
                  type="button"
                  onClick={handleExportTxt}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] px-3 text-xs font-medium text-[var(--elly-text)] hover:border-purple-500/50"
                >
                  <Download className="h-3.5 w-3.5 text-purple-300" />
                  Exportar TXT
                </button>
                <button
                  type="button"
                  onClick={handleExportJson}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] px-3 text-xs font-medium text-[var(--elly-text)] hover:border-purple-500/50"
                >
                  <Download className="h-3.5 w-3.5 text-purple-300" />
                  JSON
                </button>
              </div>
            </div>

            {showAddInstructionBox && (
              <div className="elly-card rounded-2xl p-4 space-y-2.5 border border-purple-500/40">
                <label className="block text-xs font-semibold text-purple-200">
                  Adicionar instrução exclusiva extra para {resolvedDisplayName}
                </label>
                <textarea
                  rows={3}
                  value={quickNewInstruction}
                  onChange={(e) => setQuickNewInstruction(e.target.value)}
                  placeholder="Digite uma nova regra de comportamento ou cena..."
                  className="w-full rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] p-3 text-sm text-[var(--elly-text)]"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowAddInstructionBox(false)}
                    className="rounded-xl border border-[var(--elly-border)] px-3 py-1.5 text-xs text-[var(--elly-muted)]"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (!quickNewInstruction.trim()) return;
                      const mergedInst = [
                        fictional.exclusiveInstructions.trim(),
                        quickNewInstruction.trim(),
                      ]
                        .filter(Boolean)
                        .join('\n');
                      updateFictional('exclusiveInstructions', mergedInst);
                      setDossier(
                        regenerateDossierSection({
                          currentDossier: ensuredDossier,
                          section: 'regrasInterpretacao',
                          usesRealName,
                          usageMode,
                          publicProfile,
                          fictional: { ...fictional, exclusiveInstructions: mergedInst },
                          answeredQuestions,
                        }),
                      );
                      setQuickNewInstruction('');
                      setShowAddInstructionBox(false);
                      onToast('Nova instrução exclusiva adicionada à ficha.');
                    }}
                    className="elly-btn-primary rounded-xl px-4 py-1.5 text-xs font-semibold"
                  >
                    Aplicar instrução
                  </button>
                </div>
              </div>
            )}

            {/* 9 Seções da Ficha Completa */}
            <div className="space-y-4">
              {DOSSIER_SECTION_META.map((secMeta, secIdx) => {
                const entries = ensuredDossier[secMeta.key] || [];
                const isRegenerating = regeneratingSec === secMeta.key;
                const regenLabels: Partial<Record<DossierSectionKey, string>> = {
                  personalidade: 'Regenerar personalidade',
                  historiaPassado: 'Regenerar passado',
                  relacoes: 'Regenerar relações',
                  comunicacao: 'Regenerar forma de falar',
                  funcaoNarrativa: 'Regenerar arco narrativo',
                };
                return (
                  <section key={secMeta.key} className="elly-card rounded-2xl p-5 space-y-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--elly-border)] pb-3">
                      <div>
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-purple-400">
                          Seção {secIdx + 1} de 9
                        </p>
                        <h3 className="text-base sm:text-lg font-semibold text-[var(--elly-text)]">
                          {secMeta.title}
                        </h3>
                        <p className="text-xs text-[var(--elly-muted)]">{secMeta.subtitle}</p>
                      </div>
                      <button
                        type="button"
                        disabled={isRegenerating}
                        onClick={() => handleRegenerateSection(secMeta.key)}
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-purple-500/40 bg-purple-600/15 px-3 py-1.5 text-xs font-semibold text-purple-200 hover:bg-purple-600/25 disabled:opacity-50"
                      >
                        <RefreshCw className={`h-3.5 w-3.5 ${isRegenerating ? 'animate-spin' : ''}`} />
                        {regenLabels[secMeta.key] || `Regenerar ${secMeta.title.toLowerCase()}`}
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {entries.map((entry, idx) => (
                        <div
                          key={`${secMeta.key}-${entry.key}`}
                          className="rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] p-3 space-y-1.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <label className="text-[11px] font-semibold text-[var(--elly-muted)]">
                              {entry.label}
                            </label>
                            <span
                              className={`rounded-md border px-1.5 py-0.5 text-[10px] font-medium whitespace-nowrap ${
                                ORIGIN_BADGE_STYLES[entry.origin]
                              }`}
                            >
                              {entry.origin}
                            </span>
                          </div>
                          <textarea
                            rows={entry.value.length > 90 ? 3 : 2}
                            value={entry.value}
                            onChange={(e) => {
                              const nextVal = e.target.value;
                              if (!dossier) setDossier(ensuredDossier);
                              handleUpdateDossierEntry(secMeta.key, idx, {
                                value: nextVal,
                                origin:
                                  entry.origin === 'não definido' && nextVal.trim()
                                    ? 'elemento fictício'
                                    : entry.origin,
                              });
                            }}
                            className="w-full rounded-lg border border-transparent bg-[var(--elly-surface)]/60 p-2 text-xs text-[var(--elly-text)] focus:border-purple-500 focus:outline-none"
                          />
                        </div>
                      ))}
                    </div>
                  </section>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              {isEditing && onDeleteCharacter && initialCharacter && (
                <div>
                  {!confirmDelete ? (
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(true)}
                      className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-rose-500/40 px-4 text-xs font-medium text-rose-300 hover:bg-rose-500/15"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Excluir personagem
                    </button>
                  ) : (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={async () => {
                          await onDeleteCharacter(initialCharacter.id);
                          onCancel();
                        }}
                        className="rounded-xl bg-rose-600 px-3 py-2 text-xs font-semibold text-white"
                      >
                        Confirmar exclusão
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDelete(false)}
                        className="rounded-xl border border-[var(--elly-border)] px-3 py-2 text-xs text-[var(--elly-muted)]"
                      >
                        Cancelar
                      </button>
                    </div>
                  )}
                </div>
              )}

              <button
                type="button"
                onClick={() => setStep(7)}
                className="elly-btn-primary ml-auto min-h-[46px] rounded-xl px-6 text-sm font-semibold inline-flex items-center gap-2"
              >
                Avançar para Cor, Controle e Histórias
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}

        {/* STEP 7: SALVAR E INTEGRAR COM HISTÓRIAS */}
        {step === 7 && (
          <div className="space-y-5">
            <div className="elly-card rounded-2xl p-5 space-y-5">
              <div>
                <h2 className="font-editorial text-2xl font-semibold text-[var(--elly-text)]">
                  Salvar e integrar "{resolvedDisplayName}"
                </h2>
                <p className="text-xs text-[var(--elly-muted)] mt-1">
                  Defina a cor no chat, o modo de controle e escolha onde este personagem deve atuar. Cada história mantém uma versão isolada para que edições em uma história não alterem outra.
                </p>
              </div>

              {/* Cor individual */}
              <div className="space-y-2">
                <label className="block text-xs font-medium text-[var(--elly-muted)]">
                  Cor individual no chat (nome e falas aparecem nesta cor)
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  {CHARACTER_COLOR_PALETTE.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      aria-label={`Selecionar cor ${hex}`}
                      onClick={() => setColor(hex)}
                      className={`h-9 w-9 rounded-full border-2 transition-transform ${
                        color.toLowerCase() === hex.toLowerCase()
                          ? 'scale-110 border-white'
                          : 'border-transparent opacity-80 hover:opacity-100'
                      }`}
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                  <label className="inline-flex items-center gap-2 rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] px-3 py-1.5 text-xs text-[var(--elly-text)] cursor-pointer">
                    <span>Qualquer cor</span>
                    <input
                      type="color"
                      value={color}
                      onChange={(e) => setColor(e.target.value)}
                      className="h-6 w-8 cursor-pointer bg-transparent border-0"
                    />
                  </label>
                </div>
              </div>

              {/* Controle IA vs Usuário */}
              <div className="space-y-2 pt-3 border-t border-[var(--elly-border)]">
                <label className="block text-xs font-medium text-[var(--elly-muted)]">
                  Quem controla este personagem nas cenas?
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setControlMode('ai')}
                    className={`rounded-xl border p-3.5 text-left ${
                      controlMode === 'ai'
                        ? 'border-purple-500 bg-purple-600/20'
                        : 'border-[var(--elly-border)] bg-[var(--elly-bg)]'
                    }`}
                  >
                    <p className="text-xs font-semibold text-white">Controlado pela IA</p>
                    <p className="text-[11px] text-[var(--elly-muted)] mt-0.5">
                      A ELLY.ia interpreta falas, ações e reações seguindo a ficha e as instruções exclusivas.
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => setControlMode('user')}
                    className={`rounded-xl border p-3.5 text-left ${
                      controlMode === 'user'
                        ? 'border-purple-500 bg-purple-600/20'
                        : 'border-[var(--elly-border)] bg-[var(--elly-bg)]'
                    }`}
                  >
                    <p className="text-xs font-semibold text-white">Controlado pelo usuário</p>
                    <p className="text-[11px] text-[var(--elly-muted)] mt-0.5">
                      Protegido: a ELLY.ia nunca escreve falas ou decisões por este personagem.
                    </p>
                  </button>
                </div>
              </div>

              {/* Adicionar a histórias existentes */}
              <div className="space-y-3 pt-3 border-t border-[var(--elly-border)]">
                <div>
                  <h3 className="text-sm font-semibold text-[var(--elly-text)] flex items-center gap-2">
                    <Users className="h-4 w-4 text-purple-400" />
                    Adicionar a histórias, RPGs, Conversas ou Cinema existentes
                  </h3>
                  <p className="text-xs text-[var(--elly-muted)] mt-0.5">
                    Você pode atuar com vários personagens na mesma história, cada um com memória independente por narrativa.
                  </p>
                </div>

                {activeStoriesForAttach.length === 0 ? (
                  <p className="text-xs text-[var(--elly-muted)]">
                    Nenhuma história existente ainda — use “Criar uma nova história com esse personagem” abaixo.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-48 overflow-y-auto pr-1">
                    {activeStoriesForAttach.map((st) => {
                      const picked = selectedStoryIds.includes(st.id);
                      return (
                        <button
                          key={st.id}
                          type="button"
                          onClick={() =>
                            setSelectedStoryIds((prev) =>
                              prev.includes(st.id) ? prev.filter((id) => id !== st.id) : [...prev, st.id],
                            )
                          }
                          className={`rounded-xl border p-3 text-left flex items-center justify-between gap-2 transition-colors ${
                            picked
                              ? 'border-purple-500 bg-purple-600/20 text-white'
                              : 'border-[var(--elly-border)] bg-[var(--elly-bg)] text-[var(--elly-text)]'
                          }`}
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-semibold truncate">{st.title}</p>
                            <p className="text-[11px] text-[var(--elly-muted)] truncate">
                              {st.writingMode} · {st.characters.length} personagem(ns)
                            </p>
                          </div>
                          {picked && <Check className="h-4 w-4 text-purple-300 shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                )}

                {selectedStoryIds.length > 0 && (
                  <div>
                    <label className="block text-xs font-medium text-[var(--elly-muted)] mb-1">
                      Memória inicial deste personagem para as histórias selecionadas (opcional)
                    </label>
                    <input
                      type="text"
                      value={perStoryMemoryNote}
                      onChange={(e) => setPerStoryMemoryNote(e.target.value)}
                      placeholder="Ex: Entrou na história durante o baile de inverno guardando um segredo..."
                      className="w-full min-h-[42px] rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] px-3 text-base sm:text-sm text-[var(--elly-text)]"
                    />
                  </div>
                )}

                {relatedDrafts.length > 0 && (
                  <div className="rounded-xl border border-purple-500/35 bg-purple-950/20 p-3.5 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-xs font-semibold text-purple-100">
                          Personagens relacionados identificados ({relatedDrafts.filter((d) => d.selected && d.confirmedRelation).length} selecionado(s))
                        </p>
                        <p className="text-[11px] text-[var(--elly-muted)]">
                          Deseja incluir automaticamente os familiares, amigos e colegas confirmados ao adicionar à história?
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setIncludeConfirmedRelatedInStory((v) => !v)}
                          className={`min-h-[34px] rounded-lg border px-3 text-[11px] font-semibold ${
                            includeConfirmedRelatedInStory
                              ? 'border-purple-400 bg-purple-600/30 text-white'
                              : 'border-[var(--elly-border)] bg-[var(--elly-bg)] text-[var(--elly-text)]'
                          }`}
                        >
                          {includeConfirmedRelatedInStory
                            ? '✓ Incluir relacionados confirmados'
                            : 'Criar personagens relacionados'}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setRelatedMode('selected');
                            setShowRelatedModal(true);
                          }}
                          className="min-h-[34px] rounded-lg border border-sky-500/40 bg-sky-500/15 px-3 text-[11px] text-sky-200"
                        >
                          Ver prévia e editar
                        </button>
                        <button
                          type="button"
                          onClick={() => setIncludeConfirmedRelatedInStory(false)}
                          className="min-h-[34px] rounded-lg border border-[var(--elly-border)] px-3 text-[11px] text-[var(--elly-muted)]"
                        >
                          Não adicionar
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Final Save Actions */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <button
                type="button"
                disabled={saving}
                onClick={handleSaveToLibrary}
                className="min-h-[48px] rounded-xl border border-purple-500/40 bg-purple-600/15 px-4 text-xs sm:text-sm font-semibold text-purple-100 hover:bg-purple-600/25 disabled:opacity-60"
              >
                Salvar na biblioteca de personagens
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={handleSaveAndAttach}
                className="elly-btn-primary min-h-[48px] rounded-xl px-4 text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-60"
              >
                <UserPlus className="h-4 w-4" />
                {selectedStoryIds.length > 0
                  ? `Adicionar às histórias (${selectedStoryIds.length})`
                  : 'Salvar e concluir'}
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={handleCreateNewStory}
                className="min-h-[48px] rounded-xl border border-[var(--elly-border)] bg-[var(--elly-surface)] px-4 text-xs sm:text-sm font-semibold text-white hover:border-purple-500/60 inline-flex items-center justify-center gap-2 disabled:opacity-60"
              >
                <BookOpen className="h-4 w-4 text-purple-300" />
                Criar uma nova história com esse personagem
              </button>
            </div>
          </div>
        )}
      </div>
      </div>

      {/* Modal: Prévia e Confirmação de Personagens Relacionados */}
      {showRelatedModal && (
        <div className="fixed inset-0 z-[85] flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
          <div className="elly-card w-full max-w-2xl max-h-[88vh] flex flex-col rounded-2xl p-6 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 className="font-editorial text-xl font-semibold text-white">
                  Prévia — Criar personagens relacionados
                </h3>
                <p className="text-xs text-[var(--elly-muted)] mt-0.5">
                  Confirme ou edite cada pessoa antes de inserir na história. Pessoas não públicas mantêm campos não fornecidos como “A definir”.
                </p>
              </div>
              <button
                type="button"
                aria-label="Fechar prévia de relacionados"
                onClick={() => setShowRelatedModal(false)}
                className="flex h-9 w-9 items-center justify-center rounded-xl text-[var(--elly-muted)] hover:bg-white/10"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Opção de detalhamento: Ficha completa vs Apenas relação */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setRelatedCreationDetail('full_sheet')}
                className={`rounded-xl border p-2.5 text-left text-xs ${
                  relatedCreationDetail === 'full_sheet'
                    ? 'border-purple-500 bg-purple-600/20 text-white'
                    : 'border-[var(--elly-border)] bg-[var(--elly-bg)] text-[var(--elly-muted)]'
                }`}
              >
                <p className="font-semibold">Criar uma ficha completa para cada pessoa pública selecionada</p>
              </button>
              <button
                type="button"
                onClick={() => setRelatedCreationDetail('relation_only')}
                className={`rounded-xl border p-2.5 text-left text-xs ${
                  relatedCreationDetail === 'relation_only'
                    ? 'border-purple-500 bg-purple-600/20 text-white'
                    : 'border-[var(--elly-border)] bg-[var(--elly-bg)] text-[var(--elly-muted)]'
                }`}
              >
                <p className="font-semibold">Criar apenas a relação, sem ficha detalhada</p>
              </button>
            </div>

            <div className="flex-1 overflow-y-auto space-y-3 pr-1">
              {(relatedMode === 'all_public'
                ? relatedDrafts.filter((d) => d.isPublicFigure && d.confirmedRelation)
                : relatedDrafts.filter((d) => d.selected)
              ).map((rd) => (
                <div
                  key={rd.id}
                  className="rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] p-4 space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="space-y-0.5">
                      <span className="text-xs font-semibold text-purple-300 block">
                        {rd.isPublicFigure && relatedMode !== 'fictional_only'
                          ? 'Pessoa pública — pode gerar ficha pública com fontes'
                          : 'Pessoa não pública — ficha fictícia editável (demais campos: A definir)'}
                      </span>
                      <span className="text-[11px] text-sky-300/90 block">
                        Fonte: {rd.sourceTitle || 'Informação do usuário'}
                        {rd.sourceUrl && (
                          <>
                            {' · '}
                            <a
                              href={rd.sourceUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="underline hover:text-sky-200"
                            >
                              Ver fonte
                            </a>
                          </>
                        )}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setRelatedDrafts((prev) =>
                          prev.map((x) => (x.id === rd.id ? { ...x, selected: false } : x)),
                        )
                      }
                      className="rounded-lg border border-rose-500/35 px-2.5 py-1 text-[11px] text-rose-300 hover:bg-rose-500/15"
                    >
                      Cancelar este
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[11px] text-[var(--elly-muted)] mb-1">Nome</label>
                      <input
                        type="text"
                        value={rd.name}
                        onChange={(e) =>
                          setRelatedDrafts((prev) =>
                            prev.map((x) => (x.id === rd.id ? { ...x, name: e.target.value } : x)),
                          )
                        }
                        className="w-full min-h-[38px] rounded-lg border border-[var(--elly-border)] bg-[var(--elly-surface)] px-2.5 text-base sm:text-xs text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-[var(--elly-muted)] mb-1">Relação / Função na história</label>
                      <input
                        type="text"
                        value={rd.storyRole}
                        onChange={(e) =>
                          setRelatedDrafts((prev) =>
                            prev.map((x) => (x.id === rd.id ? { ...x, storyRole: e.target.value, relation: e.target.value } : x)),
                          )
                        }
                        className="w-full min-h-[38px] rounded-lg border border-[var(--elly-border)] bg-[var(--elly-surface)] px-2.5 text-base sm:text-xs text-white"
                      />
                    </div>
                  </div>
                  {relatedCreationDetail === 'full_sheet' && (
                    <>
                      <div>
                        <label className="block text-[11px] text-[var(--elly-muted)] mb-1">Personalidade (ou "A definir")</label>
                        <input
                          type="text"
                          value={rd.personality}
                          onChange={(e) =>
                            setRelatedDrafts((prev) =>
                              prev.map((x) => (x.id === rd.id ? { ...x, personality: e.target.value } : x)),
                            )
                          }
                          placeholder="A definir"
                          className="w-full min-h-[38px] rounded-lg border border-[var(--elly-border)] bg-[var(--elly-surface)] px-2.5 text-base sm:text-xs text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-[var(--elly-muted)] mb-1">Instruções de interpretação</label>
                        <input
                          type="text"
                          value={rd.interpretationRules}
                          onChange={(e) =>
                            setRelatedDrafts((prev) =>
                              prev.map((x) =>
                                x.id === rd.id ? { ...x, interpretationRules: e.target.value } : x,
                              ),
                            )
                          }
                          placeholder="A definir"
                          className="w-full min-h-[38px] rounded-lg border border-[var(--elly-border)] bg-[var(--elly-surface)] px-2.5 text-base sm:text-xs text-white"
                        />
                      </div>
                    </>
                  )}
                </div>
              ))}
            </div>

            <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-[var(--elly-border)]">
              <button
                type="button"
                onClick={() => setShowRelatedModal(false)}
                className="min-h-[40px] rounded-xl border border-[var(--elly-border)] px-4 text-xs text-[var(--elly-muted)]"
              >
                Não adicionar
              </button>
              <button
                type="button"
                disabled={creatingRelated}
                onClick={handleConfirmCreateRelated}
                className="elly-btn-primary min-h-[40px] rounded-xl px-5 text-xs font-semibold inline-flex items-center gap-2 disabled:opacity-50"
              >
                {creatingRelated && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                {relatedCreationDetail === 'relation_only'
                  ? 'Confirmar apenas relações'
                  : 'Confirmar e criar personagens'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Informações Gerais Estruturadas */}
      {showOverviewModal && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
          <div className="elly-card w-full max-w-2xl max-h-[85vh] flex flex-col rounded-2xl p-6 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <FileText className="h-5 w-5 text-purple-400" />
                <h3 className="font-editorial text-xl font-semibold text-white">
                  Informações gerais do personagem
                </h3>
              </div>
              <button
                type="button"
                aria-label="Fechar resumo"
                onClick={() => setShowOverviewModal(false)}
                className="flex h-9 w-9 items-center justify-center rounded-xl text-[var(--elly-muted)] hover:bg-white/10"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] p-4">
              <pre className="whitespace-pre-wrap font-sans text-xs leading-relaxed text-[#E7DDF8]">
                {overviewText}
              </pre>
            </div>

            <div className="flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(overviewText);
                    onToast('Resumo copiado para a área de transferência.');
                  } catch {
                    onToast('Use exportar TXT para salvar o resumo completo.');
                  }
                }}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-purple-500/40 bg-purple-600/15 px-4 text-xs font-semibold text-purple-200"
              >
                <Copy className="h-3.5 w-3.5" />
                Copiar resumo
              </button>
              <button
                type="button"
                onClick={() => setShowOverviewModal(false)}
                className="elly-btn-primary min-h-[40px] rounded-xl px-5 text-xs font-semibold"
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
