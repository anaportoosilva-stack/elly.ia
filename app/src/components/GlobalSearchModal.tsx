import React, { useEffect, useMemo, useState } from 'react';
import {
  Archive,
  BookOpen,
  Brain,
  Clock,
  GitCommitHorizontal,
  MapPin,
  MessageSquare,
  Search,
  Sparkles,
  Trash2,
  User,
  Users,
  X,
} from 'lucide-react';
import { api } from '../services/api';
import { GlobalSearchEntityType, GlobalSearchResult } from '../types/elly';

interface GlobalSearchModalProps {
  userId: string;
  onClose: () => void;
  onSelectResult: (result: GlobalSearchResult) => void;
}

const FILTER_TABS: Array<{ id: GlobalSearchEntityType; label: string }> = [
  { id: 'all', label: 'Tudo' },
  { id: 'character', label: 'Personagens' },
  { id: 'story', label: 'Histórias' },
  { id: 'message', label: 'Mensagens' },
  { id: 'memory', label: 'Memórias' },
  { id: 'event', label: 'Eventos' },
  { id: 'scene', label: 'Cenas' },
  { id: 'personality', label: 'Personalidades' },
];

function highlightText(text: string, query: string): React.ReactNode {
  const cleanQuery = query.trim();
  if (!cleanQuery || !text) return text;
  const terms = Array.from(
    new Set(
      cleanQuery
        .split(/\s+/)
        .map((t) => t.trim())
        .filter((t) => t.length >= 2),
    ),
  );
  if (terms.length === 0) return text;
  const escaped = terms.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
  const regex = new RegExp(`(${escaped})`, 'gi');
  const parts = text.split(regex);
  return parts.map((part, idx) => {
    if (idx % 2 === 1) {
      return (
        <mark
          key={idx}
          className="rounded bg-purple-500/35 px-0.5 text-purple-100 font-medium"
        >
          {part}
        </mark>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

function entityBadge(type: GlobalSearchResult['entityType']) {
  switch (type) {
    case 'character':
      return { label: 'Personagem', icon: Users, color: 'text-sky-300 border-sky-500/40 bg-sky-500/10' };
    case 'story':
      return { label: 'História', icon: BookOpen, color: 'text-purple-300 border-purple-500/40 bg-purple-500/10' };
    case 'message':
      return { label: 'Mensagem', icon: MessageSquare, color: 'text-emerald-300 border-emerald-500/40 bg-emerald-500/10' };
    case 'memory':
      return { label: 'Memória', icon: Brain, color: 'text-fuchsia-300 border-fuchsia-500/40 bg-fuchsia-500/10' };
    case 'event':
      return { label: 'Evento', icon: GitCommitHorizontal, color: 'text-cyan-300 border-cyan-500/40 bg-cyan-500/10' };
    case 'scene':
      return { label: 'Cena', icon: MapPin, color: 'text-indigo-300 border-indigo-500/40 bg-indigo-500/10' };
    case 'personality':
      return { label: 'Personalidade', icon: Sparkles, color: 'text-amber-300 border-amber-500/40 bg-amber-500/10' };
  }
}

export const GlobalSearchModal: React.FC<GlobalSearchModalProps> = ({
  userId,
  onClose,
  onSelectResult,
}) => {
  const storageKey = useMemo(() => `elly_recent_search_${userId}`, [userId]);
  const [query, setQuery] = useState('');
  const [filterType, setFilterType] = useState<GlobalSearchEntityType>('all');
  const [sortBy, setSortBy] = useState<'relevance' | 'date'>('relevance');
  const [results, setResults] = useState<GlobalSearchResult[]>([]);
  const [total, setTotal] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [recentSearches, setRecentSearches] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(`elly_recent_search_${userId}`);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed.slice(0, 8) : [];
    } catch {
      return [];
    }
  });

  const saveRecentSearch = (term: string) => {
    const clean = term.trim();
    if (clean.length < 2) return;
    setRecentSearches((prev) => {
      const next = [clean, ...prev.filter((x) => x.toLowerCase() !== clean.toLowerCase())].slice(0, 8);
      try {
        localStorage.setItem(storageKey, JSON.stringify(next));
      } catch {
        // ignore storage quota
      }
      return next;
    });
  };

  useEffect(() => {
    const clean = query.trim();
    if (!clean) {
      setResults([]);
      setTotal(0);
      setHasMore(false);
      setErrorMsg('');
      return;
    }

    let cancelled = false;
    setLoading(true);
    setErrorMsg('');

    const timer = setTimeout(async () => {
      try {
        const res = await api.searchGlobal({
          q: clean,
          type: filterType,
          sort: sortBy,
          limit: 20,
          offset: 0,
        });
        if (cancelled) return;
        setResults(res.results);
        setTotal(res.total);
        setHasMore(res.hasMore);
        if (res.results.length > 0) {
          saveRecentSearch(clean);
        }
      } catch (err) {
        if (!cancelled) {
          setErrorMsg(err instanceof Error ? err.message : 'Erro ao consultar busca.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 240);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, filterType, sortBy]);

  const handleLoadMore = async () => {
    if (loadingMore || !hasMore || !query.trim()) return;
    setLoadingMore(true);
    try {
      const res = await api.searchGlobal({
        q: query.trim(),
        type: filterType,
        sort: sortBy,
        limit: 20,
        offset: results.length,
      });
      setResults((prev) => [...prev, ...res.results]);
      setTotal(res.total);
      setHasMore(res.hasMore);
    } finally {
      setLoadingMore(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Busca Global Inteligente"
      data-testid="global-search-modal"
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/80 backdrop-blur-sm p-3 sm:p-6 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] overflow-y-auto"
    >
      <div className="elly-card w-full max-w-3xl rounded-3xl border border-purple-500/40 bg-[var(--elly-surface)] shadow-2xl overflow-hidden flex flex-col max-h-[88dvh]">
        {/* Top Search Bar */}
        <div className="p-4 sm:p-5 border-b border-[var(--elly-border)] space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Search className="h-5 w-5 text-purple-400" />
              <h2 className="font-editorial text-xl font-semibold text-[var(--elly-text)]">
                Busca Global Inteligente
              </h2>
            </div>
            <button
              type="button"
              aria-label="Fechar busca global"
              onClick={onClose}
              className="flex h-9 w-9 items-center justify-center rounded-xl text-[var(--elly-muted)] hover:bg-white/10"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <div className="relative">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-purple-400" />
            <input
              autoFocus
              type="search"
              data-testid="global-search-input"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Pesquise por nome, cena, diálogo, tag, história ou personalidade..."
              className="w-full min-h-[46px] rounded-2xl border border-purple-500/45 bg-[var(--elly-bg)] pl-10 pr-10 text-base sm:text-sm text-[var(--elly-text)] placeholder:text-[var(--elly-muted)] focus:border-purple-400 focus:outline-none"
            />
            {query && (
              <button
                type="button"
                aria-label="Limpar busca"
                onClick={() => setQuery('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 flex h-7 w-7 items-center justify-center rounded-full text-[var(--elly-muted)] hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          {/* Filters & Sort */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              {FILTER_TABS.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilterType(tab.id)}
                  className={`min-h-[34px] rounded-xl px-3 text-xs font-medium border transition-colors whitespace-nowrap shrink-0 ${
                    filterType === tab.id
                      ? 'border-purple-500 bg-purple-600/20 text-purple-200'
                      : 'border-[var(--elly-border)] bg-[var(--elly-bg)] text-[var(--elly-muted)] hover:text-[var(--elly-text)]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1.5 text-xs">
              <span className="text-[var(--elly-muted)]">Ordenar:</span>
              <button
                type="button"
                onClick={() => setSortBy('relevance')}
                className={`rounded-lg px-2.5 py-1 border ${
                  sortBy === 'relevance'
                    ? 'border-purple-500/60 bg-purple-600/20 text-purple-200'
                    : 'border-[var(--elly-border)] text-[var(--elly-muted)]'
                }`}
              >
                Relevância
              </button>
              <button
                type="button"
                onClick={() => setSortBy('date')}
                className={`rounded-lg px-2.5 py-1 border ${
                  sortBy === 'date'
                    ? 'border-purple-500/60 bg-purple-600/20 text-purple-200'
                    : 'border-[var(--elly-border)] text-[var(--elly-muted)]'
                }`}
              >
                Data
              </button>
            </div>
          </div>
        </div>

        {/* Results / Recent Searches */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5 space-y-3">
          {!query.trim() ? (
            <div className="space-y-4">
              {recentSearches.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-medium text-[var(--elly-muted)] flex items-center gap-1.5">
                      <Clock className="h-3.5 w-3.5 text-purple-400" />
                      Buscas recentes
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setRecentSearches([]);
                        localStorage.removeItem(storageKey);
                      }}
                      className="inline-flex items-center gap-1 text-[11px] text-[var(--elly-muted)] hover:text-rose-300"
                    >
                      <Trash2 className="h-3 w-3" />
                      Limpar
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {recentSearches.map((term) => (
                      <button
                        key={term}
                        type="button"
                        onClick={() => setQuery(term)}
                        className="rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] px-3 py-1.5 text-xs text-[var(--elly-text)] hover:border-purple-500/50 transition-colors"
                      >
                        {term}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              <div className="rounded-2xl border border-dashed border-[var(--elly-border)] p-8 text-center space-y-2">
                <Search className="mx-auto h-7 w-7 text-purple-400/80" />
                <p className="text-sm font-medium text-[var(--elly-text)]">
                  Encontre qualquer personagem, história, fala ou celebridade cadastrada
                </p>
                <p className="text-xs text-[var(--elly-muted)] max-w-md mx-auto">
                  A busca indexa todas as suas histórias (inclusive arquivadas), mensagens antigas, fichas de personagens e referências públicas da sua conta.
                </p>
              </div>
            </div>
          ) : loading ? (
            <div className="py-10 text-center text-xs text-purple-300">
              Buscando no banco de dados...
            </div>
          ) : errorMsg ? (
            <div className="rounded-xl border border-rose-500/40 bg-rose-950/40 p-4 text-xs text-rose-200">
              {errorMsg}
            </div>
          ) : results.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[var(--elly-border)] p-8 text-center space-y-2">
              <User className="mx-auto h-6 w-6 text-[var(--elly-muted)]" />
              <p className="text-sm font-medium text-[var(--elly-text)]">
                Nenhum resultado encontrado para "{query}"
              </p>
              <p className="text-xs text-[var(--elly-muted)]">
                Tente outro termo, nome artístico, trecho de diálogo ou mude o filtro de categoria.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              <p className="text-[11px] text-[var(--elly-muted)] font-mono-tabular">
                {total} resultado(s) encontrado(s)
              </p>
              {results.map((item) => {
                const badge = entityBadge(item.entityType);
                const BadgeIcon = badge.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    data-testid={`search-result-${item.entityType}`}
                    onClick={() => {
                      saveRecentSearch(query);
                      onSelectResult(item);
                    }}
                    className="w-full rounded-2xl border border-[var(--elly-border)] bg-[var(--elly-bg)] p-3.5 text-left hover:border-purple-500/60 transition-colors space-y-1.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[10px] font-semibold shrink-0 ${badge.color}`}
                        >
                          <BadgeIcon className="h-3 w-3" />
                          {badge.label}
                        </span>
                        {item.storyArchived && (
                          <span className="inline-flex items-center gap-1 rounded-lg border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-[10px] font-medium text-amber-200 shrink-0">
                            <Archive className="h-3 w-3" />
                            Arquivada
                          </span>
                        )}
                        <h3 className="text-sm font-semibold text-[var(--elly-text)] truncate">
                          {highlightText(item.title, query)}
                        </h3>
                      </div>
                      <span className="text-[10px] text-[var(--elly-muted)] font-mono-tabular shrink-0">
                        {new Date(item.updatedAt).toLocaleDateString('pt-BR')}
                      </span>
                    </div>

                    {item.subtitle && (
                      <p className="text-[11px] text-purple-300/90 truncate">{item.subtitle}</p>
                    )}
                    {item.snippet && (
                      <p className="text-xs text-[var(--elly-muted)] leading-relaxed line-clamp-2">
                        {highlightText(item.snippet, query)}
                      </p>
                    )}
                    {(item.statusTag || item.inStoryDate || (item.charactersInvolved && item.charactersInvolved.length > 0)) && (
                      <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                        {item.statusTag && (
                          <span className="rounded-md border border-purple-500/35 bg-purple-500/10 px-1.5 py-0.5 text-[10px] text-purple-200">
                            {item.statusTag}
                          </span>
                        )}
                        {item.inStoryDate && (
                          <span className="rounded-md border border-[var(--elly-border)] px-1.5 py-0.5 text-[10px] text-[var(--elly-muted)]">
                            {item.inStoryDate}
                          </span>
                        )}
                        {item.charactersInvolved?.slice(0, 4).map((c) => (
                          <span
                            key={c}
                            className="rounded-md border border-sky-500/30 bg-sky-500/10 px-1.5 py-0.5 text-[10px] text-sky-200"
                          >
                            {c}
                          </span>
                        ))}
                      </div>
                    )}
                  </button>
                );
              })}

              {hasMore && (
                <button
                  type="button"
                  disabled={loadingMore}
                  onClick={handleLoadMore}
                  className="w-full min-h-[42px] rounded-xl border border-purple-500/40 bg-purple-600/15 text-xs font-semibold text-purple-200 hover:bg-purple-600/25 disabled:opacity-50"
                >
                  {loadingMore ? 'Carregando mais...' : 'Carregar mais resultados'}
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
