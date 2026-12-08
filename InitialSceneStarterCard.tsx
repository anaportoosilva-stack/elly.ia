import React, { useEffect, useState } from 'react';
import { Clock, MapPin, Play, Plus, Save, Sparkles, Trash2 } from 'lucide-react';
import { ScenePanelState } from '../types/elly';

interface InitialSceneStarterCardProps {
  scenePanel: ScenePanelState;
  isGenerating?: boolean;
  onSaveScene: (next: ScenePanelState) => Promise<void>;
  onStartFromScene: (next: ScenePanelState) => Promise<void>;
}

export const InitialSceneStarterCard: React.FC<InitialSceneStarterCardProps> = ({
  scenePanel,
  isGenerating = false,
  onSaveScene,
  onStartFromScene,
}) => {
  const [location, setLocation] = useState(scenePanel.location || '');
  const [inStoryDate, setInStoryDate] = useState(scenePanel.inStoryDate || '');
  const [climate, setClimate] = useState(scenePanel.climate || '');
  const [currentSceneSummary, setCurrentSceneSummary] = useState(
    scenePanel.currentSceneSummary || '',
  );
  const [activeRelationships, setActiveRelationships] = useState<string[]>(
    scenePanel.activeRelationships || [],
  );
  const [pendingEvents, setPendingEvents] = useState<string[]>(
    scenePanel.pendingEvents || [],
  );
  const [newRel, setNewRel] = useState('');
  const [newEvent, setNewEvent] = useState('');
  const [busy, setBusy] = useState<'save' | 'start' | null>(null);
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    if (dirty) return;
    setLocation(scenePanel.location || '');
    setInStoryDate(scenePanel.inStoryDate || '');
    setClimate(scenePanel.climate || '');
    setCurrentSceneSummary(scenePanel.currentSceneSummary || '');
    setActiveRelationships(scenePanel.activeRelationships || []);
    setPendingEvents(scenePanel.pendingEvents || []);
  }, [scenePanel, dirty]);

  const buildPayload = (): ScenePanelState => {
    const finalRels = newRel.trim()
      ? [...activeRelationships, newRel.trim()]
      : activeRelationships;
    const finalEvents = newEvent.trim()
      ? [...pendingEvents, newEvent.trim()]
      : pendingEvents;
    return {
      ...scenePanel,
      location: location.trim(),
      inStoryDate: inStoryDate.trim(),
      climate: climate.trim(),
      currentSceneSummary: currentSceneSummary.trim(),
      presentCharacters: [],
      absentCharacters: [],
      activeRelationships: finalRels,
      pendingEvents: finalEvents,
      confirmedFields: {},
      sceneMode: 'starting_point',
      appliedAtMessageCount: 0,
      isPinned: false,
      updatedAt: Date.now(),
    };
  };

  const handleSave = async () => {
    setBusy('save');
    try {
      const payload = buildPayload();
      await onSaveScene(payload);
      setActiveRelationships(payload.activeRelationships);
      setPendingEvents(payload.pendingEvents);
      setNewRel('');
      setNewEvent('');
      setDirty(false);
    } finally {
      setBusy(null);
    }
  };

  const handleStart = async () => {
    setBusy('start');
    try {
      const payload = buildPayload();
      await onStartFromScene(payload);
      setNewRel('');
      setNewEvent('');
      setDirty(false);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div
      data-testid="initial-scene-starter"
      className="elly-card rounded-2xl border border-purple-500/35 p-5 sm:p-6 space-y-4 text-left"
    >
      <div className="flex items-start gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-purple-600/20 text-purple-500 shrink-0">
          <Sparkles className="h-5 w-5" />
        </div>
        <div className="min-w-0">
          <h2 className="font-editorial text-xl sm:text-2xl font-semibold text-[var(--elly-text)]">
            Iniciar história a partir daqui
          </h2>
          <p className="mt-0.5 text-xs text-[var(--elly-muted)]">
            Preencha o cenário, o que está acontecendo agora e os acontecimentos iniciais (opcional). Este bloco serve apenas para dar partida e não fica fixado depois que a história começa.
          </p>
        </div>
      </div>

      <div className="space-y-3">
        <div>
          <label
            htmlFor="starter-scene-location"
            className="block text-xs font-medium text-[var(--elly-muted)] mb-1 flex items-center gap-1"
          >
            <MapPin className="h-3 w-3 text-purple-400" />
            <span>Local da cena</span>
          </label>
          <input
            id="starter-scene-location"
            type="text"
            value={location}
            onChange={(e) => {
              setDirty(true);
              setLocation(e.target.value);
            }}
            placeholder="Ex: Cobertura em Seul, auditório do hotel, sala de estar..."
            className="w-full min-h-[42px] rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] px-3 text-sm text-[var(--elly-text)] focus:border-purple-500 focus:outline-none"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label
              htmlFor="starter-scene-date"
              className="block text-xs font-medium text-[var(--elly-muted)] mb-1 flex items-center gap-1"
            >
              <Clock className="h-3 w-3 text-purple-400" />
              <span>Data / Época na história</span>
            </label>
            <input
              id="starter-scene-date"
              type="text"
              value={inStoryDate}
              onChange={(e) => {
                setDirty(true);
                setInStoryDate(e.target.value);
              }}
              placeholder="Ex: Dia 1 · Outono"
              className="w-full min-h-[40px] rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] px-3 text-sm text-[var(--elly-text)] focus:border-purple-500 focus:outline-none"
            />
          </div>
          <div>
            <label
              htmlFor="starter-scene-climate"
              className="block text-xs font-medium text-[var(--elly-muted)] mb-1"
            >
              Horário / Clima
            </label>
            <input
              id="starter-scene-climate"
              type="text"
              value={climate}
              onChange={(e) => {
                setDirty(true);
                setClimate(e.target.value);
              }}
              placeholder="Ex: Noite · Chuva fina · Clima tenso"
              className="w-full min-h-[40px] rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] px-3 text-sm text-[var(--elly-text)] focus:border-purple-500 focus:outline-none"
            />
          </div>
        </div>

        <div>
          <label
            htmlFor="starter-scene-summary"
            className="block text-xs font-medium text-[var(--elly-muted)] mb-1"
          >
            O que está acontecendo agora
          </label>
          <textarea
            id="starter-scene-summary"
            rows={3}
            value={currentSceneSummary}
            onChange={(e) => {
              setDirty(true);
              setCurrentSceneSummary(e.target.value);
            }}
            placeholder="Descreva a situação exata para a história começar a partir deste momento..."
            className="w-full rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] p-3 text-sm text-[var(--elly-text)] focus:border-purple-500 focus:outline-none"
          />
        </div>

        {/* Relações ativas neste momento */}
        <div className="space-y-2 rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)]/60 p-3">
          <span className="block text-xs font-semibold text-[var(--elly-text)]">
            Relações ativas neste momento
          </span>
          {activeRelationships.map((rel, i) => (
            <div
              key={`${rel}-${i}`}
              className="flex items-start justify-between gap-2 rounded-lg bg-[var(--elly-surface)] px-3 py-2 text-xs text-[var(--elly-text)]"
            >
              <span className="flex-1">{rel}</span>
              <button
                type="button"
                aria-label={`Remover relação ${rel}`}
                onClick={() => {
                  setDirty(true);
                  setActiveRelationships((prev) => prev.filter((_, idx) => idx !== i));
                }}
                className="text-rose-400 hover:text-rose-300"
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
                setDirty(true);
                setNewRel(e.target.value);
              }}
              placeholder="Ex: Eles acabaram de discutir e o clima está tenso"
              className="flex-1 min-h-[38px] rounded-xl border border-[var(--elly-border)] bg-[var(--elly-surface)] px-3 text-xs text-[var(--elly-text)] focus:border-purple-500 focus:outline-none"
            />
            <button
              type="button"
              onClick={() => {
                if (!newRel.trim()) return;
                setDirty(true);
                setActiveRelationships((prev) => [...prev, newRel.trim()]);
                setNewRel('');
              }}
              className="inline-flex items-center gap-1 rounded-xl border border-purple-500/50 bg-purple-600 px-3 text-xs font-semibold text-white hover:bg-purple-500 shrink-0"
            >
              <Plus className="h-3.5 w-3.5" />
              Adicionar
            </button>
          </div>
        </div>

        {/* Acontecimentos / Ganchos iniciais */}
        <div className="space-y-2 rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)]/60 p-3">
          <span className="block text-xs font-semibold text-[var(--elly-text)]">
            Acontecimentos / Ganchos iniciais
          </span>
          {pendingEvents.map((ev, i) => (
            <div
              key={`${ev}-${i}`}
              className="flex items-start justify-between gap-2 rounded-lg bg-[var(--elly-surface)] px-3 py-2 text-xs text-[var(--elly-text)]"
            >
              <span className="flex-1">{ev}</span>
              <button
                type="button"
                aria-label={`Remover acontecimento ${ev}`}
                onClick={() => {
                  setDirty(true);
                  setPendingEvents((prev) => prev.filter((_, idx) => idx !== i));
                }}
                className="text-rose-400 hover:text-rose-300"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
          <div className="flex gap-2">
            <input
              type="text"
              value={newEvent}
              onChange={(e) => {
                setDirty(true);
                setNewEvent(e.target.value);
              }}
              placeholder="Ex: Uma mensagem inesperada chega no celular"
              className="flex-1 min-h-[38px] rounded-xl border border-[var(--elly-border)] bg-[var(--elly-surface)] px-3 text-xs text-[var(--elly-text)] focus:border-purple-500 focus:outline-none"
            />
            <button
              type="button"
              onClick={() => {
                if (!newEvent.trim()) return;
                setDirty(true);
                setPendingEvents((prev) => [...prev, newEvent.trim()]);
                setNewEvent('');
              }}
              className="inline-flex items-center gap-1 rounded-xl border border-purple-500/50 bg-purple-600 px-3 text-xs font-semibold text-white hover:bg-purple-500 shrink-0"
            >
              <Plus className="h-3.5 w-3.5" />
              Adicionar
            </button>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-[var(--elly-border)]">
        <button
          type="button"
          disabled={busy !== null || isGenerating}
          onClick={handleSave}
          className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] px-4 text-xs font-medium text-[var(--elly-text)] hover:border-purple-500/50 disabled:opacity-50"
        >
          <Save className="h-3.5 w-3.5 text-purple-500" />
          {busy === 'save' ? 'Salvando...' : 'Salvar ponto de partida'}
        </button>
        <button
          type="button"
          disabled={busy !== null || isGenerating}
          onClick={handleStart}
          className="elly-btn-primary inline-flex min-h-[42px] items-center gap-1.5 rounded-xl px-5 text-xs font-semibold disabled:opacity-50"
        >
          <Play className="h-3.5 w-3.5" />
          {busy === 'start' ? 'Iniciando...' : 'Começar história a partir daqui'}
        </button>
      </div>
    </div>
  );
};
