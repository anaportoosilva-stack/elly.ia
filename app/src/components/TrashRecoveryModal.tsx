import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Brain,
  History,
  MessageSquare,
  RotateCcw,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { api } from '../services/api';
import {
  Character,
  CharacterVersionEntry,
  Story,
  StoryVersionEntry,
  TrashBundle,
  TrashItemKind,
} from '../types/elly';

interface TrashRecoveryModalProps {
  stories: Story[];
  characters: Character[];
  onClose: () => void;
  onRestored: () => Promise<void>;
  onToast: (msg: string) => void;
}

export const TrashRecoveryModal: React.FC<TrashRecoveryModalProps> = ({
  stories,
  characters,
  onClose,
  onRestored,
  onToast,
}) => {
  const [tab, setTab] = useState<'stories' | 'characters' | 'messages' | 'memories' | 'versions'>('stories');
  const [trash, setTrash] = useState<TrashBundle>({
    stories: [],
    characters: [],
    messages: [],
    narrativeMemories: [],
    globalMemories: [],
    generalFiles: [],
  });
  const [loading, setLoading] = useState(true);
  const [selectedStoryId, setSelectedStoryId] = useState(stories[0]?.id || '');
  const [selectedCharId, setSelectedCharId] = useState(characters[0]?.id || '');
  const [storyVersions, setStoryVersions] = useState<StoryVersionEntry[]>([]);
  const [charVersions, setCharVersions] = useState<CharacterVersionEntry[]>([]);
  const [pendingPermanentAction, setPendingPermanentAction] = useState<{
    kind: 'story' | 'empty';
    storyId?: string;
    storyTitle?: string;
  } | null>(null);
  const [permanentBusy, setPermanentBusy] = useState(false);

  const loadTrash = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getTrash();
      setTrash(res.trash);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadTrash();
  }, [loadTrash]);

  useEffect(() => {
    if (tab !== 'versions') return;
    if (selectedStoryId) {
      void api.getStoryVersions(selectedStoryId).then((r) => setStoryVersions(r.versions));
    }
    if (selectedCharId) {
      void api.getCharacterVersions(selectedCharId).then((r) => setCharVersions(r.versions));
    }
  }, [tab, selectedStoryId, selectedCharId]);

  const handleRestoreTrash = async (kind: TrashItemKind, id: string) => {
    try {
      await api.restoreTrashItem(kind, id);
      await loadTrash();
      await onRestored();
      onToast('Item restaurado com segurança!');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Erro ao restaurar item.');
    }
  };

  const handleRestoreStoryVersion = async (versionId: string) => {
    if (!selectedStoryId) return;
    try {
      await api.restoreStoryVersion(selectedStoryId, versionId);
      await onRestored();
      const res = await api.getStoryVersions(selectedStoryId);
      setStoryVersions(res.versions);
      onToast('Versão anterior da história restaurada (com backup automático da versão atual).');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Erro ao restaurar versão.');
    }
  };

  const handleRestoreCharacterVersion = async (versionId: string) => {
    if (!selectedCharId) return;
    try {
      await api.restoreCharacterVersion(selectedCharId, versionId);
      await onRestored();
      const res = await api.getCharacterVersions(selectedCharId);
      setCharVersions(res.versions);
      onToast('Versão anterior do personagem restaurada.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Erro ao restaurar versão.');
    }
  };

  const confirmPermanentAction = async () => {
    if (!pendingPermanentAction || permanentBusy) return;
    setPermanentBusy(true);
    try {
      if (pendingPermanentAction.kind === 'story' && pendingPermanentAction.storyId) {
        await api.permanentlyDeleteStory(pendingPermanentAction.storyId);
        await loadTrash();
        await onRestored();
        onToast('História excluída definitivamente com sucesso.');
      } else {
        const result = await api.emptyStoryTrash();
        await loadTrash();
        await onRestored();
        onToast(
          result.summary.storyCount === 0
            ? 'A Lixeira de histórias já estava vazia.'
            : `${result.summary.storyCount} história(s) excluída(s) definitivamente com sucesso.`,
        );
      }
      setPendingPermanentAction(null);
    } catch (err) {
      onToast(
        err instanceof Error
          ? err.message
          : 'Erro ao excluir definitivamente. Nenhum dado deve ter sido removido parcialmente.',
      );
    } finally {
      setPermanentBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 pt-safe pb-safe backdrop-blur-sm">
      <div className="w-full max-w-2xl max-h-[88dvh] rounded-2xl border border-purple-500/30 bg-[#120E1D] flex flex-col overflow-hidden shadow-2xl">
        <div className="flex items-center justify-between gap-2 px-5 py-4 border-b border-[var(--elly-border)]">
          <div>
            <h2 className="text-base font-semibold text-white flex items-center gap-2">
              <Trash2 className="h-4 w-4 text-purple-400" />
              <span>Lixeira & Recuperação de Versões</span>
            </h2>
            <p className="text-xs text-[var(--elly-muted)]">
              Recupere histórias, personagens, mensagens apagadas ou snapshots automáticos.
            </p>
          </div>
          <div className="flex items-center gap-2">
            {trash.stories.length > 0 && (
              <button
                type="button"
                onClick={() => setPendingPermanentAction({ kind: 'empty' })}
                disabled={permanentBusy}
                className="inline-flex items-center gap-1.5 rounded-xl border border-red-500/40 bg-red-950/40 px-3 py-2 text-xs font-semibold text-red-200 hover:bg-red-900/60 disabled:cursor-not-allowed disabled:opacity-60"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Esvaziar lixeira</span>
              </button>
            )}
            <button
              type="button"
              aria-label="Fechar Lixeira"
              onClick={onClose}
              className="h-9 w-9 rounded-xl border border-[var(--elly-border)] flex items-center justify-center text-[var(--elly-muted)] hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5 px-5 pt-3 border-b border-[var(--elly-border)] pb-3">
          <button
            type="button"
            onClick={() => setTab('stories')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium ${
              tab === 'stories'
                ? 'bg-purple-600 text-white'
                : 'bg-[var(--elly-surface)] text-[var(--elly-muted)]'
            }`}
          >
            <BookOpen className="h-3.5 w-3.5" />
            <span>Histórias ({trash.stories.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('characters')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium ${
              tab === 'characters'
                ? 'bg-purple-600 text-white'
                : 'bg-[var(--elly-surface)] text-[var(--elly-muted)]'
            }`}
          >
            <Users className="h-3.5 w-3.5" />
            <span>Personagens ({trash.characters.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('messages')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium ${
              tab === 'messages'
                ? 'bg-purple-600 text-white'
                : 'bg-[var(--elly-surface)] text-[var(--elly-muted)]'
            }`}
          >
            <MessageSquare className="h-3.5 w-3.5" />
            <span>Mensagens ({trash.messages.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('memories')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium ${
              tab === 'memories'
                ? 'bg-purple-600 text-white'
                : 'bg-[var(--elly-surface)] text-[var(--elly-muted)]'
            }`}
          >
            <Brain className="h-3.5 w-3.5" />
            <span>
              Memórias &amp; Arquivos (
              {(trash.narrativeMemories?.length || 0) +
                (trash.globalMemories?.length || 0) +
                (trash.generalFiles?.length || 0)}
              )
            </span>
          </button>
          <button
            type="button"
            onClick={() => setTab('versions')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium ${
              tab === 'versions'
                ? 'bg-purple-600 text-white'
                : 'bg-[var(--elly-surface)] text-[var(--elly-muted)]'
            }`}
          >
            <History className="h-3.5 w-3.5" />
            <span>Histórico de Versões</span>
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-3">
          {loading && tab !== 'versions' ? (
            <p className="text-xs text-[var(--elly-muted)]">Carregando itens da lixeira...</p>
          ) : null}

          {!loading && tab === 'stories' && (
            <>
              {trash.stories.length === 0 ? (
                <p className="text-xs text-[var(--elly-muted)]">Nenhuma história na lixeira.</p>
              ) : (
                trash.stories.map((st) => (
                  <div
                    key={st.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-[var(--elly-border)] bg-[var(--elly-surface)] p-3"
                  >
                    <div>
                      <p className="text-sm font-semibold text-white">{st.title}</p>
                      <p className="text-[11px] text-[var(--elly-muted)]">
                        {st.messageCount} mensagens · apagada em{' '}
                        {new Date(st.deletedAt).toLocaleString('pt-BR')}
                      </p>
                    </div>
                    <div className="flex flex-wrap justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => void handleRestoreTrash('story', st.id)}
                        disabled={permanentBusy}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-purple-600/80 px-3 py-2 text-xs font-semibold text-white hover:bg-purple-500 disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        <span>Restaurar</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setPendingPermanentAction({
                            kind: 'story',
                            storyId: st.id,
                            storyTitle: st.title,
                          })
                        }
                        disabled={permanentBusy}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-red-500/40 bg-red-950/40 px-3 py-2 text-xs font-semibold text-red-200 hover:bg-red-900/60 disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>Excluir definitivamente</span>
                      </button>
                    </div>
                  </div>
                ))
              )}
            </>
          )}

          {!loading && tab === 'characters' && (
            <>
              {trash.characters.length === 0 ? (
                <p className="text-xs text-[var(--elly-muted)]">Nenhum personagem na lixeira.</p>
              ) : (
                trash.characters.map((ch) => (
                  <div
                    key={ch.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-[var(--elly-border)] bg-[var(--elly-surface)] p-3"
                  >
                    <div>
                      <p className="text-sm font-semibold text-white">{ch.name}</p>
                      <p className="text-[11px] text-[var(--elly-muted)]">
                        {ch.universe || 'Original'} · apagado em{' '}
                        {new Date(ch.deletedAt).toLocaleString('pt-BR')}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleRestoreTrash('character', ch.id)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-purple-600/80 px-3 py-2 text-xs font-semibold text-white hover:bg-purple-500"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      <span>Restaurar</span>
                    </button>
                  </div>
                ))
              )}
            </>
          )}

          {!loading && tab === 'messages' && (
            <>
              {trash.messages.length === 0 ? (
                <p className="text-xs text-[var(--elly-muted)]">Nenhuma mensagem na lixeira.</p>
              ) : (
                trash.messages.map((msg) => (
                  <div
                    key={msg.id}
                    className="rounded-xl border border-[var(--elly-border)] bg-[var(--elly-surface)] p-3 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-purple-200">
                        {msg.storyTitle} · Turno #{msg.messageIndex + 1} (
                        {msg.role === 'user' ? 'Autora' : 'ELLY.ia'})
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleRestoreTrash('message', msg.id)}
                        className="inline-flex items-center gap-1 rounded-lg bg-purple-600/80 px-2.5 py-1 text-xs font-semibold text-white hover:bg-purple-500"
                      >
                        <RotateCcw className="h-3 w-3" />
                        <span>Restaurar</span>
                      </button>
                    </div>
                    <p className="text-xs text-[var(--elly-muted)] line-clamp-3">{msg.content}</p>
                  </div>
                ))
              )}
            </>
          )}

          {!loading && tab === 'memories' && (
            <div className="space-y-4">
              {(trash.narrativeMemories?.length || 0) === 0 &&
              (trash.globalMemories?.length || 0) === 0 &&
              (trash.generalFiles?.length || 0) === 0 ? (
                <p className="text-xs text-[var(--elly-muted)]">
                  Nenhuma memória 4D, memória global ou arquivo na lixeira.
                </p>
              ) : (
                <>
                  {(trash.narrativeMemories || []).map((nm) => (
                    <div
                      key={nm.id}
                      className="rounded-xl border border-[var(--elly-border)] bg-[var(--elly-surface)] p-3 space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-purple-200">
                          Memória 4D [{nm.dimension}] · {nm.storyTitle}
                          {nm.characterName ? ` · ${nm.characterName}` : ''}
                        </span>
                        <button
                          type="button"
                          onClick={() => void handleRestoreTrash('narrative_memory', nm.id)}
                          className="inline-flex items-center gap-1 rounded-lg bg-purple-600/80 px-2.5 py-1 text-xs font-semibold text-white hover:bg-purple-500"
                        >
                          <RotateCcw className="h-3 w-3" />
                          <span>Restaurar</span>
                        </button>
                      </div>
                      <p className="text-xs text-[var(--elly-muted)] line-clamp-3">{nm.content}</p>
                    </div>
                  ))}
                  {(trash.globalMemories || []).map((gm) => (
                    <div
                      key={gm.id}
                      className="rounded-xl border border-[var(--elly-border)] bg-[var(--elly-surface)] p-3 space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-purple-200">
                          Memória Global · apagada em {new Date(gm.deletedAt).toLocaleString('pt-BR')}
                        </span>
                        <button
                          type="button"
                          onClick={() => void handleRestoreTrash('global_memory', gm.id)}
                          className="inline-flex items-center gap-1 rounded-lg bg-purple-600/80 px-2.5 py-1 text-xs font-semibold text-white hover:bg-purple-500"
                        >
                          <RotateCcw className="h-3 w-3" />
                          <span>Restaurar</span>
                        </button>
                      </div>
                      <p className="text-xs text-[var(--elly-muted)] line-clamp-3">{gm.content}</p>
                    </div>
                  ))}
                  {(trash.generalFiles || []).map((gf) => (
                    <div
                      key={gf.id}
                      className="flex items-center justify-between gap-3 rounded-xl border border-[var(--elly-border)] bg-[var(--elly-surface)] p-3"
                    >
                      <div>
                        <p className="text-sm font-semibold text-white">{gf.name}</p>
                        <p className="text-[11px] text-[var(--elly-muted)]">
                          Arquivo geral · apagado em {new Date(gf.deletedAt).toLocaleString('pt-BR')}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleRestoreTrash('general_file', gf.id)}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-purple-600/80 px-3 py-2 text-xs font-semibold text-white hover:bg-purple-500"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        <span>Restaurar</span>
                      </button>
                    </div>
                  ))}
                </>
              )}
            </div>
          )}

          {tab === 'versions' && (
            <div className="space-y-4">
              <div className="space-y-2">
                <label className="block text-xs font-semibold text-purple-200">
                  Snapshots automáticos de História
                </label>
                <select
                  value={selectedStoryId}
                  onChange={(e) => setSelectedStoryId(e.target.value)}
                  className="w-full min-h-[38px] rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] px-3 text-xs text-white"
                >
                  {stories.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.title} ({s.messages?.length || 0} msgs)
                    </option>
                  ))}
                </select>
                {storyVersions.length === 0 ? (
                  <p className="text-xs text-[var(--elly-muted)]">
                    Nenhum snapshot salvo para esta história ainda.
                  </p>
                ) : (
                  storyVersions.map((sv) => (
                    <div
                      key={sv.id}
                      className="flex items-center justify-between gap-2 rounded-xl border border-[var(--elly-border)] bg-[var(--elly-surface)] p-2.5 text-xs"
                    >
                      <div>
                        <p className="font-medium text-white">
                          v{sv.version} · {sv.label}
                        </p>
                        <p className="text-[11px] text-[var(--elly-muted)]">
                          {sv.messageCount} msgs · {new Date(sv.createdAt).toLocaleString('pt-BR')}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleRestoreStoryVersion(sv.id)}
                        className="inline-flex items-center gap-1 rounded-lg bg-purple-600/80 px-2.5 py-1.5 text-xs font-semibold text-white"
                      >
                        <RotateCcw className="h-3 w-3" />
                        <span>Restaurar</span>
                      </button>
                    </div>
                  ))
                )}
              </div>

              {characters.length > 0 && (
                <div className="space-y-2 border-t border-[var(--elly-border)] pt-3">
                  <label className="block text-xs font-semibold text-purple-200">
                    Snapshots de Personagem
                  </label>
                  <select
                    value={selectedCharId}
                    onChange={(e) => setSelectedCharId(e.target.value)}
                    className="w-full min-h-[38px] rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] px-3 text-xs text-white"
                  >
                    {characters.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                  {charVersions.length === 0 ? (
                    <p className="text-xs text-[var(--elly-muted)]">
                      Nenhum snapshot salvo para este personagem ainda.
                    </p>
                  ) : (
                    charVersions.map((cv) => (
                      <div
                        key={cv.id}
                        className="flex items-center justify-between gap-2 rounded-xl border border-[var(--elly-border)] bg-[var(--elly-surface)] p-2.5 text-xs"
                      >
                        <div>
                          <p className="font-medium text-white">
                            v{cv.version} · {cv.label}
                          </p>
                          <p className="text-[11px] text-[var(--elly-muted)]">
                            {new Date(cv.createdAt).toLocaleString('pt-BR')}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleRestoreCharacterVersion(cv.id)}
                          className="inline-flex items-center gap-1 rounded-lg bg-purple-600/80 px-2.5 py-1.5 text-xs font-semibold text-white"
                        >
                          <RotateCcw className="h-3 w-3" />
                          <span>Restaurar</span>
                        </button>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
      {pendingPermanentAction && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="permanent-trash-title"
            className="w-full max-w-lg rounded-2xl border border-red-500/40 bg-[#170D16] p-5 shadow-2xl"
          >
            <div className="flex items-start gap-3">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-red-300" />
              <div className="space-y-2">
                <h3 id="permanent-trash-title" className="text-base font-semibold text-white">
                  {pendingPermanentAction.kind === 'empty'
                    ? 'Esvaziar a Lixeira de histórias?'
                    : `Excluir “${pendingPermanentAction.storyTitle || 'esta história'}” definitivamente?`}
                </h3>
                <p className="text-sm leading-6 text-red-100/90">
                  {pendingPermanentAction.kind === 'empty'
                    ? 'Esta ação é permanente. Todas as histórias na Lixeira, suas mensagens, personagens, memórias, regras, personalizações, locais, arquivos e demais dados associados serão excluídos e não poderão ser recuperados pela lixeira. Deseja continuar?'
                    : 'Esta ação é permanente. A história, suas mensagens, personagens, memórias, regras, personalizações, locais, arquivos e demais dados associados serão excluídos e não poderão ser recuperados pela lixeira. Deseja continuar?'}
                </p>
              </div>
            </div>
            <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={() => setPendingPermanentAction(null)}
                disabled={permanentBusy}
                className="rounded-xl border border-[var(--elly-border)] px-4 py-2.5 text-sm font-semibold text-[var(--elly-muted)] hover:text-white disabled:cursor-not-allowed disabled:opacity-60"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => void confirmPermanentAction()}
                disabled={permanentBusy}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-red-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-red-600 disabled:cursor-not-allowed disabled:opacity-60"
              >
                <Trash2 className="h-4 w-4" />
                {permanentBusy ? 'Excluindo...' : 'Excluir definitivamente'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
