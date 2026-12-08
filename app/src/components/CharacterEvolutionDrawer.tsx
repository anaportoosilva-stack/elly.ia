import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  GitCommitHorizontal,
  History,
  Pencil,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  CharacterEvolutionChangeSource,
  CharacterEvolutionDimension,
  CharacterEvolutionEntry,
  Story,
} from '../types/elly';
import {
  EVOLUTION_ASPECT_OPTIONS,
  findMatchingEvolutionTrack,
  formatEvolutionValueTrail,
  getEvolutionAspectLabel,
  getEvolutionAspectOption,
  getEvolutionHistory,
} from '../utils/evolutionTimeline';

interface CharacterEvolutionDrawerProps {
  story: Story;
  evolutions: CharacterEvolutionEntry[];
  onAddEvolution: (
    evo: Omit<CharacterEvolutionEntry, 'id' | 'storyId' | 'createdAt' | 'history'>,
  ) => Promise<void>;
  onCorrectEvolution?: (
    evolutionId: string,
    patch: {
      newState: string;
      trustScore?: number | null;
      triggerReason?: string;
      triggerEvent?: string;
      sceneReference?: string;
      inStoryDate?: string;
    },
  ) => Promise<void>;
  onDeleteEvolution: (id: string) => Promise<void>;
  onExtractWithAi: () => Promise<void>;
  extracting?: boolean;
  onClose: () => void;
}

const SOURCE_LABELS: Record<CharacterEvolutionChangeSource, { label: string; className: string }> = {
  manual: {
    label: 'Manual',
    className: 'bg-purple-950/70 border-purple-500/35 text-purple-200',
  },
  ai: {
    label: 'IA',
    className: 'bg-sky-950/70 border-sky-500/35 text-sky-200',
  },
  manual_correction: {
    label: 'Correção manual',
    className: 'bg-amber-950/70 border-amber-500/40 text-amber-200',
  },
  migration: {
    label: 'Registro anterior',
    className: 'bg-slate-900/80 border-slate-500/35 text-slate-300',
  },
};

function formatStepTimestamp(ts?: number): string {
  if (!ts) return '';
  try {
    return new Date(ts).toLocaleString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

export const CharacterEvolutionDrawer: React.FC<CharacterEvolutionDrawerProps> = ({
  story,
  evolutions,
  onAddEvolution,
  onCorrectEvolution,
  onDeleteEvolution,
  onExtractWithAi,
  extracting = false,
  onClose,
}) => {
  const [selectedChar, setSelectedChar] = useState<string>('all');
  const [characterName, setCharacterName] = useState(
    story.characters?.[0]?.name || '',
  );
  const [targetCharacterName, setTargetCharacterName] = useState('');
  const [dimension, setDimension] = useState<CharacterEvolutionDimension>('confianca');
  const [newState, setNewState] = useState('');
  const [trustScore, setTrustScore] = useState<string>('');
  const [triggerReason, setTriggerReason] = useState('');
  const [triggerEvent, setTriggerEvent] = useState('');
  const [inStoryDate, setInStoryDate] = useState('');
  const [sceneReference, setSceneReference] = useState('');
  const [saving, setSaving] = useState(false);

  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [correctingId, setCorrectingId] = useState<string | null>(null);
  const [corrState, setCorrState] = useState('');
  const [corrScore, setCorrScore] = useState('');
  const [corrReason, setCorrReason] = useState('');
  const [corrEvent, setCorrEvent] = useState('');
  const [corrScene, setCorrScene] = useState('');
  const [corrSaving, setCorrSaving] = useState(false);

  const characterNames = useMemo(
    () =>
      Array.from(
        new Set([
          ...(story.characters || []).map((c) => c.name),
          ...evolutions.map((e) => e.characterName),
          ...evolutions.map((e) => e.targetCharacterName || ''),
        ]),
      ).filter(Boolean),
    [evolutions, story.characters],
  );

  const visible = useMemo(() => {
    const base =
      selectedChar === 'all'
        ? evolutions
        : evolutions.filter(
            (e) =>
              e.characterName.toLowerCase() === selectedChar.toLowerCase() ||
              (e.targetCharacterName || '').toLowerCase() === selectedChar.toLowerCase(),
          );
    return [...base].sort(
      (a, b) => (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0),
    );
  }, [evolutions, selectedChar]);

  const matchingTrack = useMemo(
    () =>
      findMatchingEvolutionTrack(evolutions, {
        characterName,
        dimension,
        targetCharacterName,
      }),
    [evolutions, characterName, dimension, targetCharacterName],
  );

  const selectedAspectMeta = useMemo(
    () => getEvolutionAspectOption(dimension),
    [dimension],
  );

  const toggleExpanded = (id: string) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const openCorrection = (ev: CharacterEvolutionEntry) => {
    setCorrectingId(ev.id);
    setCorrState(ev.newState);
    setCorrScore(typeof ev.trustScore === 'number' ? String(ev.trustScore) : '');
    setCorrReason('');
    setCorrEvent('');
    setCorrScene(ev.sceneReference || ev.inStoryDate || '');
  };

  const closeCorrection = () => {
    setCorrectingId(null);
    setCorrState('');
    setCorrScore('');
    setCorrReason('');
    setCorrEvent('');
    setCorrScene('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!characterName.trim() || !newState.trim()) return;
    setSaving(true);
    try {
      const parsedScore = trustScore.trim() !== '' ? Number(trustScore) : undefined;
      await onAddEvolution({
        characterName: characterName.trim(),
        targetCharacterName: targetCharacterName.trim() || undefined,
        dimension,
        newState: newState.trim(),
        triggerReason: triggerReason.trim() || undefined,
        triggerEvent: triggerEvent.trim() || undefined,
        inStoryDate: inStoryDate.trim() || undefined,
        sceneReference: sceneReference.trim() || undefined,
        trustScore: parsedScore !== undefined && Number.isFinite(parsedScore) ? parsedScore : undefined,
        status: 'confirmada',
      });
      setNewState('');
      setTrustScore('');
      setTriggerReason('');
      setTriggerEvent('');
      setSceneReference('');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveCorrection = async (ev: CharacterEvolutionEntry, e: React.FormEvent) => {
    e.preventDefault();
    if (!onCorrectEvolution || !corrState.trim()) return;
    setCorrSaving(true);
    try {
      const parsedScore = corrScore.trim() !== '' ? Number(corrScore) : undefined;
      await onCorrectEvolution(ev.id, {
        newState: corrState.trim(),
        trustScore:
          parsedScore !== undefined && Number.isFinite(parsedScore) ? parsedScore : undefined,
        triggerReason: corrReason.trim() || 'Correção manual pela autora',
        triggerEvent: corrEvent.trim() || undefined,
        sceneReference: corrScene.trim() || undefined,
      });
      closeCorrection();
      setExpandedIds((prev) => ({ ...prev, [ev.id]: true }));
    } finally {
      setCorrSaving(false);
    }
  };

  const primaryAspects = useMemo(
    () => EVOLUTION_ASPECT_OPTIONS.filter((opt) => !opt.legacy),
    [],
  );
  const legacyAspects = useMemo(
    () => EVOLUTION_ASPECT_OPTIONS.filter((opt) => opt.legacy),
    [],
  );

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/70 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Linha do Tempo de Evolução"
    >
      <div className="w-full max-w-lg h-full bg-[#120E1D] border-l border-purple-500/30 flex flex-col pt-safe pb-safe">
        <div className="flex items-center justify-between gap-2 px-4 py-3.5 border-b border-[var(--elly-border)]">
          <div>
            <h2 className="text-base font-semibold text-white flex items-center gap-2">
              <GitCommitHorizontal className="h-4 w-4 text-purple-400" />
              <span>Linha do Tempo de Evolução</span>
            </h2>
            <p className="text-xs text-[var(--elly-muted)]">
              Registro contínuo único por personagem e aspecto, com valor atual e histórico completo.
            </p>
          </div>
          <button
            type="button"
            aria-label="Fechar Evolução"
            onClick={onClose}
            className="h-9 w-9 rounded-xl border border-[var(--elly-border)] flex items-center justify-center text-[var(--elly-muted)] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <select
              aria-label="Filtrar evoluções por personagem"
              value={selectedChar}
              onChange={(e) => setSelectedChar(e.target.value)}
              className="min-h-[38px] rounded-xl border border-[var(--elly-border)] bg-[var(--elly-surface)] px-3 text-xs text-[var(--elly-text)]"
            >
              <option value="all">Todos os registros ({evolutions.length})</option>
              {characterNames.map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={extracting}
              onClick={onExtractWithAi}
              className="inline-flex items-center gap-1.5 rounded-lg border border-purple-500/40 bg-purple-600/20 px-2.5 py-1.5 text-xs font-medium text-purple-100 hover:bg-purple-600/35 disabled:opacity-50"
            >
              <Sparkles className="h-3.5 w-3.5 text-purple-300" />
              <span>{extracting ? 'Extraindo...' : 'Detectar evolução'}</span>
            </button>
          </div>

          <form
            onSubmit={handleSubmit}
            className="rounded-xl border border-[var(--elly-border)] bg-[var(--elly-surface)] p-3.5 space-y-2.5"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-white">
                {matchingTrack ? 'Atualizar evolução contínua' : 'Novo acompanhamento de evolução'}
              </span>
              {matchingTrack && (
                <span className="rounded-md bg-purple-500/20 border border-purple-400/40 px-1.5 py-0.5 text-[10px] font-medium text-purple-200">
                  Registro único existente
                </span>
              )}
            </div>

            {matchingTrack && (
              <div
                data-testid="existing-track-notice"
                className="rounded-lg border border-purple-500/35 bg-purple-950/35 px-2.5 py-2 text-[11px] text-purple-100 leading-relaxed"
              >
                <span className="font-semibold text-purple-200">Registro existente encontrado:</span>{' '}
                {matchingTrack.characterName}
                {matchingTrack.targetCharacterName ? ` → ${matchingTrack.targetCharacterName}` : ''}{' '}
                ({getEvolutionAspectLabel(matchingTrack.dimension, matchingTrack.aspectLabel)}) está em{' '}
                <span className="font-semibold">
                  {typeof matchingTrack.trustScore === 'number'
                    ? `${matchingTrack.trustScore}/100 · `
                    : ''}
                  {matchingTrack.newState}
                </span>
                . Salvar atualizará este registro e preservará todo o histórico anterior.
              </div>
            )}

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label htmlFor="evo-character" className="block text-[10px] text-[var(--elly-muted)]">
                  Personagem
                </label>
                <input
                  id="evo-character"
                  type="text"
                  list="elly-evo-chars"
                  value={characterName}
                  onChange={(e) => setCharacterName(e.target.value)}
                  placeholder="Ex: Jungkook"
                  className="w-full min-h-[36px] rounded-lg border border-[var(--elly-border)] bg-[var(--elly-bg)] px-2.5 text-xs text-[var(--elly-text)]"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="evo-aspect" className="block text-[10px] text-[var(--elly-muted)]">
                  Aspecto acompanhado
                </label>
                <select
                  id="evo-aspect"
                  value={dimension}
                  onChange={(e) => setDimension(e.target.value as CharacterEvolutionDimension)}
                  className="w-full min-h-[36px] rounded-lg border border-[var(--elly-border)] bg-[var(--elly-bg)] px-2 text-xs text-[var(--elly-text)]"
                >
                  <optgroup label="Aspectos principais">
                    {primaryAspects.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label="Outros aspectos">
                    {legacyAspects.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </optgroup>
                </select>
              </div>
            </div>

            <datalist id="elly-evo-chars">
              {characterNames.map((n) => (
                <option key={n} value={n} />
              ))}
            </datalist>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label htmlFor="evo-target" className="block text-[10px] text-[var(--elly-muted)]">
                  Relacionado a (opcional)
                </label>
                <input
                  id="evo-target"
                  type="text"
                  list="elly-evo-chars"
                  value={targetCharacterName}
                  onChange={(e) => setTargetCharacterName(e.target.value)}
                  placeholder={selectedAspectMeta.suggestsTargetCharacter ? 'Ex: Ana' : 'Outro personagem'}
                  className="w-full min-h-[36px] rounded-lg border border-[var(--elly-border)] bg-[var(--elly-bg)] px-2.5 text-xs text-[var(--elly-text)]"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="evo-score" className="block text-[10px] text-[var(--elly-muted)]">
                  Valor atual 0–100 (opcional)
                </label>
                <input
                  id="evo-score"
                  type="number"
                  min={0}
                  max={100}
                  value={trustScore}
                  onChange={(e) => setTrustScore(e.target.value)}
                  placeholder={
                    matchingTrack && typeof matchingTrack.trustScore === 'number'
                      ? `Atual: ${matchingTrack.trustScore}`
                      : 'Ex: 80'
                  }
                  className="w-full min-h-[36px] rounded-lg border border-[var(--elly-border)] bg-[var(--elly-bg)] px-2.5 text-xs text-[var(--elly-text)]"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label htmlFor="evo-state" className="block text-[10px] text-[var(--elly-muted)]">
                Estado atual
              </label>
              <input
                id="evo-state"
                type="text"
                value={newState}
                onChange={(e) => setNewState(e.target.value)}
                placeholder="Ex: Confiança abalada após confissão, mas disposto a ouvir"
                className="w-full min-h-[38px] rounded-lg border border-[var(--elly-border)] bg-[var(--elly-bg)] px-3 text-xs text-[var(--elly-text)]"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label htmlFor="evo-reason" className="block text-[10px] text-[var(--elly-muted)]">
                  Motivo da mudança
                </label>
                <input
                  id="evo-reason"
                  type="text"
                  value={triggerReason}
                  onChange={(e) => setTriggerReason(e.target.value)}
                  placeholder="Por que mudou?"
                  className="w-full min-h-[36px] rounded-lg border border-[var(--elly-border)] bg-[var(--elly-bg)] px-2.5 text-xs text-[var(--elly-text)]"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="evo-event" className="block text-[10px] text-[var(--elly-muted)]">
                  Acontecimento provocador
                </label>
                <input
                  id="evo-event"
                  type="text"
                  value={triggerEvent}
                  onChange={(e) => setTriggerEvent(e.target.value)}
                  placeholder="Evento na cena..."
                  className="w-full min-h-[36px] rounded-lg border border-[var(--elly-border)] bg-[var(--elly-bg)] px-2.5 text-xs text-[var(--elly-text)]"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label htmlFor="evo-date" className="block text-[10px] text-[var(--elly-muted)]">
                  Data / posição na história
                </label>
                <input
                  id="evo-date"
                  type="text"
                  value={inStoryDate}
                  onChange={(e) => setInStoryDate(e.target.value)}
                  placeholder="Ex: Cap. 4 · Noite de chuva"
                  className="w-full min-h-[36px] rounded-lg border border-[var(--elly-border)] bg-[var(--elly-bg)] px-2.5 text-xs text-[var(--elly-text)]"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="evo-scene" className="block text-[10px] text-[var(--elly-muted)]">
                  Referência da cena
                </label>
                <input
                  id="evo-scene"
                  type="text"
                  value={sceneReference}
                  onChange={(e) => setSceneReference(e.target.value)}
                  placeholder="Ex: Conversa no corredor"
                  className="w-full min-h-[36px] rounded-lg border border-[var(--elly-border)] bg-[var(--elly-bg)] px-2.5 text-xs text-[var(--elly-text)]"
                />
              </div>
            </div>

            <div className="flex justify-end pt-0.5">
              <button
                type="submit"
                disabled={saving || !characterName.trim() || !newState.trim()}
                className="elly-btn-primary rounded-lg px-3.5 py-2 text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                {matchingTrack ? (
                  <>
                    <RefreshCw className="h-3.5 w-3.5" />
                    <span>{saving ? 'Atualizando...' : 'Atualizar registro'}</span>
                  </>
                ) : (
                  <>
                    <Plus className="h-3.5 w-3.5" />
                    <span>{saving ? 'Salvando...' : 'Criar registro'}</span>
                  </>
                )}
              </button>
            </div>
          </form>

          <div className="space-y-3" data-testid="evolution-tracks-list">
            {visible.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[var(--elly-border)] p-6 text-center text-xs text-[var(--elly-muted)]">
                Nenhuma evolução registrada nesta história ainda.
              </div>
            ) : (
              visible.map((ev) => {
                const aspectLabel = getEvolutionAspectLabel(ev.dimension, ev.aspectLabel);
                const history = getEvolutionHistory(ev);
                const latestStep = history[history.length - 1];
                const isExpanded = Boolean(expandedIds[ev.id]);
                const isCorrecting = correctingId === ev.id;
                const valueTrail = formatEvolutionValueTrail(ev);
                const targetSuffix = ev.targetCharacterName
                  ? ` → ${ev.targetCharacterName}`
                  : '';

                return (
                  <article
                    key={ev.id}
                    data-testid="evolution-track-card"
                    className="rounded-xl border border-[var(--elly-border)] bg-[var(--elly-surface)] p-3.5 space-y-2.5"
                  >
                    {/* Header */}
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-xs font-semibold text-white">
                            {ev.characterName}
                          </span>
                          {ev.targetCharacterName && (
                            <span className="inline-flex items-center gap-1 text-xs font-medium text-purple-200">
                              <ArrowRight className="h-3 w-3 text-purple-400" />
                              <span>{ev.targetCharacterName}</span>
                            </span>
                          )}
                          <span className="rounded bg-purple-950/75 border border-purple-500/35 px-1.5 py-0.5 text-[10px] font-semibold text-purple-200">
                            {aspectLabel}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span
                            className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${
                              ev.status === 'confirmada'
                                ? 'bg-emerald-950/60 border-emerald-500/30 text-emerald-200'
                                : 'bg-sky-950/60 border-sky-500/30 text-sky-200'
                            }`}
                          >
                            {ev.status === 'confirmada' ? 'Confirmada' : 'Inferida'}
                          </span>
                          <span className="rounded bg-[var(--elly-bg)] border border-[var(--elly-border)] px-1.5 py-0.5 text-[10px] text-[var(--elly-muted)]">
                            {history.length === 1 ? '1 etapa' : `${history.length} etapas`}
                          </span>
                          {(ev.inStoryDate || ev.sceneReference) && (
                            <span className="inline-flex items-center gap-1 text-[10px] text-[var(--elly-muted)]">
                              <Clock className="h-2.5 w-2.5" />
                              <span>{[ev.inStoryDate, ev.sceneReference].filter(Boolean).join(' · ')}</span>
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        {onCorrectEvolution && (
                          <button
                            type="button"
                            aria-label={`Corrigir ${aspectLabel} de ${ev.characterName}${targetSuffix}`}
                            onClick={() => (isCorrecting ? closeCorrection() : openCorrection(ev))}
                            className={`h-7 px-2 rounded-lg border text-[11px] font-medium inline-flex items-center gap-1 transition ${
                              isCorrecting
                                ? 'border-amber-400/50 bg-amber-950/50 text-amber-200'
                                : 'border-[var(--elly-border)] text-[var(--elly-muted)] hover:text-white hover:border-purple-400/40'
                            }`}
                          >
                            <Pencil className="h-3 w-3" />
                            <span>Corrigir</span>
                          </button>
                        )}
                        <button
                          type="button"
                          aria-label={`Remover ${aspectLabel} de ${ev.characterName}${targetSuffix}`}
                          onClick={() => void onDeleteEvolution(ev.id)}
                          className="h-7 w-7 rounded-lg flex items-center justify-center text-rose-400 hover:bg-rose-950/40"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Highlighted Current State & Value */}
                    <div className="rounded-lg border border-purple-500/25 bg-[var(--elly-bg)]/85 p-2.5 space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <span className="block text-[10px] uppercase tracking-wider text-purple-300/80 font-semibold">
                            Estado atual
                          </span>
                          <p
                            data-testid="evolution-current-state"
                            className="text-xs font-medium text-white leading-relaxed mt-0.5"
                          >
                            {ev.newState}
                          </p>
                        </div>
                        {typeof ev.trustScore === 'number' && (
                          <span
                            data-testid="evolution-current-value"
                            className="shrink-0 rounded-lg border border-purple-400/40 bg-purple-950/70 px-2 py-1 text-xs font-mono-tabular font-semibold text-purple-100"
                          >
                            {ev.trustScore}/100
                          </span>
                        )}
                      </div>

                      {typeof ev.trustScore === 'number' && (
                        <div className="space-y-1">
                          <div className="h-1.5 w-full rounded-full bg-[#1C162B] overflow-hidden">
                            <div
                              className="h-full bg-gradient-to-r from-rose-500 via-amber-400 to-emerald-400 transition-all duration-300"
                              style={{ width: `${Math.max(0, Math.min(100, ev.trustScore))}%` }}
                            />
                          </div>
                          {history.length >= 2 && (
                            <div className="flex items-center justify-between text-[10px] text-[var(--elly-muted)]">
                              <span>Oscilação</span>
                              <span className="font-mono-tabular text-purple-200/90">
                                {valueTrail}
                              </span>
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Latest Change Reason & Event */}
                    {(ev.triggerReason || ev.triggerEvent) && (
                      <div className="space-y-0.5 text-[11px] text-[var(--elly-muted)]">
                        {ev.triggerReason && (
                          <p>
                            <span className="text-purple-200/90 font-medium">Último motivo:</span>{' '}
                            {ev.triggerReason}
                          </p>
                        )}
                        {ev.triggerEvent && (
                          <p>
                            <span className="text-purple-200/90 font-medium">Acontecimento:</span>{' '}
                            {ev.triggerEvent}
                          </p>
                        )}
                      </div>
                    )}

                    {/* Inline Manual Correction Panel */}
                    {isCorrecting && onCorrectEvolution && (
                      <form
                        onSubmit={(e) => void handleSaveCorrection(ev, e)}
                        className="rounded-lg border border-amber-500/35 bg-amber-950/15 p-2.5 space-y-2"
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-semibold text-amber-200">
                            Correção manual (preserva todo o histórico)
                          </span>
                          <button
                            type="button"
                            onClick={closeCorrection}
                            className="text-[10px] text-[var(--elly-muted)] hover:text-white"
                          >
                            Cancelar
                          </button>
                        </div>
                        <div className="grid grid-cols-3 gap-2">
                          <input
                            type="text"
                            aria-label="Estado atual corrigido"
                            value={corrState}
                            onChange={(e) => setCorrState(e.target.value)}
                            placeholder="Estado corrigido"
                            className="col-span-2 min-h-[34px] rounded-lg border border-[var(--elly-border)] bg-[var(--elly-bg)] px-2.5 text-xs text-[var(--elly-text)]"
                          />
                          <input
                            type="number"
                            aria-label="Valor corrigido 0-100"
                            min={0}
                            max={100}
                            value={corrScore}
                            onChange={(e) => setCorrScore(e.target.value)}
                            placeholder="0-100"
                            className="min-h-[34px] rounded-lg border border-[var(--elly-border)] bg-[var(--elly-bg)] px-2 text-xs text-[var(--elly-text)]"
                          />
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <input
                            type="text"
                            aria-label="Motivo da correção"
                            value={corrReason}
                            onChange={(e) => setCorrReason(e.target.value)}
                            placeholder="Motivo da correção"
                            className="min-h-[34px] rounded-lg border border-[var(--elly-border)] bg-[var(--elly-bg)] px-2.5 text-xs text-[var(--elly-text)]"
                          />
                          <input
                            type="text"
                            aria-label="Acontecimento ou cena da correção"
                            value={corrEvent}
                            onChange={(e) => setCorrEvent(e.target.value)}
                            placeholder="Acontecimento (opcional)"
                            className="min-h-[34px] rounded-lg border border-[var(--elly-border)] bg-[var(--elly-bg)] px-2.5 text-xs text-[var(--elly-text)]"
                          />
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <input
                            type="text"
                            aria-label="Referência da cena corrigida"
                            value={corrScene}
                            onChange={(e) => setCorrScene(e.target.value)}
                            placeholder="Referência da cena (opcional)"
                            className="flex-1 min-h-[32px] rounded-lg border border-[var(--elly-border)] bg-[var(--elly-bg)] px-2.5 text-[11px] text-[var(--elly-text)]"
                          />
                          <button
                            type="submit"
                            disabled={corrSaving || !corrState.trim()}
                            className="rounded-lg bg-amber-500/25 border border-amber-400/45 px-2.5 py-1.5 text-[11px] font-semibold text-amber-100 hover:bg-amber-500/35 inline-flex items-center gap-1 disabled:opacity-50"
                          >
                            <Check className="h-3 w-3" />
                            <span>{corrSaving ? 'Salvando...' : 'Salvar correção'}</span>
                          </button>
                        </div>
                      </form>
                    )}

                    {/* Expand/Collapse Full History Toggle */}
                    <div className="pt-1 border-t border-[var(--elly-border)]/70">
                      <button
                        type="button"
                        aria-expanded={isExpanded}
                        aria-label={`${isExpanded ? 'Ocultar' : 'Ver'} histórico de ${aspectLabel} de ${ev.characterName}${targetSuffix}`}
                        onClick={() => toggleExpanded(ev.id)}
                        className="w-full flex items-center justify-between py-1 text-[11px] font-medium text-purple-200 hover:text-white transition"
                      >
                        <span className="inline-flex items-center gap-1.5">
                          <History className="h-3.5 w-3.5 text-purple-400" />
                          <span>
                            {isExpanded
                              ? 'Ocultar histórico completo'
                              : `Ver histórico completo (${history.length})`}
                          </span>
                        </span>
                        {isExpanded ? (
                          <ChevronUp className="h-3.5 w-3.5 text-purple-300" />
                        ) : (
                          <ChevronDown className="h-3.5 w-3.5 text-purple-300" />
                        )}
                      </button>

                      {isExpanded && (
                        <ol
                          data-testid="evolution-history-list"
                          className="mt-2.5 space-y-2.5 border-l border-purple-500/35 pl-3 ml-1.5"
                        >
                          {history.map((step, index) => {
                            const isLatest = latestStep?.id === step.id;
                            const srcMeta = SOURCE_LABELS[step.source] || SOURCE_LABELS.manual;
                            const hasValTransition =
                              typeof step.previousValue === 'number' &&
                              typeof step.newValue === 'number';
                            const hasOnlyNewVal =
                              step.previousValue === undefined &&
                              typeof step.newValue === 'number';

                            return (
                              <li
                                key={step.id}
                                data-testid="evolution-history-step"
                                className="relative rounded-lg border border-[var(--elly-border)] bg-[var(--elly-bg)]/70 p-2.5 space-y-1"
                              >
                                <span
                                  className={`absolute -left-[17px] top-3 h-2.5 w-2.5 rounded-full border ${
                                    isLatest
                                      ? 'bg-purple-400 border-purple-200'
                                      : 'bg-[#1D162F] border-purple-400/60'
                                  }`}
                                />
                                <div className="flex items-center justify-between gap-2 flex-wrap">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <span className="text-[10px] font-semibold text-purple-300">
                                      Etapa {index + 1}
                                    </span>
                                    {isLatest && (
                                      <span className="rounded bg-emerald-950/70 border border-emerald-500/35 px-1.5 py-0.5 text-[9px] font-semibold uppercase text-emerald-200">
                                        Atual
                                      </span>
                                    )}
                                    <span
                                      className={`rounded border px-1.5 py-0.5 text-[9px] font-medium ${srcMeta.className}`}
                                    >
                                      {srcMeta.label}
                                    </span>
                                  </div>
                                  <span className="text-[10px] text-[var(--elly-muted)]">
                                    {step.inStoryDate || formatStepTimestamp(step.createdAt)}
                                  </span>
                                </div>

                                {(hasValTransition || hasOnlyNewVal) && (
                                  <div className="text-[11px] font-mono-tabular text-purple-100">
                                    {hasValTransition ? (
                                      <>
                                        <span className="text-[var(--elly-muted)]">
                                          {step.previousValue}/100
                                        </span>
                                        <span className="mx-1.5 text-purple-400">→</span>
                                        <span className="font-semibold text-white">
                                          {step.newValue}/100
                                        </span>
                                      </>
                                    ) : (
                                      <span>
                                        Valor inicial:{' '}
                                        <strong className="text-white">{step.newValue}/100</strong>
                                      </span>
                                    )}
                                  </div>
                                )}

                                <p className="text-xs text-[var(--elly-text)] leading-relaxed">
                                  {step.previousState ? (
                                    <>
                                      <span className="text-[var(--elly-muted)]">
                                        {step.previousState}
                                      </span>
                                      <span className="mx-1.5 text-purple-400">→</span>
                                    </>
                                  ) : null}
                                  <span className="font-medium text-purple-100">
                                    {step.newState}
                                  </span>
                                </p>

                                {step.triggerReason && (
                                  <p className="text-[11px] text-[var(--elly-muted)]">
                                    Motivo: {step.triggerReason}
                                  </p>
                                )}
                                {step.triggerEvent && (
                                  <p className="text-[11px] text-[var(--elly-muted)]">
                                    Acontecimento: {step.triggerEvent}
                                  </p>
                                )}
                                {step.sceneReference && (
                                  <p className="text-[10px] text-purple-300/80">
                                    Cena: {step.sceneReference}
                                  </p>
                                )}
                              </li>
                            );
                          })}
                        </ol>
                      )}
                    </div>
                  </article>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
