import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronUp,
  FileText,
  Layers,
  Plus,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Trash2,
  Upload,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { NARRATIVE_INTENSITIES } from '../data/presets';
import { api } from '../services/api';
import {
  AttachmentItem,
  NarrativeIntensity,
  SimplifiedCharacterSheet,
  SimplifiedCharacterTagDetail,
  SimplifiedGeneralTag,
  SimplifiedProvenance,
  SimplifiedStoryConfig,
  Story,
  UserProfile,
} from '../types/elly';
import { readFilesAsAttachments } from '../utils/fileAttachments';
import {
  applySimplifiedConfigMerge,
  buildStoryFromSimplifiedConfig,
  computeSimplifiedConfigDiff,
  createEmptySimplifiedCharacter,
  createEmptySimplifiedCharTag,
  createEmptySimplifiedConfig,
  ensureValidSimplifiedConfig,
  SimplifiedDiffEntry,
} from '../utils/simplifiedStory';

interface SimplifiedStoryModalProps {
  profile: UserProfile;
  existingStory?: Story;
  onUpdateProfile: (profile: UserProfile) => Promise<void>;
  onCompleteStory: (story: Story) => Promise<void>;
  onCancel: () => void;
  onToast: (msg: string) => void;
}

function provenanceBadge(prov?: SimplifiedProvenance) {
  if (!prov) return null;
  if (prov === 'Inferida pela IA') {
    return (
      <span className="inline-flex items-center rounded-md border border-amber-500/40 bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-medium text-amber-200">
        Sugestão da IA — confirmar
      </span>
    );
  }
  const color =
    prov === 'Extraída do PDF'
      ? 'border-sky-500/40 bg-sky-500/10 text-sky-200'
      : prov === 'Extraída do prompt'
        ? 'border-purple-500/40 bg-purple-500/10 text-purple-200'
        : prov === 'Informada diretamente pelo usuário'
          ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
          : 'border-zinc-500/40 bg-zinc-500/10 text-zinc-300';
  return (
    <span className={`inline-flex items-center rounded-md border px-1.5 py-0.5 text-[10px] font-medium ${color}`}>
      {prov}
    </span>
  );
}

const CHAR_SHEET_FIELDS: Array<{ key: keyof SimplifiedCharacterSheet; label: string; multiline?: boolean }> = [
  { key: 'nome', label: 'Nome' },
  { key: 'apelido', label: 'Apelido' },
  { key: 'idade', label: 'Idade' },
  { key: 'pronomes', label: 'Pronomes' },
  { key: 'profissao', label: 'Profissão' },
  { key: 'familia', label: 'Família' },
  { key: 'trabalhoCarreira', label: 'Trabalho e carreira', multiline: true },
  { key: 'riquezaPatrimonio', label: 'Riqueza e patrimônio', multiline: true },
  { key: 'aparenciaFisica', label: 'Aparência física', multiline: true },
  { key: 'personalidade', label: 'Personalidade', multiline: true },
  { key: 'historiaPassado', label: 'História e passado', multiline: true },
  { key: 'caracteristicasPsicologicas', label: 'Características psicológicas', multiline: true },
  { key: 'habitos', label: 'Hábitos' },
  { key: 'manias', label: 'Manias' },
  { key: 'gostos', label: 'Gostos' },
  { key: 'aversoes', label: 'Aversões' },
  { key: 'medos', label: 'Medos' },
  { key: 'desejos', label: 'Desejos' },
  { key: 'objetivos', label: 'Objetivos' },
  { key: 'segredos', label: 'Segredos', multiline: true },
  { key: 'habilidades', label: 'Habilidades' },
  { key: 'fraquezas', label: 'Fraquezas' },
  { key: 'formaDeFalar', label: 'Forma de falar' },
  { key: 'tomDeVoz', label: 'Tom de voz' },
  { key: 'comportamento', label: 'Comportamento', multiline: true },
  { key: 'relacoesComDemais', label: 'Relações com os demais', multiline: true },
  { key: 'conflitos', label: 'Conflitos', multiline: true },
  { key: 'papelNaHistoria', label: 'Papel na história' },
  { key: 'regrasEspecificasInterpretacao', label: 'Regras específicas de interpretação', multiline: true },
  { key: 'instrucoesExclusivas', label: 'Instruções exclusivas', multiline: true },
];

const MOMENTO_FIELDS: Array<{ key: keyof SimplifiedStoryConfig['momentoAtual']; label: string }> = [
  { key: 'ondeCadaUmEsta', label: 'Onde cada personagem está neste exato momento' },
  { key: 'oQueCadaUmFaz', label: 'O que cada personagem está fazendo' },
  { key: 'acabouDeAcontecer', label: 'O que acabou de acontecer' },
  { key: 'aconteceuAntes', label: 'O que aconteceu antes do início' },
  { key: 'relacaoNesteMomento', label: 'Qual é a relação entre eles neste momento' },
  { key: 'conflitosAtivos', label: 'Quais conflitos já estão ativos' },
  { key: 'oQueCadaSabe', label: 'O que cada personagem sabe' },
  { key: 'oQueCadaDesconhece', label: 'O que cada personagem desconhece' },
  { key: 'segredosNaoRevelados', label: 'Segredos ainda não revelados' },
  { key: 'climaEmocional', label: 'Clima emocional da cena' },
  { key: 'objetivosImediatos', label: 'Objetivos imediatos de cada personagem' },
  { key: 'acaoInicial', label: 'Ação ou acontecimento que dá início à conversa' },
];

export const SimplifiedStoryModal: React.FC<SimplifiedStoryModalProps> = ({
  profile,
  existingStory,
  onUpdateProfile,
  onCompleteStory,
  onCancel,
  onToast,
}) => {
  const initialConfig = existingStory?.simplifiedConfig
    ? ensureValidSimplifiedConfig(existingStory.simplifiedConfig, {
        intensity: existingStory.intensity,
        isAdult20: existingStory.isAdult20,
      })
    : undefined;
  const [step, setStep] = useState<'gate20' | 'upload' | 'review'>(() => {
    if (initialConfig) return 'review';
    return profile.ageVerified20 ? 'upload' : 'gate20';
  });

  // Gate +20 local preferences
  const [gateAgeConfirmed, setGateAgeConfirmed] = useState(profile.ageVerified20);
  const [gateIsAdult20, setGateIsAdult20] = useState(
    initialConfig?.temasSensiveis?.isAdult20 ?? profile.allowAdult20Content ?? true,
  );
  const [gateShowWarnings, setGateShowWarnings] = useState(
    initialConfig?.temasSensiveis?.mostrarAvisos ?? true,
  );
  const [gateIntensity, setGateIntensity] = useState<NarrativeIntensity>(
    initialConfig?.historiaGeral?.intensidade ?? 3,
  );

  // Upload step states
  const [files, setFiles] = useState<AttachmentItem[]>(initialConfig?.sourceFiles || []);
  const [pastedPrompt, setPastedPrompt] = useState(initialConfig?.pastedPrompt || '');
  const [additionalPrompt, setAdditionalPrompt] = useState(initialConfig?.additionalPrompt || '');
  const [dragActive, setDragActive] = useState(false);
  const [uploadProgress, setUploadProgress] = useState('');
  const uploadAbortRef = useRef<AbortController | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const bodyScrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (bodyScrollRef.current) {
      bodyScrollRef.current.scrollTop = 0;
    }
  }, [step]);

  // Analysis & Config states
  const [analyzing, setAnalyzing] = useState(false);
  const [analyzeError, setAnalyzeError] = useState('');
  const [config, setConfig] = useState<SimplifiedStoryConfig>(
    () =>
      initialConfig ||
      createEmptySimplifiedConfig({
        intensity: gateIntensity,
        isAdult20: gateIsAdult20,
        showWarnings: gateShowWarnings,
      }),
  );
  const [expandedCharIds, setExpandedCharIds] = useState<Record<string, boolean>>({});
  const [saving, setSaving] = useState(false);

  // Re-analysis Diff flow
  const [pendingDiff, setPendingDiff] = useState<{
    incoming: SimplifiedStoryConfig;
    diffs: SimplifiedDiffEntry[];
  } | null>(null);

  const sectionRefs = {
    geral: useRef<HTMLDivElement>(null),
    personagens: useRef<HTMLDivElement>(null),
    tags: useRef<HTMLDivElement>(null),
    momento: useRef<HTMLDivElement>(null),
  };

  const scrollToSection = (key: keyof typeof sectionRefs) => {
    sectionRefs[key].current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleConfirmGate = async () => {
    if (!gateAgeConfirmed) {
      onToast('Confirme que você tem 20 anos ou mais para continuar.');
      return;
    }
    if (!profile.ageVerified20) {
      await onUpdateProfile({
        ...profile,
        ageVerified20: true,
        allowAdult20Content: gateIsAdult20,
      });
    }
    setStep('upload');
  };

  const handleFilesSelected = async (fileList: FileList | File[] | null) => {
    if (!fileList || fileList.length === 0) return;
    const abortCtrl = new AbortController();
    uploadAbortRef.current = abortCtrl;
    setUploadProgress('Preparando leitura dos arquivos...');
    try {
      const parsed = await readFilesAsAttachments(fileList, {
        signal: abortCtrl.signal,
        onProgress: ({ current, total, fileName }) => {
          setUploadProgress(`Extraindo ${current}/${total}: ${fileName}`);
        },
      });
      setFiles((prev) => [...prev, ...parsed]);
    } catch (err) {
      if (!(err instanceof DOMException && err.name === 'AbortError')) {
        onToast(err instanceof Error ? err.message : 'Erro ao ler arquivos.');
      }
    } finally {
      uploadAbortRef.current = null;
      setUploadProgress('');
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const moveFile = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= files.length) return;
    setFiles((prev) => {
      const copy = [...prev];
      const [item] = copy.splice(idx, 1);
      copy.splice(target, 0, item);
      return copy;
    });
  };

  const handleRunAnalysis = async () => {
    if (files.length === 0 && !pastedPrompt.trim()) {
      setAnalyzeError('Envie ao menos um arquivo (PDF, TXT, DOC, DOCX, MD) ou cole o prompt em texto.');
      return;
    }
    setAnalyzing(true);
    setAnalyzeError('');
    try {
      const res = await api.analyzeSimplifiedStory({
        files,
        pastedPrompt,
        additionalPrompt,
        intensity: gateIntensity,
        isAdult20: gateIsAdult20,
        showWarnings: gateShowWarnings,
        provider: existingStory?.provider || profile.defaultProvider,
        model: existingStory?.model || profile.defaultModel,
      });

      if (!res || !res.config || typeof res.config !== 'object') {
        throw new Error(
          'A análise não retornou a estrutura da história. Seus arquivos foram preservados — tente analisar novamente ou clique em "Preencher revisão manualmente".',
        );
      }

      const safeIncoming = ensureValidSimplifiedConfig(res.config, {
        sourceFiles: files,
        pastedPrompt,
        additionalPrompt,
        intensity: gateIntensity,
        isAdult20: gateIsAdult20,
        showWarnings: gateShowWarnings,
      });

      if (step === 'review' || existingStory?.simplifiedConfig) {
        const diffs = computeSimplifiedConfigDiff(config, safeIncoming);
        setPendingDiff({ incoming: safeIncoming, diffs });
      } else {
        setConfig(safeIncoming);
        setStep('review');
      }
    } catch (err) {
      setAnalyzeError(
        err instanceof Error
          ? err.message
          : 'Erro ao analisar os materiais. Seus arquivos continuam preservados.',
      );
    } finally {
      setAnalyzing(false);
    }
  };

  const handleOpenManualReview = () => {
    setConfig(
      createEmptySimplifiedConfig({
        sourceFiles: files,
        pastedPrompt,
        additionalPrompt,
        intensity: gateIntensity,
        isAdult20: gateIsAdult20,
        showWarnings: gateShowWarnings,
      }),
    );
    setStep('review');
  };

  const handleAcceptAndStart = async () => {
    setSaving(true);
    try {
      const builtStory = buildStoryFromSimplifiedConfig({
        config,
        profile,
        existingStory,
      });
      await onCompleteStory(builtStory);
      onToast(
        existingStory
          ? 'Configuração da história simplificada atualizada.'
          : 'História simplificada iniciada diretamente no momento atual.',
      );
    } finally {
      setSaving(false);
    }
  };

  const updateCharField = (
    charId: string,
    field: keyof SimplifiedCharacterSheet,
    value: string,
  ) => {
    setConfig((prev) => ({
      ...prev,
      personagens: prev.personagens.map((c) =>
        c.id === charId
          ? {
              ...c,
              [field]: value,
              provenance: {
                ...(c.provenance || {}),
                [field]: 'Informada diretamente pelo usuário',
              },
            }
          : c,
      ),
    }));
  };

  const updateCharTag = (
    charId: string,
    tagId: string,
    patch: Partial<SimplifiedCharacterTagDetail>,
  ) => {
    setConfig((prev) => ({
      ...prev,
      personagens: prev.personagens.map((c) =>
        c.id === charId
          ? {
              ...c,
              tagsIndividuais: c.tagsIndividuais.map((t) =>
                t.id === tagId ? { ...t, ...patch } : t,
              ),
            }
          : c,
      ),
    }));
  };

  const moveCharTag = (charId: string, idx: number, dir: -1 | 1) => {
    setConfig((prev) => ({
      ...prev,
      personagens: prev.personagens.map((c) => {
        if (c.id !== charId) return c;
        const target = idx + dir;
        if (target < 0 || target >= c.tagsIndividuais.length) return c;
        const copy = [...c.tagsIndividuais];
        const [item] = copy.splice(idx, 1);
        copy.splice(target, 0, item);
        return {
          ...c,
          tagsIndividuais: copy.map((t, i) => ({ ...t, order: i })),
        };
      }),
    }));
  };

  const moveGeneralTag = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= config.tagsGerais.length) return;
    setConfig((prev) => {
      const copy = [...prev.tagsGerais];
      const [item] = copy.splice(idx, 1);
      copy.splice(target, 0, item);
      return {
        ...prev,
        tagsGerais: copy.map((t, i) => ({ ...t, order: i })),
      };
    });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="História simplificada"
      data-testid="simplified-story-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-2 sm:p-5 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))]"
    >
      <div className="elly-card w-full max-w-5xl rounded-3xl border border-purple-500/40 bg-[var(--elly-surface)] shadow-2xl flex flex-col max-h-[92dvh] overflow-hidden">
        {/* Top Modal Header */}
        <div className="shrink-0 flex items-center justify-between gap-3 px-5 py-4 border-b border-[var(--elly-border)]">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-purple-300">
              Fluxo Guiado Independente
            </p>
            <h2 className="font-editorial text-2xl font-semibold text-[var(--elly-text)] truncate">
              {step === 'gate20'
                ? 'Aviso de Conteúdo Adulto (+20)'
                : step === 'upload'
                  ? 'História simplificada — Envio de materiais'
                  : 'Configuração da história simplificada'}
            </h2>
          </div>
          <button
            type="button"
            aria-label="Fechar História simplificada"
            onClick={onCancel}
            className="flex h-10 w-10 items-center justify-center rounded-xl text-[var(--elly-muted)] hover:bg-white/10 shrink-0"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div ref={bodyScrollRef} className="flex-1 min-h-0 overflow-y-auto p-5 space-y-6">
          {/* STEP 1: +20 ADULT GATE */}
          {step === 'gate20' && (
            <div className="max-w-2xl mx-auto space-y-5 py-4">
              <div className="rounded-2xl border border-amber-500/40 bg-amber-950/20 p-5 space-y-3">
                <div className="flex items-start gap-3">
                  <ShieldAlert className="h-6 w-6 text-amber-300 shrink-0 mt-0.5" />
                  <div className="space-y-2">
                    <h3 className="text-base font-semibold text-amber-100">
                      Confirmação de idade (+20) e configurações iniciais
                    </h3>
                    <p className="text-xs text-amber-100/85 leading-relaxed">
                      Esta área permite enviar roteiros e histórias de ficção adulta (+20) com temas intensos, romances dramáticos, conflitos sombrios e cenas maduras entre adultos fictícios. Caso o provedor de IA externo recuse algum trecho por suas próprias políticas, o histórico permanece preservado e o motivo objetivo será informado.
                    </p>
                  </div>
                </div>
              </div>

              <label className="flex items-center gap-3 rounded-2xl border border-[var(--elly-border)] bg-[var(--elly-bg)] p-4 cursor-pointer">
                <input
                  type="checkbox"
                  checked={gateAgeConfirmed}
                  onChange={(e) => setGateAgeConfirmed(e.target.checked)}
                  className="h-4 w-4 accent-purple-500"
                />
                <span className="text-sm font-medium text-[var(--elly-text)]">
                  Confirmo ter 20 anos ou mais e desejo acessar a História simplificada
                </span>
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="flex items-center justify-between gap-2 rounded-2xl border border-[var(--elly-border)] bg-[var(--elly-bg)] p-4 cursor-pointer">
                  <span className="text-xs font-medium text-[var(--elly-text)]">
                    Categoria +20 ativa nesta história
                  </span>
                  <input
                    type="checkbox"
                    checked={gateIsAdult20}
                    onChange={(e) => setGateIsAdult20(e.target.checked)}
                    className="h-4 w-4 accent-purple-500"
                  />
                </label>

                <label className="flex items-center justify-between gap-2 rounded-2xl border border-[var(--elly-border)] bg-[var(--elly-bg)] p-4 cursor-pointer">
                  <span className="text-xs font-medium text-[var(--elly-text)]">
                    Exibir avisos de temas sensíveis
                  </span>
                  <input
                    type="checkbox"
                    checked={gateShowWarnings}
                    onChange={(e) => setGateShowWarnings(e.target.checked)}
                    className="h-4 w-4 accent-purple-500"
                  />
                </label>
              </div>

              <div className="space-y-2">
                <p className="text-xs font-medium text-[var(--elly-muted)]">
                  Intensidade narrativa inicial (1 a 4)
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {NARRATIVE_INTENSITIES.map((item) => (
                    <button
                      key={item.level}
                      type="button"
                      onClick={() => setGateIntensity(item.level)}
                      className={`rounded-xl border p-3 text-left transition-colors ${
                        gateIntensity === item.level
                          ? 'border-purple-500 bg-purple-600/20 text-white'
                          : 'border-[var(--elly-border)] bg-[var(--elly-bg)] text-[var(--elly-muted)]'
                      }`}
                    >
                      <p className="text-xs font-semibold">Nível {item.level}</p>
                      <p className="text-[11px] truncate">{item.title}</p>
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-between gap-3 pt-2">
                <button
                  type="button"
                  onClick={onCancel}
                  className="min-h-[44px] rounded-xl border border-[var(--elly-border)] px-5 text-sm text-[var(--elly-muted)] hover:text-white"
                >
                  Voltar
                </button>
                <button
                  type="button"
                  onClick={handleConfirmGate}
                  className="elly-btn-primary min-h-[44px] rounded-xl px-6 text-sm font-semibold inline-flex items-center gap-2"
                >
                  <span>Confirmar e continuar</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          )}

          {/* STEP 2: UPLOAD MATERIALS & PROMPTS */}
          {step === 'upload' && (
            <div className="space-y-5">
              {/* Drag & Drop Zone */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragActive(true);
                }}
                onDragLeave={() => setDragActive(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragActive(false);
                  handleFilesSelected(e.dataTransfer.files);
                }}
                className={`rounded-2xl border-2 border-dashed p-6 text-center transition-colors space-y-3 ${
                  dragActive
                    ? 'border-purple-400 bg-purple-600/15'
                    : 'border-[var(--elly-border)] bg-[var(--elly-bg)]/60'
                }`}
              >
                <Upload className="mx-auto h-8 w-8 text-purple-400" />
                <div className="space-y-1">
                  <p className="text-sm font-semibold text-[var(--elly-text)]">
                    Arraste e solte seus arquivos aqui ou selecione do dispositivo
                  </p>
                  <p className="text-xs text-[var(--elly-muted)]">
                    Suporte simultâneo para múltiplos arquivos: PDF, TXT, DOC, DOCX e Markdown (.md)
                  </p>
                </div>
                <div className="flex flex-wrap justify-center gap-2">
                  <button
                    type="button"
                    disabled={Boolean(uploadProgress)}
                    onClick={() => fileInputRef.current?.click()}
                    className="elly-btn-primary inline-flex min-h-[42px] items-center gap-2 rounded-xl px-5 text-xs font-semibold"
                  >
                    <Plus className="h-4 w-4" />
                    Selecionar arquivos
                  </button>
                  {uploadProgress && (
                    <button
                      type="button"
                      onClick={() => uploadAbortRef.current?.abort()}
                      className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-500/15 px-4 text-xs font-medium text-rose-200"
                    >
                      Cancelar envio
                    </button>
                  )}
                </div>
                {uploadProgress && (
                  <p className="text-xs text-purple-300 font-medium">{uploadProgress}</p>
                )}
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  accept=".pdf,.txt,.doc,.docx,.md,.markdown"
                  onChange={(e) => handleFilesSelected(e.target.files)}
                  className="hidden"
                />
              </div>

              {/* Uploaded Files List with Reorder & Remove */}
              {files.length > 0 && (
                <div className="space-y-2">
                  <p className="text-xs font-semibold text-[var(--elly-muted)]">
                    Arquivos carregados ({files.length}) — você pode reordenar ou remover antes da análise:
                  </p>
                  <div className="space-y-2">
                    {files.map((f, idx) => (
                      <div
                        key={f.id}
                        className="rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] px-3.5 py-2.5 flex items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <FileText className="h-4 w-4 text-purple-400 shrink-0" />
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-[var(--elly-text)] truncate">
                              {idx + 1}. {f.name}
                            </p>
                            <p className="text-[11px] text-[var(--elly-muted)]">
                              {f.mimeType || 'documento'} · {Math.max(1, Math.round(f.size / 1024))} KB ·{' '}
                              {(f.textContent || '').length.toLocaleString('pt-BR')} caracteres extraídos
                            </p>
                            {(f.textContent || '').includes('sem camada de texto selecionável') && (
                              <p className="text-[11px] text-amber-300 mt-0.5">
                                PDF escaneado/imagem — será enviado para leitura visual direta pela IA.
                              </p>
                            )}
                          </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            aria-label={`Mover ${f.name} para cima`}
                            disabled={idx === 0}
                            onClick={() => moveFile(idx, -1)}
                            className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--elly-muted)] hover:bg-white/10 disabled:opacity-30"
                          >
                            <ArrowUp className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            aria-label={`Mover ${f.name} para baixo`}
                            disabled={idx === files.length - 1}
                            onClick={() => moveFile(idx, 1)}
                            className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--elly-muted)] hover:bg-white/10 disabled:opacity-30"
                          >
                            <ArrowDown className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            aria-label={`Remover ${f.name}`}
                            onClick={() => setFiles((prev) => prev.filter((x) => x.id !== f.id))}
                            className="flex h-8 w-8 items-center justify-center rounded-lg text-rose-400 hover:bg-rose-500/15"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Pasted Prompt */}
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-[var(--elly-text)]">
                  Prompt em texto (cole história, fichas, resumo ou rascunho aqui)
                </label>
                <textarea
                  rows={5}
                  value={pastedPrompt}
                  onChange={(e) => setPastedPrompt(e.target.value)}
                  placeholder="Cole aqui qualquer prompt completo, lore, acontecimentos anteriores, fichas de personagens ou contexto da história..."
                  className="w-full rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] p-3.5 text-base sm:text-sm text-[var(--elly-text)] focus:border-purple-500 focus:outline-none"
                />
              </div>

              {/* Additional Prompt */}
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-[var(--elly-text)]">
                  Prompt adicional (opcional — orientações específicas para o início)
                </label>
                <textarea
                  rows={3}
                  value={additionalPrompt}
                  onChange={(e) => setAdditionalPrompt(e.target.value)}
                  placeholder="Exemplos: 'A personagem principal será controlada por mim.' · 'Comece a história durante a discussão.' · 'Quero foco no relacionamento dos personagens.'"
                  className="w-full rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] p-3.5 text-base sm:text-sm text-[var(--elly-text)] focus:border-purple-500 focus:outline-none"
                />
              </div>

              {analyzeError && (
                <div className="rounded-xl border border-rose-500/40 bg-rose-950/40 p-3.5 text-xs text-rose-200 flex items-start gap-2">
                  <AlertTriangle className="h-4 w-4 text-rose-400 shrink-0 mt-0.5" />
                  <span>{analyzeError}</span>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                <button
                  type="button"
                  onClick={handleOpenManualReview}
                  className="min-h-[44px] rounded-xl border border-[var(--elly-border)] px-4 text-xs font-medium text-[var(--elly-muted)] hover:text-white"
                >
                  Preencher configuração manualmente
                </button>
                <button
                  type="button"
                  disabled={analyzing || Boolean(uploadProgress)}
                  onClick={handleRunAnalysis}
                  className="elly-btn-primary min-h-[46px] rounded-xl px-6 text-sm font-semibold inline-flex items-center gap-2 disabled:opacity-50"
                >
                  {analyzing ? (
                    <>
                      <RefreshCw className="h-4 w-4 animate-spin" />
                      <span>Analisando e organizando 14 seções...</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="h-4 w-4" />
                      <span>Analisar materiais com IA</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          )}

          {/* STEP 3: REVIEW & EDIT ALL 14 SECTIONS BEFORE STARTING */}
          {step === 'review' && (
            <div className="space-y-6">
              {/* Quick Navigation Pills */}
              <div className="flex flex-wrap items-center gap-2 pb-2 border-b border-[var(--elly-border)]">
                <button
                  type="button"
                  onClick={() => scrollToSection('geral')}
                  className="rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] px-3 py-1.5 text-xs text-purple-200 hover:border-purple-500/60"
                >
                  Editar história geral
                </button>
                <button
                  type="button"
                  onClick={() => scrollToSection('personagens')}
                  className="rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] px-3 py-1.5 text-xs text-purple-200 hover:border-purple-500/60"
                >
                  Editar personagens ({config.personagens.length})
                </button>
                <button
                  type="button"
                  onClick={() => scrollToSection('tags')}
                  className="rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] px-3 py-1.5 text-xs text-purple-200 hover:border-purple-500/60"
                >
                  Editar tags
                </button>
                <button
                  type="button"
                  onClick={() => scrollToSection('momento')}
                  className="rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] px-3 py-1.5 text-xs text-purple-200 hover:border-purple-500/60"
                >
                  Editar momento atual
                </button>
                <button
                  type="button"
                  onClick={() => setStep('upload')}
                  className="ml-auto rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-1.5 text-xs font-medium text-amber-200 hover:bg-amber-500/20 inline-flex items-center gap-1.5"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Reanalisar arquivos
                </button>
              </div>

              {/* Section 1: História Geral */}
              <section ref={sectionRefs.geral} className="rounded-2xl border border-[var(--elly-border)] bg-[var(--elly-bg)]/70 p-4 sm:p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-white">1. História geral</h3>
                  {provenanceBadge(config.historiaGeral.provenance)}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] text-[var(--elly-muted)] mb-1">Título</label>
                    <input
                      type="text"
                      value={config.historiaGeral.titulo}
                      onChange={(e) =>
                        setConfig((p) => ({
                          ...p,
                          historiaGeral: { ...p.historiaGeral, titulo: e.target.value, provenance: 'Informada diretamente pelo usuário' },
                        }))
                      }
                      className="w-full min-h-[40px] rounded-xl border border-[var(--elly-border)] bg-[var(--elly-surface)] px-3 text-sm text-[var(--elly-text)]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-[var(--elly-muted)] mb-1">Tom</label>
                    <input
                      type="text"
                      value={config.historiaGeral.tom}
                      onChange={(e) =>
                        setConfig((p) => ({
                          ...p,
                          historiaGeral: { ...p.historiaGeral, tom: e.target.value },
                        }))
                      }
                      className="w-full min-h-[40px] rounded-xl border border-[var(--elly-border)] bg-[var(--elly-surface)] px-3 text-sm text-[var(--elly-text)]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-[var(--elly-muted)] mb-1">Estilo narrativo</label>
                    <input
                      type="text"
                      value={config.historiaGeral.estiloNarrativo}
                      onChange={(e) =>
                        setConfig((p) => ({
                          ...p,
                          historiaGeral: { ...p.historiaGeral, estiloNarrativo: e.target.value },
                        }))
                      }
                      className="w-full min-h-[40px] rounded-xl border border-[var(--elly-border)] bg-[var(--elly-surface)] px-3 text-sm text-[var(--elly-text)]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-[var(--elly-muted)] mb-1">Temas principais</label>
                    <input
                      type="text"
                      value={config.historiaGeral.temasPrincipais}
                      onChange={(e) =>
                        setConfig((p) => ({
                          ...p,
                          historiaGeral: { ...p.historiaGeral, temasPrincipais: e.target.value },
                        }))
                      }
                      className="w-full min-h-[40px] rounded-xl border border-[var(--elly-border)] bg-[var(--elly-surface)] px-3 text-sm text-[var(--elly-text)]"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-[11px] text-[var(--elly-muted)] mb-1">Sinopse</label>
                  <textarea
                    rows={3}
                    value={config.historiaGeral.sinopse}
                    onChange={(e) =>
                      setConfig((p) => ({
                        ...p,
                        historiaGeral: { ...p.historiaGeral, sinopse: e.target.value },
                      }))
                    }
                    className="w-full rounded-xl border border-[var(--elly-border)] bg-[var(--elly-surface)] p-3 text-sm text-[var(--elly-text)]"
                  />
                </div>
              </section>

              {/* Section 2: Universo e ambientação */}
              <section className="rounded-2xl border border-[var(--elly-border)] bg-[var(--elly-bg)]/70 p-4 sm:p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-white">2. Universo e ambientação</h3>
                  {provenanceBadge(config.universoAmbientacao.provenance)}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {(
                    [
                      ['universo', 'Universo'],
                      ['ambientacao', 'Ambientação'],
                      ['epoca', 'Época / Tempo'],
                      ['localInicial', 'Local inicial'],
                    ] as const
                  ).map(([field, label]) => (
                    <div key={field}>
                      <label className="block text-[11px] text-[var(--elly-muted)] mb-1">{label}</label>
                      <input
                        type="text"
                        value={config.universoAmbientacao[field]}
                        onChange={(e) =>
                          setConfig((p) => ({
                            ...p,
                            universoAmbientacao: { ...p.universoAmbientacao, [field]: e.target.value },
                          }))
                        }
                        className="w-full min-h-[40px] rounded-xl border border-[var(--elly-border)] bg-[var(--elly-surface)] px-3 text-sm text-[var(--elly-text)]"
                      />
                    </div>
                  ))}
                </div>
                <div>
                  <label className="block text-[11px] text-[var(--elly-muted)] mb-1">Regras do universo</label>
                  <textarea
                    rows={2}
                    value={config.universoAmbientacao.regrasUniverso}
                    onChange={(e) =>
                      setConfig((p) => ({
                        ...p,
                        universoAmbientacao: { ...p.universoAmbientacao, regrasUniverso: e.target.value },
                      }))
                    }
                    className="w-full rounded-xl border border-[var(--elly-border)] bg-[var(--elly-surface)] p-3 text-sm text-[var(--elly-text)]"
                  />
                </div>
              </section>

              {/* Section 3: Personagem controlada pelo usuário */}
              <section className="rounded-2xl border border-purple-500/35 bg-purple-950/15 p-4 sm:p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-white flex items-center gap-2">
                    <UserCheck className="h-4 w-4 text-purple-300" />
                    3. Personagem controlada pelo usuário
                  </h3>
                  {provenanceBadge(config.personagemControladaUsuario.provenance)}
                </div>
                <p className="text-xs text-[var(--elly-muted)]">
                  Qual personagem será controlada por você? (A IA nunca escreverá falas, ações ou pensamentos por esta personagem.)
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <select
                    value={config.personagemControladaUsuario.characterId || config.personagemControladaUsuario.characterName}
                    onChange={(e) => {
                      const val = e.target.value;
                      const found = config.personagens.find((c) => c.id === val || c.nome === val);
                      setConfig((p) => ({
                        ...p,
                        personagemControladaUsuario: {
                          ...p.personagemControladaUsuario,
                          characterId: found?.id || '',
                          characterName: found?.nome || val,
                          provenance: 'Informada diretamente pelo usuário',
                        },
                        personagens: p.personagens.map((c) => ({
                          ...c,
                          controlMode: found && c.id === found.id ? 'user' : 'ai',
                        })),
                      }));
                    }}
                    className="w-full min-h-[42px] rounded-xl border border-[var(--elly-border)] bg-[var(--elly-surface)] px-3 text-sm text-[var(--elly-text)]"
                  >
                    <option value="">Selecionar personagem...</option>
                    {config.personagens.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.nome || 'Sem nome'}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={config.personagemControladaUsuario.characterName}
                    onChange={(e) =>
                      setConfig((p) => ({
                        ...p,
                        personagemControladaUsuario: {
                          ...p.personagemControladaUsuario,
                          characterName: e.target.value,
                          provenance: 'Informada diretamente pelo usuário',
                        },
                      }))
                    }
                    placeholder="Ou digite o nome da sua personagem"
                    className="w-full min-h-[42px] rounded-xl border border-[var(--elly-border)] bg-[var(--elly-surface)] px-3 text-sm text-[var(--elly-text)]"
                  />
                </div>
              </section>

              {/* Section 4 & 7: Personagens da história (27 campos) + Tags individuais (10 campos) */}
              <section ref={sectionRefs.personagens} className="rounded-2xl border border-[var(--elly-border)] bg-[var(--elly-bg)]/70 p-4 sm:p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-white flex items-center gap-2">
                      <Users className="h-4 w-4 text-purple-400" />
                      4. Personagens da história & 7. Tags individuais ({config.personagens.length})
                    </h3>
                    <p className="text-xs text-[var(--elly-muted)]">
                      Todos os personagens encontrados com fichas editáveis completas e tags individuais detalhadas.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const newChar = createEmptySimplifiedCharacter(config.personagens.length, {
                        nome: `Novo personagem ${config.personagens.length + 1}`,
                      });
                      setConfig((p) => ({ ...p, personagens: [...p.personagens, newChar] }));
                      setExpandedCharIds((prev) => ({ ...prev, [newChar.id]: true }));
                    }}
                    className="elly-btn-primary inline-flex min-h-[38px] items-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Adicionar personagem
                  </button>
                </div>

                <div className="space-y-3">
                  {config.personagens.map((char, cIdx) => {
                    const isOpen = expandedCharIds[char.id] ?? cIdx === 0;
                    return (
                      <div
                        key={char.id}
                        className="rounded-2xl border border-[var(--elly-border)] bg-[var(--elly-surface)] overflow-hidden"
                      >
                        <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-[var(--elly-border)]/70">
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedCharIds((prev) => ({ ...prev, [char.id]: !isOpen }))
                            }
                            className="flex items-center gap-2.5 text-left flex-1 min-w-0"
                          >
                            <span
                              className="h-3 w-3 rounded-full shrink-0"
                              style={{ backgroundColor: char.color }}
                            />
                            <span className="text-sm font-semibold text-white truncate">
                              {char.nome || `Personagem ${cIdx + 1}`}
                            </span>
                            {char.controlMode === 'user' && (
                              <span className="rounded-md border border-purple-500/45 bg-purple-600/20 px-2 py-0.5 text-[10px] font-semibold text-purple-200 shrink-0">
                                Controlada por você
                              </span>
                            )}
                            <span className="text-[11px] text-[var(--elly-muted)] shrink-0">
                              ({char.tagsIndividuais.length} tags)
                            </span>
                            {isOpen ? (
                              <ChevronUp className="h-4 w-4 text-[var(--elly-muted)] ml-auto shrink-0" />
                            ) : (
                              <ChevronDown className="h-4 w-4 text-[var(--elly-muted)] ml-auto shrink-0" />
                            )}
                          </button>
                          <button
                            type="button"
                            aria-label={`Remover personagem ${char.nome}`}
                            onClick={() =>
                              setConfig((p) => ({
                                ...p,
                                personagens: p.personagens.filter((x) => x.id !== char.id),
                              }))
                            }
                            className="flex h-8 w-8 items-center justify-center rounded-lg text-rose-400 hover:bg-rose-500/15 shrink-0"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>

                        {isOpen && (
                          <div className="p-4 space-y-5">
                            {/* Control mode switch */}
                            <div className="flex flex-wrap items-center gap-3 text-xs">
                              <span className="text-[var(--elly-muted)]">Controle:</span>
                              <button
                                type="button"
                                onClick={() =>
                                  setConfig((p) => ({
                                    ...p,
                                    personagens: p.personagens.map((x) =>
                                      x.id === char.id ? { ...x, controlMode: 'ai' } : x,
                                    ),
                                  }))
                                }
                                className={`rounded-lg border px-3 py-1 ${
                                  char.controlMode === 'ai'
                                    ? 'border-purple-500 bg-purple-600/20 text-white'
                                    : 'border-[var(--elly-border)] text-[var(--elly-muted)]'
                                }`}
                              >
                                Interpretado pela IA
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setConfig((p) => ({
                                    ...p,
                                    personagemControladaUsuario: {
                                      ...p.personagemControladaUsuario,
                                      characterId: char.id,
                                      characterName: char.nome,
                                      provenance: 'Informada diretamente pelo usuário',
                                    },
                                    personagens: p.personagens.map((x) => ({
                                      ...x,
                                      controlMode: x.id === char.id ? 'user' : 'ai',
                                    })),
                                  }))
                                }
                                className={`rounded-lg border px-3 py-1 ${
                                  char.controlMode === 'user'
                                    ? 'border-purple-500 bg-purple-600/20 text-white'
                                    : 'border-[var(--elly-border)] text-[var(--elly-muted)]'
                                }`}
                              >
                                Controlada pelo usuário
                              </button>
                            </div>

                            {/* 27-field sheet grid */}
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                              {CHAR_SHEET_FIELDS.map(({ key, label, multiline }) => {
                                const val = String(char[key] || '');
                                const fieldProv = char.provenance?.[key];
                                return (
                                  <div key={key} className={multiline ? 'sm:col-span-2' : ''}>
                                    <div className="flex items-center justify-between gap-2 mb-1">
                                      <label className="text-[11px] font-medium text-[var(--elly-muted)]">
                                        {label}
                                      </label>
                                      {provenanceBadge(fieldProv)}
                                    </div>
                                    {multiline ? (
                                      <textarea
                                        rows={2}
                                        value={val}
                                        onChange={(e) => updateCharField(char.id, key, e.target.value)}
                                        className="w-full rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] p-2.5 text-xs text-[var(--elly-text)]"
                                      />
                                    ) : (
                                      <input
                                        type="text"
                                        value={val}
                                        onChange={(e) => updateCharField(char.id, key, e.target.value)}
                                        className="w-full min-h-[38px] rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] px-3 text-xs text-[var(--elly-text)]"
                                      />
                                    )}
                                  </div>
                                );
                              })}
                            </div>

                            {/* Section 7: Individual 10-field character tags */}
                            <div className="pt-4 border-t border-[var(--elly-border)] space-y-3">
                              <div className="flex items-center justify-between gap-2">
                                <h4 className="text-xs font-semibold text-purple-200">
                                  Tags individuais de {char.nome || 'personagem'} (10 campos editáveis)
                                </h4>
                                <button
                                  type="button"
                                  onClick={() => {
                                    const newTag = createEmptySimplifiedCharTag(
                                      char.nome,
                                      char.tagsIndividuais.length,
                                    );
                                    setConfig((p) => ({
                                      ...p,
                                      personagens: p.personagens.map((c) =>
                                        c.id === char.id
                                          ? { ...c, tagsIndividuais: [...c.tagsIndividuais, newTag] }
                                          : c,
                                      ),
                                    }));
                                  }}
                                  className="inline-flex min-h-[34px] items-center gap-1 rounded-xl border border-purple-500/45 bg-purple-600/15 px-3 text-xs font-medium text-purple-200"
                                >
                                  <Plus className="h-3.5 w-3.5" />
                                  Nova tag individual
                                </button>
                              </div>

                              {char.tagsIndividuais.map((tag, tIdx) => (
                                <div
                                  key={tag.id}
                                  className="rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] p-3.5 space-y-2.5"
                                >
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div className="flex items-center gap-2">
                                      <input
                                        type="checkbox"
                                        checked={tag.active}
                                        onChange={(e) =>
                                          updateCharTag(char.id, tag.id, { active: e.target.checked })
                                        }
                                        className="h-4 w-4 accent-purple-500"
                                      />
                                      <span className="text-xs font-semibold text-white">
                                        {tag.name || `Tag ${tIdx + 1}`}
                                      </span>
                                      {provenanceBadge(tag.provenance)}
                                    </div>
                                    <div className="flex items-center gap-1">
                                      <button
                                        type="button"
                                        disabled={tIdx === 0}
                                        onClick={() => moveCharTag(char.id, tIdx, -1)}
                                        className="p-1 text-[var(--elly-muted)] hover:text-white disabled:opacity-30"
                                      >
                                        <ArrowUp className="h-3.5 w-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        disabled={tIdx === char.tagsIndividuais.length - 1}
                                        onClick={() => moveCharTag(char.id, tIdx, 1)}
                                        className="p-1 text-[var(--elly-muted)] hover:text-white disabled:opacity-30"
                                      >
                                        <ArrowDown className="h-3.5 w-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setConfig((p) => ({
                                            ...p,
                                            personagens: p.personagens.map((c) =>
                                              c.id === char.id
                                                ? {
                                                    ...c,
                                                    tagsIndividuais: c.tagsIndividuais.filter(
                                                      (x) => x.id !== tag.id,
                                                    ),
                                                  }
                                                : c,
                                            ),
                                          }))
                                        }
                                        className="p-1 text-rose-400 hover:bg-rose-500/15 rounded"
                                      >
                                        <Trash2 className="h-3.5 w-3.5" />
                                      </button>
                                    </div>
                                  </div>

                                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                    {(
                                      [
                                        ['name', 'Nome da tag'],
                                        ['characterName', 'Personagem relacionado'],
                                        ['description', 'Descrição'],
                                        ['howActs', 'Como o personagem age nesta tag'],
                                        ['whatThinksFeels', 'O que pensa ou sente'],
                                        ['howSpeaks', 'Como fala'],
                                        ['howOthersReact', 'Como os demais reagem'],
                                        ['whatToAvoid', 'O que evitar'],
                                        ['whenToApply', 'Quando aplicar'],
                                        ['specificAiRules', 'Regras específicas para a IA'],
                                      ] as Array<[keyof SimplifiedCharacterTagDetail, string]>
                                    ).map(([fKey, fLabel]) => (
                                      <div key={fKey}>
                                        <label className="block text-[10px] text-[var(--elly-muted)] mb-0.5">
                                          {fLabel}
                                        </label>
                                        <input
                                          type="text"
                                          value={String(tag[fKey] || '')}
                                          onChange={(e) =>
                                            updateCharTag(char.id, tag.id, {
                                              [fKey]: e.target.value,
                                              provenance: 'Informada diretamente pelo usuário',
                                            })
                                          }
                                          className="w-full min-h-[34px] rounded-lg border border-[var(--elly-border)] bg-[var(--elly-surface)] px-2.5 text-xs text-[var(--elly-text)]"
                                        />
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>

              {/* Section 5: Relações entre os personagens */}
              <section className="rounded-2xl border border-[var(--elly-border)] bg-[var(--elly-bg)]/70 p-4 sm:p-5 space-y-2">
                <h3 className="text-sm font-semibold text-white">5. Relações entre os personagens</h3>
                <textarea
                  rows={3}
                  value={config.relacoesEntrePersonagens}
                  onChange={(e) =>
                    setConfig((p) => ({ ...p, relacoesEntrePersonagens: e.target.value }))
                  }
                  className="w-full rounded-xl border border-[var(--elly-border)] bg-[var(--elly-surface)] p-3 text-sm text-[var(--elly-text)]"
                />
              </section>

              {/* Section 6: Tags gerais da história */}
              <section ref={sectionRefs.tags} className="rounded-2xl border border-[var(--elly-border)] bg-[var(--elly-bg)]/70 p-4 sm:p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-white">
                    6. Tags gerais da história ({config.tagsGerais.length})
                  </h3>
                  <button
                    type="button"
                    onClick={() => {
                      const newTag: SimplifiedGeneralTag = {
                        id: `sgtag-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                        name: 'Nova tag geral',
                        instruction: '',
                        active: true,
                        order: config.tagsGerais.length,
                        provenance: 'Informada diretamente pelo usuário',
                      };
                      setConfig((p) => ({ ...p, tagsGerais: [...p.tagsGerais, newTag] }));
                    }}
                    className="inline-flex min-h-[34px] items-center gap-1 rounded-xl border border-purple-500/45 bg-purple-600/15 px-3 text-xs font-medium text-purple-200"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Nova tag geral
                  </button>
                </div>

                <div className="space-y-2">
                  {config.tagsGerais.map((tag, idx) => (
                    <div
                      key={tag.id}
                      className="rounded-xl border border-[var(--elly-border)] bg-[var(--elly-surface)] p-3 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 flex-1 min-w-0">
                          <input
                            type="checkbox"
                            checked={tag.active}
                            onChange={(e) =>
                              setConfig((p) => ({
                                ...p,
                                tagsGerais: p.tagsGerais.map((t) =>
                                  t.id === tag.id ? { ...t, active: e.target.checked } : t,
                                ),
                              }))
                            }
                            className="h-4 w-4 accent-purple-500"
                          />
                          <input
                            type="text"
                            value={tag.name}
                            onChange={(e) =>
                              setConfig((p) => ({
                                ...p,
                                tagsGerais: p.tagsGerais.map((t) =>
                                  t.id === tag.id ? { ...t, name: e.target.value } : t,
                                ),
                              }))
                            }
                            className="flex-1 min-h-[34px] rounded-lg border border-[var(--elly-border)] bg-[var(--elly-bg)] px-2.5 text-xs font-semibold text-white"
                          />
                          {provenanceBadge(tag.provenance)}
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => moveGeneralTag(idx, -1)}
                            className="p-1 text-[var(--elly-muted)] hover:text-white disabled:opacity-30"
                          >
                            <ArrowUp className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === config.tagsGerais.length - 1}
                            onClick={() => moveGeneralTag(idx, 1)}
                            className="p-1 text-[var(--elly-muted)] hover:text-white disabled:opacity-30"
                          >
                            <ArrowDown className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setConfig((p) => ({
                                ...p,
                                tagsGerais: p.tagsGerais.filter((t) => t.id !== tag.id),
                              }))
                            }
                            className="p-1 text-rose-400 hover:bg-rose-500/15 rounded"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                      <input
                        type="text"
                        value={tag.instruction}
                        onChange={(e) =>
                          setConfig((p) => ({
                            ...p,
                            tagsGerais: p.tagsGerais.map((t) =>
                              t.id === tag.id ? { ...t, instruction: e.target.value } : t,
                            ),
                          }))
                        }
                        placeholder="Instrução da tag geral para a IA..."
                        className="w-full min-h-[34px] rounded-lg border border-[var(--elly-border)] bg-[var(--elly-bg)] px-2.5 text-xs text-[var(--elly-text)]"
                      />
                    </div>
                  ))}
                </div>
              </section>

              {/* Section 8: História anterior */}
              <section className="rounded-2xl border border-[var(--elly-border)] bg-[var(--elly-bg)]/70 p-4 sm:p-5 space-y-2">
                <h3 className="text-sm font-semibold text-white">8. História anterior</h3>
                <textarea
                  rows={3}
                  value={config.historiaAnterior}
                  onChange={(e) =>
                    setConfig((p) => ({ ...p, historiaAnterior: e.target.value }))
                  }
                  className="w-full rounded-xl border border-[var(--elly-border)] bg-[var(--elly-surface)] p-3 text-sm text-[var(--elly-text)]"
                />
              </section>

              {/* Section 9: Momento atual (13 campos) */}
              <section ref={sectionRefs.momento} className="rounded-2xl border border-purple-500/35 bg-[var(--elly-bg)]/70 p-4 sm:p-5 space-y-3">
                <h3 className="text-sm font-semibold text-white flex items-center gap-2">
                  <Layers className="h-4 w-4 text-purple-400" />
                  9. Momento atual (13 campos de ponto de partida imediato)
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {MOMENTO_FIELDS.map(({ key, label }) => (
                    <div key={key} className={key === 'acaoInicial' ? 'sm:col-span-2' : ''}>
                      <label className="block text-[11px] font-medium text-[var(--elly-muted)] mb-1">
                        {label}
                      </label>
                      <textarea
                        rows={2}
                        value={config.momentoAtual[key]}
                        onChange={(e) =>
                          setConfig((p) => ({
                            ...p,
                            momentoAtual: { ...p.momentoAtual, [key]: e.target.value },
                          }))
                        }
                        className="w-full rounded-xl border border-[var(--elly-border)] bg-[var(--elly-surface)] p-2.5 text-xs text-[var(--elly-text)]"
                      />
                    </div>
                  ))}
                </div>
              </section>

              {/* Section 10: Memória inicial */}
              <section className="rounded-2xl border border-[var(--elly-border)] bg-[var(--elly-bg)]/70 p-4 sm:p-5 space-y-3">
                <h3 className="text-sm font-semibold text-white">10. Memória inicial</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {(
                    [
                      ['acontecimentosImportantes', 'Acontecimentos importantes'],
                      ['relacoes', 'Relações'],
                      ['promessas', 'Promessas'],
                      ['segredos', 'Segredos'],
                      ['conflitos', 'Conflitos'],
                      ['regrasUniverso', 'Regras do universo'],
                      ['caracteristicas', 'Características permanentes'],
                      ['fatosIncontraditorios', 'Fatos que não podem ser contraditos'],
                      ['infosOcultas', 'Informações ocultas entre personagens'],
                    ] as Array<[keyof SimplifiedStoryConfig['memoriaInicial'], string]>
                  ).map(([key, label]) => (
                    <div key={key}>
                      <label className="block text-[11px] text-[var(--elly-muted)] mb-1">{label}</label>
                      <textarea
                        rows={2}
                        value={config.memoriaInicial[key]}
                        onChange={(e) =>
                          setConfig((p) => ({
                            ...p,
                            memoriaInicial: { ...p.memoriaInicial, [key]: e.target.value },
                          }))
                        }
                        className="w-full rounded-xl border border-[var(--elly-border)] bg-[var(--elly-surface)] p-2.5 text-xs text-[var(--elly-text)]"
                      />
                    </div>
                  ))}
                </div>
              </section>

              {/* Section 11: Regras da narrativa */}
              <section className="rounded-2xl border border-[var(--elly-border)] bg-[var(--elly-bg)]/70 p-4 sm:p-5 space-y-3">
                <h3 className="text-sm font-semibold text-white">11. Regras da narrativa</h3>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {(
                    [
                      ['regrasObrigatorias', 'Regras obrigatórias'],
                      ['regrasPrioritarias', 'Regras prioritárias'],
                      ['regrasGerais', 'Regras gerais'],
                    ] as const
                  ).map(([key, label]) => (
                    <div key={key}>
                      <label className="block text-[11px] text-[var(--elly-muted)] mb-1">{label}</label>
                      <textarea
                        rows={3}
                        value={config.regrasNarrativa[key]}
                        onChange={(e) =>
                          setConfig((p) => ({
                            ...p,
                            regrasNarrativa: { ...p.regrasNarrativa, [key]: e.target.value },
                          }))
                        }
                        className="w-full rounded-xl border border-[var(--elly-border)] bg-[var(--elly-surface)] p-2.5 text-xs text-[var(--elly-text)]"
                      />
                    </div>
                  ))}
                </div>
              </section>

              {/* Section 12: Temas sensíveis */}
              <section className="rounded-2xl border border-[var(--elly-border)] bg-[var(--elly-bg)]/70 p-4 sm:p-5 space-y-3">
                <h3 className="text-sm font-semibold text-white">12. Temas sensíveis & Intensidade</h3>
                <div className="flex flex-wrap items-center gap-4 text-xs">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={config.temasSensiveis.isAdult20}
                      onChange={(e) =>
                        setConfig((p) => ({
                          ...p,
                          temasSensiveis: { ...p.temasSensiveis, isAdult20: e.target.checked },
                        }))
                      }
                      className="h-4 w-4 accent-purple-500"
                    />
                    Categoria +20 ativa
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={config.temasSensiveis.mostrarAvisos}
                      onChange={(e) =>
                        setConfig((p) => ({
                          ...p,
                          temasSensiveis: { ...p.temasSensiveis, mostrarAvisos: e.target.checked },
                        }))
                      }
                      className="h-4 w-4 accent-purple-500"
                    />
                    Exibir avisos de conteúdo
                  </label>
                </div>
                <textarea
                  rows={2}
                  value={config.temasSensiveis.avisosConteudo}
                  onChange={(e) =>
                    setConfig((p) => ({
                      ...p,
                      temasSensiveis: { ...p.temasSensiveis, avisosConteudo: e.target.value },
                    }))
                  }
                  placeholder="Avisos de conteúdo / temas sensíveis identificados..."
                  className="w-full rounded-xl border border-[var(--elly-border)] bg-[var(--elly-surface)] p-2.5 text-xs text-[var(--elly-text)]"
                />
              </section>

              {/* Section 13: Arquivos utilizados */}
              <section className="rounded-2xl border border-[var(--elly-border)] bg-[var(--elly-bg)]/70 p-4 sm:p-5 space-y-2">
                <h3 className="text-sm font-semibold text-white">13. Arquivos utilizados ({config.arquivosUtilizados.length})</h3>
                {config.arquivosUtilizados.length === 0 ? (
                  <p className="text-xs text-[var(--elly-muted)]">Somente prompt em texto utilizado.</p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {config.arquivosUtilizados.map((af) => (
                      <span
                        key={af.id}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--elly-border)] bg-[var(--elly-surface)] px-3 py-1.5 text-xs text-[var(--elly-text)]"
                      >
                        <FileText className="h-3.5 w-3.5 text-purple-400" />
                        {af.name} ({af.extractedChars.toLocaleString('pt-BR')} chars)
                      </span>
                    ))}
                  </div>
                )}
              </section>

              {/* Section 14: Informações que precisam de confirmação */}
              <section className="rounded-2xl border border-amber-500/35 bg-amber-950/15 p-4 sm:p-5 space-y-3">
                <h3 className="text-sm font-semibold text-amber-100">
                  14. Informações que precisam de confirmação ({config.informacoesConfirmacao.length})
                </h3>
                {config.informacoesConfirmacao.length === 0 ? (
                  <p className="text-xs text-amber-100/75">
                    Nenhuma pendência aberta identificada pela análise.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {config.informacoesConfirmacao.map((item) => (
                      <div
                        key={item.id}
                        className="rounded-xl border border-amber-500/30 bg-[var(--elly-surface)] p-3 flex items-start justify-between gap-3"
                      >
                        <div className="space-y-1">
                          <div className="flex items-center gap-2">
                            <span className="text-[10px] font-semibold uppercase text-purple-300">
                              {item.section}
                            </span>
                            {provenanceBadge(item.provenance)}
                          </div>
                          <p className="text-xs text-white">{item.question}</p>
                          {item.suggestedValue && (
                            <p className="text-[11px] text-[var(--elly-muted)]">
                              Sugestão: {item.suggestedValue}
                            </p>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setConfig((p) => ({
                              ...p,
                              informacoesConfirmacao: p.informacoesConfirmacao.map((q) =>
                                q.id === item.id ? { ...q, resolved: !q.resolved } : q,
                              ),
                            }))
                          }
                          className={`rounded-lg border px-2.5 py-1 text-[11px] shrink-0 ${
                            item.resolved
                              ? 'border-emerald-500/50 bg-emerald-500/20 text-emerald-200'
                              : 'border-[var(--elly-border)] text-[var(--elly-muted)]'
                          }`}
                        >
                          {item.resolved ? 'Confirmada' : 'Marcar confirmada'}
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          )}
        </div>

        {/* Sticky Review Footer */}
        {step === 'review' && (
          <div className="shrink-0 px-5 py-3.5 border-t border-[var(--elly-border)] bg-[var(--elly-bg)]/95 flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={onCancel}
              className="min-h-[42px] rounded-xl border border-[var(--elly-border)] px-4 text-xs font-medium text-[var(--elly-muted)] hover:text-white"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={handleAcceptAndStart}
              className="elly-btn-primary min-h-[44px] rounded-xl px-6 text-sm font-semibold inline-flex items-center gap-2 disabled:opacity-50"
            >
              <Check className="h-4 w-4" />
              <span>
                {saving
                  ? 'Preparando história...'
                  : existingStory
                    ? 'Salvar configuração e voltar ao chat'
                    : 'Aceitar configuração e iniciar'}
              </span>
            </button>
          </div>
        )}
      </div>

      {/* Re-analysis Diff Confirmation Sub-Modal */}
      {pendingDiff && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/80 p-4">
          <div className="elly-card w-full max-w-2xl rounded-2xl border border-purple-500/50 bg-[var(--elly-surface)] p-5 space-y-4 max-h-[85dvh] flex flex-col">
            <h3 className="text-lg font-semibold text-white">
              Comparação da reanálise dos arquivos
            </h3>
            <p className="text-xs text-[var(--elly-muted)]">
              Suas alterações manuais não foram sobrescritas automaticamente. Escolha como deseja aplicar as informações novas:
            </p>
            <div className="flex-1 min-h-0 overflow-y-auto space-y-2">
              {pendingDiff.diffs.length === 0 ? (
                <p className="text-xs text-emerald-300">
                  Nenhuma diferença relevante detectada em relação à configuração atual.
                </p>
              ) : (
                pendingDiff.diffs.map((d, idx) => (
                  <div
                    key={idx}
                    className="rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] p-3 text-xs space-y-1"
                  >
                    <p className="font-semibold text-purple-300">
                      {d.section} · {d.label}
                    </p>
                    <p className="text-[var(--elly-muted)]">Atual: {d.currentValue}</p>
                    <p className="text-emerald-200">Nova análise: {d.nextValue}</p>
                  </div>
                ))
              )}
            </div>
            <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-[var(--elly-border)]">
              <button
                type="button"
                onClick={() => setPendingDiff(null)}
                className="min-h-[38px] rounded-xl border border-[var(--elly-border)] px-3 text-xs text-[var(--elly-muted)]"
              >
                Cancelar a atualização
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfig((curr) => applySimplifiedConfigMerge(curr, pendingDiff.incoming, 'keep'));
                  setPendingDiff(null);
                  setStep('review');
                }}
                className="min-h-[38px] rounded-xl border border-[var(--elly-border)] px-3 text-xs text-white"
              >
                Manter a configuração atual
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfig((curr) => applySimplifiedConfigMerge(curr, pendingDiff.incoming, 'merge'));
                  setPendingDiff(null);
                  setStep('review');
                }}
                className="min-h-[38px] rounded-xl border border-purple-500/50 bg-purple-600/20 px-3 text-xs font-semibold text-purple-200"
              >
                Mesclar informações
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfig((curr) => applySimplifiedConfigMerge(curr, pendingDiff.incoming, 'replace'));
                  setPendingDiff(null);
                  setStep('review');
                }}
                className="elly-btn-primary min-h-[38px] rounded-xl px-4 text-xs font-semibold"
              >
                Substituir informações
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
