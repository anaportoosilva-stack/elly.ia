import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Clock,
  Lock,
  MapPin,
  Mic2,
  RotateCcw,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { ScenePanelState, Story } from '../types/elly';
import {
  formatPriorityNumber,
  getCharacterNarrativeRole,
  isUserControlledCharacter,
  normalizeMainNarratorPriorities,
  resolveSceneNarrator,
} from '../utils/narratorEngine';
import { normalizeLocations } from '../utils/locationContext';

interface ScenePanelDrawerProps {
  story: Story;
  scenePanel: ScenePanelState;
  onSaveScene: (next: ScenePanelState) => Promise<void>;
  onExtractWithAi: () => Promise<void>;
  extracting?: boolean;
  onClose: () => void;
}

export const ScenePanelDrawer: React.FC<ScenePanelDrawerProps> = ({
  story,
  scenePanel,
  onSaveScene,
  onExtractWithAi,
  extracting = false,
  onClose,
}) => {
  const [draft, setDraft] = useState<ScenePanelState>(scenePanel);
  const [newRel, setNewRel] = useState('');
  const [newPending, setNewPending] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const isDirtyRef = useRef(false);

  // Only sync incoming scenePanel updates when the user is NOT actively editing unsaved fields
  useEffect(() => {
    if (!isDirtyRef.current) {
      setDraft(scenePanel);
    }
  }, [scenePanel]);

  const updateDraft = (updater: (prev: ScenePanelState) => ScenePanelState) => {
    isDirtyRef.current = true;
    setSaveError('');
    setDraft(updater);
  };

  const normalizedChars = useMemo(
    () => normalizeMainNarratorPriorities(story.characters || [], story.userCharacter),
    [story.characters, story.userCharacter],
  );
  const registeredLocations = useMemo(
    () => normalizeLocations(story.locations).filter((location) => !location.archived),
    [story.locations],
  );
  const registeredEnvironments = useMemo(
    () => registeredLocations.filter((location) => location.parentLocationId === draft.locationId),
    [registeredLocations, draft.locationId],
  );

  const allKnownCharacters = useMemo(
    () =>
      Array.from(
        new Set(normalizedChars.filter((c) => !c.archived).map((c) => c.name)),
      ).filter(Boolean),
    [normalizedChars],
  );

  const eligibleNarratorNames = useMemo(
    () =>
      allKnownCharacters.filter(
        (name) => !isUserControlledCharacter(name, { ...story, characters: normalizedChars }),
      ),
    [allKnownCharacters, story, normalizedChars],
  );

  const liveNarratorDecision = useMemo(
    () =>
      resolveSceneNarrator({
        story: { ...story, characters: normalizedChars },
        scenePanel: {
          ...draft,
          presentCharacters: [],
          absentCharacters: [],
        },
        previousNarratorName: draft.activeNarratorName,
      }),
    [story, normalizedChars, draft],
  );

  const getCharBadge = (name: string): string | null => {
    const found = normalizedChars.find(
      (c) => !c.archived && c.name.toLowerCase() === name.toLowerCase(),
    );
    if (!found) return null;
    const role = getCharacterNarrativeRole(found, story.userCharacter);
    if (role === 'user') return 'Minha personagem';
    if (role === 'main') return `Principal ${formatPriorityNumber(found.narratorPriority || 1)}`;
    return 'Secundário';
  };

  const handleSave = async () => {
    setSaving(true);
    setSaveError('');
    try {
      // Automatically include any typed-but-not-yet-clicked inputs so nothing is silently lost
      const pendingRel = newRel.trim();
      const pendingEv = newPending.trim();

      const finalRels = pendingRel
        ? [...draft.activeRelationships, pendingRel]
        : draft.activeRelationships;
      const finalPending = pendingEv ? [...draft.pendingEvents, pendingEv] : draft.pendingEvents;

      const resolvedBeforeSave = resolveSceneNarrator({
        story: { ...story, characters: normalizedChars },
        scenePanel: {
          ...draft,
          presentCharacters: [],
          absentCharacters: [],
        },
        previousNarratorName: draft.activeNarratorName,
      });

      const payload: ScenePanelState = {
        ...draft,
        presentCharacters: [],
        absentCharacters: [],
        activeRelationships: finalRels,
        pendingEvents: finalPending,
        activeNarratorName: resolvedBeforeSave.narratorName || draft.activeNarratorName,
        confirmedFields: {},
        sceneMode: 'starting_point',
        appliedAtMessageCount: story.messages?.length || 0,
        isPinned: false,
        updatedAt: Date.now(),
      };

      await onSaveScene(payload);
      isDirtyRef.current = false;
      setNewRel('');
      setNewPending('');
      setDraft(payload);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Falha ao salvar o Painel de Cena.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-x-0 top-[var(--elly-vv-top,0px)] h-[var(--elly-dvh,100dvh)] z-50 flex justify-end bg-black/70 backdrop-blur-sm">
      <div className="w-full max-w-lg h-full bg-[#120E1D] border-l border-purple-500/30 flex flex-col pt-safe pb-safe">
        <div className="flex items-start justify-between gap-3 px-4 py-3.5 border-b border-purple-500/20">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-white flex items-center gap-2">
              <MapPin className="h-4 w-4 text-purple-400 shrink-0" />
              <span>Painel de Cena</span>
            </h2>
            <p className="mt-0.5 text-xs text-purple-200/70">
              Defina o ponto de partida da cena, acontecimentos e quem conduz a narração em 1ª pessoa — sem ficar fixado.
            </p>
          </div>
          <button
            type="button"
            aria-label="Fechar Painel de Cena"
            onClick={onClose}
            className="h-9 w-9 shrink-0 rounded-xl border border-purple-500/30 bg-[#1B142B] flex items-center justify-center text-purple-200 hover:text-white hover:border-purple-400/50"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
          {saveError && (
            <div className="rounded-xl border border-rose-500/45 bg-rose-950/40 px-3 py-2.5 text-xs text-rose-200">
              {saveError}
            </div>
          )}

          {/* NARRADOR DINÂMICO EM 1ª PESSOA (ETAPA 0.3) */}
          <div className="space-y-3 rounded-xl border border-purple-500/35 bg-purple-950/25 p-3.5">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-xs font-semibold text-white flex items-center gap-1.5">
                  <Mic2 className="h-3.5 w-3.5 text-purple-300" />
                  <span>Narrador da Cena (1ª Pessoa Dinâmica)</span>
                </h3>
                <p className="text-[11px] text-purple-200/80 mt-0.5">
                  {liveNarratorDecision.narratorName ? (
                    <>
                      Narrador ativo:{' '}
                      <strong className="text-white">{liveNarratorDecision.narratorName}</strong>
                      {liveNarratorDecision.narratorPriority !== null
                        ? ` · Principal ${formatPriorityNumber(liveNarratorDecision.narratorPriority)}`
                        : liveNarratorDecision.reason === 'manual_override'
                          ? ' · Escolha manual'
                          : ' · Interlocutor da cena'}
                    </>
                  ) : (
                    'Nenhum personagem elegível configurado na história.'
                  )}
                </p>
              </div>
              {draft.narratorMode === 'manual' && (
                <button
                  type="button"
                  onClick={() =>
                    updateDraft((prev) => ({
                      ...prev,
                      narratorMode: 'auto',
                      manualNarratorName: undefined,
                    }))
                  }
                  className="inline-flex items-center gap-1 rounded-lg border border-purple-400/45 bg-purple-600/25 px-2.5 py-1 text-[11px] font-medium text-purple-100 hover:bg-purple-600/40 shrink-0"
                >
                  <RotateCcw className="h-3 w-3" />
                  Voltar ao automático
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() =>
                  updateDraft((prev) => ({
                    ...prev,
                    narratorMode: 'auto',
                    manualNarratorName: undefined,
                  }))
                }
                className={`min-h-[38px] rounded-xl border px-3 text-xs font-medium transition-colors ${
                  draft.narratorMode !== 'manual'
                    ? 'border-purple-400 bg-purple-600/35 text-white'
                    : 'border-purple-500/25 bg-[#0D0916] text-purple-200/80 hover:text-white'
                }`}
              >
                Narrador Automático
              </button>
              <button
                type="button"
                onClick={() =>
                  updateDraft((prev) => ({
                    ...prev,
                    narratorMode: 'manual',
                    manualNarratorName:
                      prev.manualNarratorName ||
                      liveNarratorDecision.narratorName ||
                      eligibleNarratorNames[0] ||
                      '',
                  }))
                }
                className={`min-h-[38px] rounded-xl border px-3 text-xs font-medium transition-colors ${
                  draft.narratorMode === 'manual'
                    ? 'border-purple-400 bg-purple-600/35 text-white'
                    : 'border-purple-500/25 bg-[#0D0916] text-purple-200/80 hover:text-white'
                }`}
              >
                Escolher Manualmente
              </button>
            </div>

            {draft.narratorMode === 'manual' && (
              <div className="space-y-1.5">
                <label className="block text-[11px] font-medium text-purple-200">
                  Quem narra em 1ª pessoa agora (manual):
                </label>
                <select
                  aria-label="Narrador manual da cena"
                  value={draft.manualNarratorName || ''}
                  onChange={(e) =>
                    updateDraft((prev) => ({
                      ...prev,
                      narratorMode: 'manual',
                      manualNarratorName: e.target.value,
                    }))
                  }
                  className="w-full min-h-[40px] rounded-xl border border-purple-500/35 bg-[#0D0916] px-3 text-xs text-white focus:border-purple-400 focus:outline-none"
                >
                  <option value="">Selecione um personagem...</option>
                  {eligibleNarratorNames.map((name) => {
                    const badge = getCharBadge(name);
                    return (
                      <option key={name} value={name}>
                        {name}
                        {badge ? ` (${badge})` : ''}
                      </option>
                    );
                  })}
                </select>
              </div>
            )}

            <label className="flex items-center gap-2 text-xs text-purple-100 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={Boolean(draft.lockNarratorForScene)}
                onChange={(e) =>
                  updateDraft((prev) => ({
                    ...prev,
                    lockNarratorForScene: e.target.checked,
                    activeNarratorName: liveNarratorDecision.narratorName || prev.activeNarratorName,
                  }))
                }
                className="h-4 w-4 rounded border-purple-500/50 accent-purple-500"
              />
              <Lock className="h-3.5 w-3.5 text-purple-300" />
              <span>Fixar este narrador durante toda a cena atual</span>
            </label>

            {draft.narratorMode !== 'manual' && eligibleNarratorNames.length > 0 && (
              <div className="space-y-1">
                <label className="block text-[11px] text-purple-200/75">
                  Interlocutor direto (opcional):
                </label>
                <select
                  aria-label="Interlocutor direto da cena"
                  value={draft.activeInterlocutorName || ''}
                  onChange={(e) =>
                    updateDraft((prev) => ({
                      ...prev,
                      activeInterlocutorName: e.target.value || undefined,
                    }))
                  }
                  className="w-full min-h-[38px] rounded-xl border border-purple-500/30 bg-[#0D0916] px-3 text-xs text-white focus:border-purple-400 focus:outline-none"
                >
                  <option value="">Detectar automaticamente pelas mensagens</option>
                  {eligibleNarratorNames.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <div className="flex items-center justify-between gap-2 rounded-xl border border-purple-500/25 bg-purple-950/25 p-3">
            <div className="text-xs text-purple-200">
              <span className="font-semibold">Modo da cena:</span>{' '}
              <span className="inline-block rounded px-1.5 py-0.5 text-[10px] font-semibold bg-emerald-950/60 border border-emerald-500/30 text-emerald-200">
                Ponto de partida (não fixo)
              </span>
              <p className="mt-1 text-[11px] text-purple-200/70">
                Serve para iniciar ou direcionar a história a partir daqui e evolui livremente nos turnos seguintes.
              </p>
            </div>
            <button
              type="button"
              disabled={extracting}
              onClick={async () => {
                isDirtyRef.current = false;
                await onExtractWithAi();
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-purple-500/40 bg-purple-600/20 px-2.5 py-1.5 text-xs font-medium text-purple-100 hover:bg-purple-600/35 disabled:opacity-50 shrink-0"
            >
              <Sparkles className="h-3.5 w-3.5 text-purple-300" />
              <span>{extracting ? 'Extraindo...' : 'Extrair da cena'}</span>
            </button>
          </div>

          <div className="space-y-3">
            <div>
              <label className="block text-xs font-medium text-purple-200/80 mb-1">
                Local atual da cena
              </label>
              <input
                type="text"
                value={draft.location}
                onChange={(e) =>
                  updateDraft((prev) => ({
                    ...prev,
                    location: e.target.value,
                    confirmedFields: { ...prev.confirmedFields, location: 'confirmada' },
                  }))
                }
                placeholder="Ex: Auditório do hotel em Seul"
                className="w-full min-h-[42px] rounded-xl border border-purple-500/25 bg-[#1B142B] px-3 text-sm text-white placeholder:text-purple-300/45 focus:border-purple-400 focus:outline-none"
              />
              {registeredLocations.length > 0 && (
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <select
                    value={draft.locationId || ''}
                    onChange={(e) => {
                      const locationId = e.target.value || undefined;
                      const location = registeredLocations.find((item) => item.id === locationId);
                      updateDraft((prev) => ({
                        ...prev,
                        locationId,
                        environmentId: undefined,
                        location: location?.name || prev.location,
                        confirmedFields: { ...prev.confirmedFields, location: 'confirmada' },
                      }));
                    }}
                    className="w-full min-h-[38px] rounded-xl border border-purple-500/25 bg-[#1B142B] px-2 text-xs text-white"
                  >
                    <option value="">Selecionar local cadastrado</option>
                    {registeredLocations.filter((location) => !location.parentLocationId).map((location) => (
                      <option key={location.id} value={location.id}>{location.name}</option>
                    ))}
                  </select>
                  <select
                    value={draft.environmentId || ''}
                    onChange={(e) => {
                      const environmentId = e.target.value || undefined;
                      const environment = registeredLocations.find((item) => item.id === environmentId);
                      updateDraft((prev) => ({
                        ...prev,
                        environmentId,
                        location: environment?.name || prev.location,
                        confirmedFields: { ...prev.confirmedFields, location: 'confirmada' },
                      }));
                    }}
                    className="w-full min-h-[38px] rounded-xl border border-purple-500/25 bg-[#1B142B] px-2 text-xs text-white"
                  >
                    <option value="">Selecionar ambiente (opcional)</option>
                    {registeredEnvironments.map((environment) => (
                      <option key={environment.id} value={environment.id}>{environment.name}</option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-medium text-purple-200/80 mb-1 flex items-center gap-1">
                  <Clock className="h-3 w-3" />
                  <span>Data / Época na história</span>
                </label>
                <input
                  type="text"
                  value={draft.inStoryDate || ''}
                  onChange={(e) =>
                    updateDraft((prev) => ({
                      ...prev,
                      inStoryDate: e.target.value,
                      confirmedFields: { ...prev.confirmedFields, inStoryDate: 'confirmada' },
                    }))
                  }
                  placeholder="Ex: Dia 3 · Outono"
                  className="w-full min-h-[40px] rounded-xl border border-purple-500/25 bg-[#1B142B] px-3 text-sm text-white placeholder:text-purple-300/45 focus:border-purple-400 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-purple-200/80 mb-1">
                  Horário / Clima
                </label>
                <input
                  type="text"
                  value={draft.climate || ''}
                  onChange={(e) =>
                    updateDraft((prev) => ({
                      ...prev,
                      climate: e.target.value,
                      confirmedFields: { ...prev.confirmedFields, climate: 'confirmada' },
                    }))
                  }
                  placeholder="Ex: Noite · Tenso"
                  className="w-full min-h-[40px] rounded-xl border border-purple-500/25 bg-[#1B142B] px-3 text-sm text-white placeholder:text-purple-300/45 focus:border-purple-400 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-purple-200/80 mb-1">
                O que está acontecendo agora
              </label>
              <textarea
                rows={3}
                value={draft.currentSceneSummary}
                onChange={(e) =>
                  updateDraft((prev) => ({
                    ...prev,
                    currentSceneSummary: e.target.value,
                  }))
                }
                placeholder="Descreva o momento para começar ou continuar a história a partir daqui (não fica fixado)."
                className="w-full rounded-xl border border-purple-500/25 bg-[#1B142B] p-3 text-sm text-white placeholder:text-purple-300/45 focus:border-purple-400 focus:outline-none"
              />
            </div>
          </div>

          <div className="space-y-2 rounded-xl border border-purple-500/25 bg-[#1B142B]/80 p-3.5">
            <span className="block text-xs font-semibold text-white">
              Relações ativas neste momento
            </span>
            {draft.activeRelationships.map((rel, i) => (
              <div
                key={`${rel}-${i}`}
                className="flex items-start justify-between gap-2 rounded-lg bg-[#0E0A17] border border-purple-500/20 px-3 py-2 text-xs text-purple-50"
              >
                <span className="flex-1">{rel}</span>
                <button
                  type="button"
                  aria-label="Remover relação ativa"
                  onClick={() =>
                    updateDraft((prev) => ({
                      ...prev,
                      activeRelationships: prev.activeRelationships.filter((_, idx) => idx !== i),
                    }))
                  }
                  className="text-rose-400 hover:text-rose-300 shrink-0"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
            <div className="flex gap-2">
              <input
                type="text"
                value={newRel}
                onChange={(e) => {
                  isDirtyRef.current = true;
                  setNewRel(e.target.value);
                }}
                placeholder="Ex: Rafael observa a conversa em silêncio"
                className="flex-1 min-h-[38px] rounded-xl border border-purple-500/25 bg-[#0E0A17] px-3 text-xs text-white placeholder:text-purple-300/45 focus:border-purple-400 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => {
                  if (!newRel.trim()) return;
                  updateDraft((prev) => ({
                    ...prev,
                    activeRelationships: [...prev.activeRelationships, newRel.trim()],
                  }));
                  setNewRel('');
                }}
                className="rounded-xl border border-purple-400/40 bg-purple-600/35 px-3 text-xs font-semibold text-white hover:bg-purple-600/55 shrink-0"
              >
                Adicionar
              </button>
            </div>
          </div>

          <div className="space-y-2 rounded-xl border border-purple-500/25 bg-[#1B142B]/80 p-3.5">
            <span className="block text-xs font-semibold text-white">
              Acontecimentos pendentes / Ganchos ativos
            </span>
            {draft.pendingEvents.map((ev, i) => (
              <div
                key={`${ev}-${i}`}
                className="flex items-start justify-between gap-2 rounded-lg bg-[#0E0A17] border border-purple-500/20 px-3 py-2 text-xs text-purple-50"
              >
                <span className="flex-1">{ev}</span>
                <button
                  type="button"
                  aria-label="Remover acontecimento pendente"
                  onClick={() =>
                    updateDraft((prev) => ({
                      ...prev,
                      pendingEvents: prev.pendingEvents.filter((_, idx) => idx !== i),
                    }))
                  }
                  className="text-rose-400 hover:text-rose-300 shrink-0"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
            <div className="flex gap-2">
              <input
                type="text"
                value={newPending}
                onChange={(e) => {
                  isDirtyRef.current = true;
                  setNewPending(e.target.value);
                }}
                placeholder="Ex: Chegada da nova intérprete amanhã no hotel"
                className="flex-1 min-h-[38px] rounded-xl border border-purple-500/25 bg-[#0E0A17] px-3 text-xs text-white placeholder:text-purple-300/45 focus:border-purple-400 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => {
                  if (!newPending.trim()) return;
                  updateDraft((prev) => ({
                    ...prev,
                    pendingEvents: [...prev.pendingEvents, newPending.trim()],
                  }));
                  setNewPending('');
                }}
                className="rounded-xl border border-purple-400/40 bg-purple-600/35 px-3 text-xs font-semibold text-white hover:bg-purple-600/55 shrink-0"
              >
                Adicionar
              </button>
            </div>
          </div>
        </div>

        <div className="border-t border-purple-500/20 p-4 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[42px] rounded-xl border border-purple-500/30 bg-[#1B142B] px-4 text-xs font-medium text-purple-200 hover:text-white"
          >
            Fechar
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={handleSave}
            className="elly-btn-primary min-h-[42px] rounded-xl px-5 text-xs font-semibold disabled:opacity-50"
          >
            {saving ? 'Salvando...' : 'Salvar Painel de Cena'}
          </button>
        </div>
      </div>
    </div>
  );
};
