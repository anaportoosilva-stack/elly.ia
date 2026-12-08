import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Brain,
  History,
  Pin,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { api } from '../services/api';
import {
  NarrativeFactStatus,
  NarrativeMemoryDimension,
  NarrativeMemoryImportance,
  NarrativeMemoryItem,
  NarrativeMemoryVersion,
  Story,
} from '../types/elly';

interface NarrativeMemoryDrawerProps {
  story: Story;
  memories: NarrativeMemoryItem[];
  onSaveMemory: (
    mem: Partial<NarrativeMemoryItem> & { content: string },
  ) => Promise<void>;
  onDeleteMemory: (id: string) => Promise<void>;
  onRestoreVersion: (memoryId: string, versionId: string) => Promise<void>;
  onExtractWithAi: () => Promise<void>;
  extracting?: boolean;
  headerExtra?: React.ReactNode;
  onClose: () => void;
}

const DIMENSION_TABS: Array<{ id: 'all' | NarrativeMemoryDimension; label: string }> = [
  { id: 'all', label: 'Todas' },
  { id: 'geral', label: 'Geral' },
  { id: 'personagem', label: 'Personagens' },
  { id: 'conhecimento', label: 'Quem Sabe o Quê' },
  { id: 'emocional', label: 'Emocional' },
];

export const NarrativeMemoryDrawer: React.FC<NarrativeMemoryDrawerProps> = ({
  story,
  memories,
  onSaveMemory,
  onDeleteMemory,
  onRestoreVersion,
  onExtractWithAi,
  extracting = false,
  headerExtra,
  onClose,
}) => {
  const [activeDim, setActiveDim] = useState<'all' | NarrativeMemoryDimension>('all');
  const [search, setSearch] = useState('');
  const [dimension, setDimension] = useState<NarrativeMemoryDimension>('geral');
  const [characterName, setCharacterName] = useState('');
  const [characterIds, setCharacterIds] = useState<string[]>([]);
  const [targetCharacterName, setTargetCharacterName] = useState('');
  const [importance, setImportance] = useState<NarrativeMemoryImportance>('media');
  const [status, setStatus] = useState<NarrativeFactStatus>('confirmada');
  const [inStoryDate, setInStoryDate] = useState('');
  const [content, setContent] = useState('');
  const [saving, setSaving] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingContent, setEditingContent] = useState('');
  const [versionsForId, setVersionsForId] = useState<string | null>(null);
  const [versionsList, setVersionsList] = useState<NarrativeMemoryVersion[]>([]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return memories.filter((m) => {
      if (activeDim !== 'all' && m.dimension !== activeDim) return false;
      if (!q) return true;
      return (
        m.content.toLowerCase().includes(q) ||
        (m.characterName || '').toLowerCase().includes(q) ||
        (m.targetCharacterName || '').toLowerCase().includes(q)
      );
    });
  }, [activeDim, memories, search]);

  const contradictionsCount = useMemo(
    () => memories.filter((m) => (m.contradictions?.length || 0) > 0).length,
    [memories],
  );

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!content.trim()) return;
    setSaving(true);
    try {
      await onSaveMemory({
        dimension,
        characterName: characterName.trim() || undefined,
        characterIds,
        characterId: characterIds[0],
        targetCharacterName: targetCharacterName.trim() || undefined,
        importance,
        status,
        inStoryDate: inStoryDate.trim() || undefined,
        content: content.trim(),
      });
      setContent('');
      setTargetCharacterName('');
      setCharacterIds([]);
      setInStoryDate('');
    } finally {
      setSaving(false);
    }
  };

  const toggleVersions = async (memoryId: string) => {
    if (versionsForId === memoryId) {
      setVersionsForId(null);
      return;
    }
    const res = await api.getMemoryVersions(story.id, memoryId);
    setVersionsList(res.versions);
    setVersionsForId(memoryId);
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/70 backdrop-blur-sm">
      <div className="w-full max-w-xl h-full bg-[#120E1D] border-l border-purple-500/30 flex flex-col pt-safe pb-safe">
        <div className="flex items-center justify-between gap-2 px-4 py-3.5 border-b border-[var(--elly-border)]">
          <div>
            <h2 className="text-base font-semibold text-white flex items-center gap-2">
              <Brain className="h-4 w-4 text-purple-400" />
              <span>Memória 4D & Barreira de Conhecimento</span>
            </h2>
            <p className="text-xs text-[var(--elly-muted)]">
              Separa fatos gerais, personagens, assimetria de informação e vínculos emocionais.
            </p>
          </div>
          <button
            type="button"
            aria-label="Fechar Memória 4D"
            onClick={onClose}
            className="h-9 w-9 rounded-xl border border-[var(--elly-border)] flex items-center justify-center text-[var(--elly-muted)] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
          {headerExtra}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1.5">
              {DIMENSION_TABS.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveDim(tab.id)}
                  className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors ${
                    activeDim === tab.id
                      ? 'bg-purple-600 text-white'
                      : 'bg-[var(--elly-surface)] text-[var(--elly-muted)] hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              disabled={extracting}
              onClick={onExtractWithAi}
              className="inline-flex items-center gap-1.5 rounded-lg border border-purple-500/40 bg-purple-600/20 px-2.5 py-1.5 text-xs font-medium text-purple-100 hover:bg-purple-600/35 disabled:opacity-50"
            >
              <Sparkles className="h-3.5 w-3.5 text-purple-300" />
              <span>{extracting ? 'Extraindo...' : 'Extrair da cena'}</span>
            </button>
          </div>

          {contradictionsCount > 0 && (
            <div className="flex items-start gap-2 rounded-xl border border-amber-500/40 bg-amber-950/35 px-3 py-2.5 text-xs text-amber-100">
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400 mt-0.5" />
              <span>
                {contradictionsCount} memória(s) com possível contradição detectada para revisão manual.
              </span>
            </div>
          )}

          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--elly-muted)]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filtrar memórias por fato ou personagem..."
              className="w-full min-h-[38px] rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] pl-9 pr-3 text-xs text-[var(--elly-text)] focus:border-purple-500 focus:outline-none"
            />
          </div>

          <form
            onSubmit={handleCreate}
            className="rounded-xl border border-[var(--elly-border)] bg-[var(--elly-surface)] p-3 space-y-2.5"
          >
            <span className="block text-xs font-semibold text-white">
              Registrar nova memória 4D
            </span>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <select
                value={dimension}
                onChange={(e) => setDimension(e.target.value as NarrativeMemoryDimension)}
                className="min-h-[36px] rounded-lg border border-[var(--elly-border)] bg-[var(--elly-bg)] px-2 text-xs text-[var(--elly-text)]"
              >
                <option value="geral">Geral</option>
                <option value="personagem">Personagem</option>
                <option value="conhecimento">Quem sabe o quê</option>
                <option value="emocional">Emocional</option>
              </select>
              <select
                value={importance}
                onChange={(e) => setImportance(e.target.value as NarrativeMemoryImportance)}
                className="min-h-[36px] rounded-lg border border-[var(--elly-border)] bg-[var(--elly-bg)] px-2 text-xs text-[var(--elly-text)]"
              >
                <option value="critica">Crítica</option>
                <option value="alta">Alta</option>
                <option value="media">Média</option>
                <option value="baixa">Baixa</option>
              </select>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as NarrativeFactStatus)}
                className="min-h-[36px] rounded-lg border border-[var(--elly-border)] bg-[var(--elly-bg)] px-2 text-xs text-[var(--elly-text)]"
              >
                <option value="confirmada">Confirmada</option>
                <option value="inferida">Inferida</option>
              </select>
              <input
                type="text"
                value={inStoryDate}
                onChange={(e) => setInStoryDate(e.target.value)}
                placeholder="Quando (opcional)"
                className="min-h-[36px] rounded-lg border border-[var(--elly-border)] bg-[var(--elly-bg)] px-2.5 text-xs text-[var(--elly-text)]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <select
                multiple
                value={characterIds}
                onChange={(e) => {
                  const ids = Array.from(e.target.selectedOptions, (option) => option.value);
                  setCharacterIds(ids);
                  setCharacterName(ids.map((id) => story.characters.find((c) => c.id === id)?.name).filter(Boolean).join(', '));
                }}
                className="min-h-[72px] rounded-lg border border-[var(--elly-border)] bg-[var(--elly-bg)] px-2.5 py-1 text-xs text-[var(--elly-text)]"
                aria-label="Personagens que possuem esta memória"
              >
                {(story.characters || []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
              {dimension === 'conhecimento' || dimension === 'emocional' ? (
                <input
                  type="text"
                  list="elly-story-chars"
                  value={targetCharacterName}
                  onChange={(e) => setTargetCharacterName(e.target.value)}
                  placeholder="Sobre quem (opcional)"
                  className="min-h-[36px] rounded-lg border border-[var(--elly-border)] bg-[var(--elly-bg)] px-2.5 text-xs text-[var(--elly-text)]"
                />
              ) : null}
              <datalist id="elly-story-chars">
                {(story.characters || []).map((c) => (
                  <option key={c.id} value={c.name} />
                ))}
              </datalist>
            </div>

            <div className="flex gap-2">
              <input
                type="text"
                value={content}
                onChange={(e) => setContent(e.target.value)}
                placeholder={
                  dimension === 'conhecimento'
                    ? 'Ex: Jungkook ainda desconhece que IU foi contratada como intérprete.'
                    : 'Descreva o fato ou marco emocional...'
                }
                className="flex-1 min-h-[38px] rounded-lg border border-[var(--elly-border)] bg-[var(--elly-bg)] px-3 text-xs text-[var(--elly-text)] focus:border-purple-500 focus:outline-none"
              />
              <button
                type="submit"
                disabled={saving || !content.trim()}
                className="elly-btn-primary rounded-lg px-3.5 text-xs font-semibold inline-flex items-center gap-1 disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Salvar</span>
              </button>
            </div>
          </form>

          <div className="space-y-2.5">
            {filtered.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[var(--elly-border)] p-6 text-center text-xs text-[var(--elly-muted)]">
                Nenhuma memória registrada nesta dimensão ainda.
              </div>
            ) : (
              filtered.map((mem) => (
                <div
                  key={mem.id}
                  className="rounded-xl border border-[var(--elly-border)] bg-[var(--elly-surface)] p-3 space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-semibold">
                      <span className="rounded bg-purple-950/70 border border-purple-500/30 px-1.5 py-0.5 text-purple-200 uppercase">
                        {mem.dimension}
                      </span>
                      <span
                        className={`rounded border px-1.5 py-0.5 ${
                          mem.status === 'confirmada'
                            ? 'bg-emerald-950/60 border-emerald-500/30 text-emerald-200'
                            : 'bg-sky-950/60 border-sky-500/30 text-sky-200'
                        }`}
                      >
                        {mem.status === 'confirmada' ? 'Confirmada' : 'Inferida'}
                      </span>
                      <span className="rounded bg-white/5 px-1.5 py-0.5 text-[var(--elly-muted)]">
                        {mem.importance}
                      </span>
                      {mem.characterName && (
                        <span className="rounded bg-fuchsia-950/50 border border-fuchsia-500/30 px-1.5 py-0.5 text-fuchsia-200">
                          {mem.characterName}
                          {mem.targetCharacterName ? ` -> ${mem.targetCharacterName}` : ''}
                        </span>
                      )}
                      {mem.inStoryDate && (
                        <span className="text-[var(--elly-muted)]">{mem.inStoryDate}</span>
                      )}
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        title={mem.pinned ? 'Desafixar' : 'Fixar memória'}
                        onClick={() =>
                          void onSaveMemory({
                            id: mem.id,
                            dimension: mem.dimension,
                            characterName: mem.characterName,
                            targetCharacterName: mem.targetCharacterName,
                            importance: mem.importance,
                            status: mem.status,
                            inStoryDate: mem.inStoryDate,
                            content: mem.content,
                            pinned: !mem.pinned,
                          })
                        }
                        className={`h-7 w-7 rounded-lg flex items-center justify-center ${
                          mem.pinned
                            ? 'bg-purple-600/30 text-purple-200'
                            : 'text-[var(--elly-muted)] hover:text-white'
                        }`}
                      >
                        <Pin className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        title="Histórico de versões"
                        onClick={() => void toggleVersions(mem.id)}
                        className="h-7 w-7 rounded-lg flex items-center justify-center text-[var(--elly-muted)] hover:text-white"
                      >
                        <History className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        title="Remover memória"
                        onClick={() => void onDeleteMemory(mem.id)}
                        className="h-7 w-7 rounded-lg flex items-center justify-center text-rose-400 hover:bg-rose-950/40"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {editingId === mem.id ? (
                    <div className="space-y-2">
                      <textarea
                        rows={2}
                        value={editingContent}
                        onChange={(e) => setEditingContent(e.target.value)}
                        className="w-full rounded-lg border border-purple-500/50 bg-[var(--elly-bg)] p-2 text-xs text-white"
                      />
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          className="text-xs text-[var(--elly-muted)]"
                        >
                          Cancelar
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            if (!editingContent.trim()) return;
                            await onSaveMemory({
                              id: mem.id,
                              dimension: mem.dimension,
                              characterName: mem.characterName,
                              targetCharacterName: mem.targetCharacterName,
                              importance: mem.importance,
                              inStoryDate: mem.inStoryDate,
                              pinned: mem.pinned,
                              content: editingContent.trim(),
                              status: 'confirmada',
                            });
                            setEditingId(null);
                          }}
                          className="rounded-lg bg-purple-600 px-2.5 py-1 text-xs font-semibold text-white"
                        >
                          Salvar edição
                        </button>
                      </div>
                    </div>
                  ) : (
                    <p
                      onClick={() => {
                        setEditingId(mem.id);
                        setEditingContent(mem.content);
                      }}
                      className="text-xs leading-relaxed text-[var(--elly-text)] cursor-pointer hover:text-purple-200"
                    >
                      {mem.content}
                    </p>
                  )}

                  {mem.contradictions && mem.contradictions.length > 0 && (
                    <div className="rounded-lg border border-amber-500/35 bg-amber-950/30 px-2.5 py-1.5 text-[11px] text-amber-200">
                      {mem.contradictions.join(' · ')}
                    </div>
                  )}

                  {versionsForId === mem.id && (
                    <div className="border-t border-[var(--elly-border)] pt-2 space-y-1.5">
                      <span className="block text-[11px] font-semibold text-purple-300">
                        Versões anteriores
                      </span>
                      {versionsList.length === 0 ? (
                        <p className="text-[11px] text-[var(--elly-muted)]">
                          Nenhuma edição anterior salva ainda.
                        </p>
                      ) : (
                        versionsList.map((v) => (
                          <div
                            key={v.id}
                            className="flex items-center justify-between gap-2 rounded-lg bg-[var(--elly-bg)] px-2.5 py-1.5 text-[11px]"
                          >
                            <span className="truncate text-[var(--elly-muted)]">
                              v{v.version}: {v.content}
                            </span>
                            <button
                              type="button"
                              onClick={async () => {
                                await onRestoreVersion(mem.id, v.id);
                                setVersionsForId(null);
                              }}
                              className="inline-flex items-center gap-1 shrink-0 text-purple-300 hover:text-purple-200 font-medium"
                            >
                              <RotateCcw className="h-3 w-3" /> Restaurar
                            </button>
                          </div>
                        ))
                      )}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
