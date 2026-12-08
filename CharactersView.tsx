import React, { useMemo, useState } from 'react';
import { Edit3, Plus, Search, Sparkles, Star, Trash2, UserPlus, Users } from 'lucide-react';
import { Character } from '../types/elly';
import { CharacterEditorModal } from './CharacterEditorModal';

interface CharactersViewProps {
  characters: Character[];
  onSaveCharacter: (char: Character) => Promise<void>;
  onDeleteCharacter: (id: string) => Promise<void>;
  onOpenDevelopCharacter?: (initialChar?: Character) => void;
  onOpenTrash?: () => void;
}

export const CharactersView: React.FC<CharactersViewProps> = ({
  characters,
  onSaveCharacter,
  onDeleteCharacter,
  onOpenDevelopCharacter,
  onOpenTrash,
}) => {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'todos' | 'ocs' | 'fandoms' | 'favoritos'>('todos');
  const [editingChar, setEditingChar] = useState<Character | null | 'new'>(null);

  const filtered = useMemo(() => {
    return characters.filter((c) => {
      if (filter === 'ocs' && c.category !== 'OC') return false;
      if (filter === 'fandoms' && c.category !== 'Fandom') return false;
      if (filter === 'favoritos' && !c.favorite) return false;
      if (!search.trim()) return true;
      const q = search.toLowerCase();
      return (
        c.name.toLowerCase().includes(q) ||
        c.universe.toLowerCase().includes(q) ||
        c.nickname.toLowerCase().includes(q) ||
        (c.workAndCareer || '').toLowerCase().includes(q) ||
        (c.wealthAndAssets || '').toLowerCase().includes(q)
      );
    });
  }, [characters, filter, search]);

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 pb-24 lg:pb-10 space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-editorial text-3xl sm:text-4xl font-semibold text-[var(--elly-text)]">
            Meus personagens
          </h1>
          <p className="mt-1 text-sm text-[var(--elly-muted)]">
            Sua biblioteca privada de OCs, personagens de fandom, fichas e tags comportamentais individuais.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {onOpenTrash && (
            <button
              type="button"
              onClick={onOpenTrash}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[var(--elly-border)] bg-[var(--elly-surface)] px-3.5 py-2.5 text-xs font-semibold text-[var(--elly-muted)] hover:text-white whitespace-nowrap shrink-0"
            >
              <Trash2 className="h-4 w-4 text-purple-400" />
              Lixeira
            </button>
          )}
          {onOpenDevelopCharacter && (
            <button
              type="button"
              onClick={() => onOpenDevelopCharacter()}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-purple-500/45 bg-purple-600/15 px-4 py-2.5 text-sm font-semibold text-purple-100 hover:bg-purple-600/25 whitespace-nowrap shrink-0"
            >
              <UserPlus className="h-4 w-4 text-purple-300" />
              Desenvolver personagem
            </button>
          )}
          <button
            type="button"
            onClick={() => setEditingChar('new')}
            className="elly-btn-primary inline-flex min-h-[44px] items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4" />
            Novo personagem
          </button>
        </div>
      </div>

      {/* Search & Filter Bar */}
      <div className="space-y-3">
        <div className="relative">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--elly-muted)]" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar personagem por nome ou universo"
            className="w-full min-h-[46px] rounded-xl border border-[var(--elly-border)] bg-[var(--elly-surface)] pl-10 pr-4 text-sm text-[var(--elly-text)] focus:border-purple-500 focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap gap-2">
          {[
            { id: 'todos', label: 'Todos' },
            { id: 'ocs', label: 'OCs' },
            { id: 'fandoms', label: 'Fandoms' },
            { id: 'favoritos', label: 'Favoritos' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id as typeof filter)}
              className={`min-h-[40px] rounded-xl px-4 py-1.5 text-xs font-medium border transition-colors whitespace-nowrap shrink-0 ${
                filter === tab.id
                  ? 'border-purple-500 bg-purple-600/20 text-purple-200'
                  : 'border-[var(--elly-border)] bg-[var(--elly-surface)] text-[var(--elly-muted)] hover:text-[var(--elly-text)]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* List or Empty State */}
      {filtered.length === 0 ? (
        <div className="elly-card rounded-2xl p-10 text-center space-y-4">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-purple-600/15 text-purple-400">
            <Users className="h-6 w-6" />
          </div>
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-[var(--elly-text)]">
              {characters.length === 0
                ? 'Nenhum personagem por aqui ainda'
                : 'Nenhum personagem encontrado neste filtro'}
            </h2>
            <p className="mx-auto max-w-md text-xs text-[var(--elly-muted)]">
              Crie uma ficha simples com nome, cor individual e tags editáveis (como Crise de ansiedade), além de PDFs ou imagens de referência.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setEditingChar('new')}
            className="elly-btn-primary inline-flex min-h-[44px] items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold"
          >
            Criar primeiro personagem
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((c) => {
            const activeTags = (c.tags || []).filter((t) => t.active);
            return (
              <div
                key={c.id}
                className="elly-card rounded-2xl p-5 flex flex-col justify-between gap-4 hover:border-purple-500/40 transition-colors"
              >
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className="h-11 w-11 rounded-full flex items-center justify-center text-sm font-bold text-[#080610] shrink-0"
                        style={{ backgroundColor: c.color || '#C084FC' }}
                      >
                        {c.name.slice(0, 2).toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <h3
                          className="text-base font-semibold truncate"
                          style={{ color: c.color || 'var(--elly-text)' }}
                        >
                          {c.name}
                        </h3>
                        <p className="text-xs text-[var(--elly-muted)] truncate">
                          {c.category} · {c.universe || 'Universo livre'}
                          {c.age ? ` · ${c.age}` : ''}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      aria-label={`Favoritar ${c.name}`}
                      onClick={() => onSaveCharacter({ ...c, favorite: !c.favorite })}
                      className="flex h-9 w-9 items-center justify-center rounded-lg hover:bg-white/5 shrink-0"
                    >
                      <Star
                        className={`h-4 w-4 ${
                          c.favorite ? 'fill-amber-400 text-amber-400' : 'text-[var(--elly-muted)]'
                        }`}
                      />
                    </button>
                  </div>

                  <p className="text-xs leading-relaxed text-[var(--elly-muted)] line-clamp-2">
                    {c.characteristics || c.personality || 'Sem descrição curta ainda.'}
                  </p>

                  {(c.workAndCareer || c.wealthAndAssets) && (
                    <div className="space-y-0.5 text-[11px] text-[var(--elly-muted)]">
                      {c.workAndCareer && (
                        <p className="truncate">
                          <span className="text-purple-300/90 font-medium">Carreira:</span> {c.workAndCareer}
                        </p>
                      )}
                      {c.wealthAndAssets && (
                        <p className="truncate">
                          <span className="text-purple-300/90 font-medium">Patrimônio:</span> {c.wealthAndAssets}
                        </p>
                      )}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-1.5">
                    {c.referenceMeta && (
                      <span className="inline-flex items-center gap-1 rounded-md border border-sky-500/35 bg-sky-500/10 px-2 py-0.5 text-[10px] font-medium text-sky-200">
                        <Sparkles className="h-2.5 w-2.5" />
                        {c.referenceMeta.usesRealName ? 'Referência + Nome real' : 'Inspirado em referência'}
                      </span>
                    )}
                    <span className="rounded-md border border-[var(--elly-border)] bg-[var(--elly-bg)] px-2 py-0.5 text-[10px] text-[var(--elly-muted)]">
                      {c.controlMode === 'user' ? 'Controlado pelo usuário' : 'Controlado pela IA'}
                    </span>
                  </div>

                  {activeTags.length > 0 && (
                    <p className="text-[11px] text-purple-300">
                      Tags ativas: {activeTags.map((t) => t.name).join(' · ')}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[var(--elly-border)]">
                  <div className="flex items-center gap-1">
                    {onOpenDevelopCharacter && c.referenceMeta && (
                      <button
                        type="button"
                        onClick={() => onOpenDevelopCharacter(c)}
                        className="inline-flex min-h-[38px] items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-medium text-sky-300 hover:bg-sky-500/15"
                      >
                        <Sparkles className="h-3.5 w-3.5" />
                        Estúdio
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setEditingChar(c)}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium text-purple-300 hover:bg-purple-600/15"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                      Editar ficha e tags
                    </button>
                  </div>
                  <button
                    type="button"
                    aria-label={`Excluir ${c.name}`}
                    onClick={() => onDeleteCharacter(c.id)}
                    className="flex h-9 w-9 items-center justify-center rounded-xl text-rose-400 hover:bg-rose-500/15"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {editingChar && (
        <CharacterEditorModal
          initialCharacter={editingChar === 'new' ? undefined : editingChar}
          onCancel={() => setEditingChar(null)}
          onSave={async (saved) => {
            await onSaveCharacter(saved);
            setEditingChar(null);
          }}
        />
      )}
    </div>
  );
};
