import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowRight,
  GitBranch,
  GitCompare,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { api } from '../services/api';
import { BranchComparisonItem, BranchDiffReport, Story } from '../types/elly';

interface BranchesManagerModalProps {
  story: Story;
  onOpenBranch: (branchStoryId: string) => void;
  onCreatedBranch: (branchStory: Story) => Promise<void>;
  onDeleteBranch?: (branchStoryId: string) => Promise<void>;
  onClose: () => void;
  onToast: (msg: string) => void;
}

export const BranchesManagerModal: React.FC<BranchesManagerModalProps> = ({
  story,
  onOpenBranch,
  onCreatedBranch,
  onDeleteBranch,
  onClose,
  onToast,
}) => {
  const [branches, setBranches] = useState<BranchComparisonItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [title, setTitle] = useState(`${story.title} — Ramo Alternativo`);
  const [branchFromIdx, setBranchFromIdx] = useState<number>(
    Math.max(0, (story.messages?.length || 1) - 1),
  );
  const [diffReport, setDiffReport] = useState<BranchDiffReport | null>(null);

  const loadBranches = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.listStoryBranches(story.id);
      setBranches(res.branches);
    } finally {
      setLoading(false);
    }
  }, [story.id]);

  useEffect(() => {
    void loadBranches();
  }, [loadBranches]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    try {
      const res = await api.createStoryBranch(story.id, {
        title: title.trim() || `${story.title} (Ramificação)`,
        branchFromMessageIndex:
          story.messages.length > 0 ? branchFromIdx : undefined,
      });
      await onCreatedBranch(res.story);
      onClose();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Erro ao criar ramificação.');
    } finally {
      setCreating(false);
    }
  };

  const handleCompare = async (targetId: string) => {
    try {
      const res = await api.compareStoryBranches(story.id, targetId);
      setDiffReport(res.report);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Erro ao comparar ramificações.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 pt-safe pb-safe backdrop-blur-sm">
      <div className="w-full max-w-2xl max-h-[88dvh] rounded-2xl border border-purple-500/30 bg-[#120E1D] flex flex-col overflow-hidden shadow-2xl">
        <div className="flex items-center justify-between gap-2 px-5 py-4 border-b border-[var(--elly-border)]">
          <div>
            <h2 className="text-base font-semibold text-white flex items-center gap-2">
              <GitBranch className="h-4 w-4 text-purple-400" />
              <span>Ramificações & Linhas Temporais</span>
            </h2>
            <p className="text-xs text-[var(--elly-muted)]">
              Crie desvios independentes preservando memórias 4D, painel de cena e evoluções.
            </p>
          </div>
          <button
            type="button"
            aria-label="Fechar Ramificações"
            onClick={onClose}
            className="h-9 w-9 rounded-xl border border-[var(--elly-border)] flex items-center justify-center text-[var(--elly-muted)] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          <form
            onSubmit={handleCreate}
            className="rounded-xl border border-purple-500/30 bg-purple-950/20 p-4 space-y-3"
          >
            <span className="block text-xs font-semibold text-purple-100">
              Criar nova ramificação desta história
            </span>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Nome da nova linha temporal"
              className="w-full min-h-[40px] rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] px-3 text-sm text-white focus:border-purple-500 focus:outline-none"
            />
            {story.messages.length > 0 && (
              <div>
                <label className="block text-[11px] text-[var(--elly-muted)] mb-1">
                  Ponto de partida da ramificação
                </label>
                <select
                  value={branchFromIdx}
                  onChange={(e) => setBranchFromIdx(Number(e.target.value))}
                  className="w-full min-h-[38px] rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] px-3 text-xs text-white"
                >
                  {story.messages.map((m, idx) => (
                    <option key={m.id} value={idx}>
                      Turno #{idx + 1} ({m.role === 'user' ? 'Autora' : 'ELLY.ia'}):{' '}
                      {m.content.slice(0, 65)}...
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={creating}
                className="elly-btn-primary min-h-[40px] rounded-xl px-4 text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>{creating ? 'Criando ramo...' : 'Criar e abrir ramificação'}</span>
              </button>
            </div>
          </form>

          <div className="space-y-2.5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--elly-muted)]">
              Linhas temporais conectadas ({branches.length})
            </h3>
            {loading ? (
              <p className="text-xs text-[var(--elly-muted)]">Carregando ramificações...</p>
            ) : (
              branches.map((b) => {
                const isCurrent = b.id === story.id;
                return (
                  <div
                    key={b.id}
                    className={`rounded-xl border p-3.5 space-y-2 ${
                      isCurrent
                        ? 'border-purple-500/60 bg-purple-950/30'
                        : 'border-[var(--elly-border)] bg-[var(--elly-surface)]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-semibold text-white">{b.title}</span>
                          {isCurrent && (
                            <span className="rounded bg-purple-600/40 px-1.5 py-0.5 text-[10px] font-semibold text-purple-100">
                              Ativa agora
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-[var(--elly-muted)] mt-0.5">
                          {b.messageCount} turnos · {b.memoryCount} memórias 4D · {b.evolutionCount}{' '}
                          evoluções
                          {!isCurrent ? ` · ${b.divergentTurns} turnos divergentes` : ''}
                        </p>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {!isCurrent && (
                          <>
                            <button
                              type="button"
                              onClick={() => void handleCompare(b.id)}
                              className="inline-flex items-center gap-1 rounded-lg border border-[var(--elly-border)] px-2.5 py-1.5 text-xs text-[var(--elly-text)] hover:border-purple-500/50"
                            >
                              <GitCompare className="h-3.5 w-3.5 text-purple-300" />
                              <span>Comparar</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                onOpenBranch(b.id);
                                onClose();
                              }}
                              className="inline-flex items-center gap-1 rounded-lg bg-purple-600/80 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-purple-500"
                            >
                              <span>Abrir</span>
                              <ArrowRight className="h-3.5 w-3.5" />
                            </button>
                            {onDeleteBranch && (
                              <button
                                type="button"
                                aria-label={`Mover ${b.title} para a lixeira`}
                                onClick={async () => {
                                  await onDeleteBranch(b.id);
                                  await loadBranches();
                                }}
                                className="h-8 w-8 rounded-lg flex items-center justify-center text-rose-400 hover:bg-rose-950/40"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    </div>
                    {b.sceneSummary && (
                      <p className="text-xs text-[var(--elly-muted)] line-clamp-2">
                        Cena: {b.sceneSummary}
                      </p>
                    )}
                  </div>
                );
              })
            )}
          </div>

          {diffReport && (
            <div className="rounded-xl border border-sky-500/35 bg-sky-950/20 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-semibold text-sky-200 flex items-center gap-1.5">
                  <GitCompare className="h-4 w-4" />
                  <span>
                    Comparativo: {diffReport.base.title} vs {diffReport.target.title}
                  </span>
                </h4>
                <button
                  type="button"
                  onClick={() => setDiffReport(null)}
                  className="text-xs text-[var(--elly-muted)] hover:text-white"
                >
                  Ocultar
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="rounded-lg bg-[var(--elly-bg)] p-2.5 space-y-1">
                  <span className="font-semibold text-purple-200 block">
                    Local da cena
                  </span>
                  <p className="text-[var(--elly-muted)]">
                    Base: {diffReport.sceneLocationDiff.base || '—'}
                  </p>
                  <p className="text-white">
                    Ramo: {diffReport.sceneLocationDiff.target || '—'}
                  </p>
                </div>
                <div className="rounded-lg bg-[var(--elly-bg)] p-2.5 space-y-1">
                  <span className="font-semibold text-purple-200 block">
                    Evoluções exclusivas do ramo ({diffReport.evolutionDifferences.length})
                  </span>
                  {diffReport.evolutionDifferences.length === 0 ? (
                    <p className="text-[var(--elly-muted)]">Mesmas evoluções até agora.</p>
                  ) : (
                    diffReport.evolutionDifferences.map((e, i) => (
                      <p key={i} className="text-white">
                        • {e}
                      </p>
                    ))
                  )}
                </div>
              </div>
              {diffReport.onlyInTargetMemories.length > 0 && (
                <div className="rounded-lg bg-[var(--elly-bg)] p-2.5 text-xs space-y-1">
                  <span className="font-semibold text-emerald-300 block">
                    Memórias presentes apenas em {diffReport.target.title}:
                  </span>
                  {diffReport.onlyInTargetMemories.map((m, i) => (
                    <p key={i} className="text-emerald-100">
                      + {m}
                    </p>
                  ))}
                </div>
              )}
              {diffReport.onlyInBaseMemories.length > 0 && (
                <div className="rounded-lg bg-[var(--elly-bg)] p-2.5 text-xs space-y-1">
                  <span className="font-semibold text-amber-300 block">
                    Memórias presentes apenas em {diffReport.base.title}:
                  </span>
                  {diffReport.onlyInBaseMemories.map((m, i) => (
                    <p key={i} className="text-amber-100">
                      - {m}
                    </p>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
