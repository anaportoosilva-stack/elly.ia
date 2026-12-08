import React, { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Edit3,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { BehaviorTag } from '../types/elly';
import { reorderTags, upsertBehaviorTag } from '../utils/promptBuilder';

interface TagManagerProps {
  title: string;
  subtitle: string;
  tags: BehaviorTag[];
  presets: Omit<BehaviorTag, 'active' | 'order'>[];
  allowAdult20?: boolean;
  onChange: (nextTags: BehaviorTag[]) => void;
  contextSubjectName?: string;
}

export const TagManager: React.FC<TagManagerProps> = ({
  title,
  subtitle,
  tags,
  presets,
  allowAdult20 = true,
  onChange,
  contextSubjectName,
}) => {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editInstruction, setEditInstruction] = useState('');

  const [newName, setNewName] = useState('');
  const [newInstruction, setNewInstruction] = useState('');
  const [showNewForm, setShowNewForm] = useState(false);

  const safeTags = Array.isArray(tags)
    ? tags.filter((t): t is BehaviorTag => Boolean(t && typeof t === 'object' && t.id))
    : [];
  const safePresets = Array.isArray(presets) ? presets.filter(Boolean) : [];
  const sortedTags = [...safeTags].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));

  const startEdit = (tag: BehaviorTag) => {
    setEditingId(tag.id);
    setEditName(tag.name || '');
    setEditInstruction(tag.instruction || '');
  };

  const saveEdit = () => {
    if (!editingId || !editName.trim()) return;
    const existing = sortedTags.find((t) => t.id === editingId);
    if (!existing) return;
    onChange(
      upsertBehaviorTag(sortedTags, {
        ...existing,
        name: editName.trim(),
        instruction: editInstruction.trim(),
      }),
    );
    setEditingId(null);
  };

  const handleAddCustom = (e?: React.SyntheticEvent) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    if (!newName.trim()) return;
    const created: BehaviorTag = {
      id: `tag-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: newName.trim(),
      instruction: newInstruction.trim(),
      active: true,
      order: sortedTags.length,
    };
    onChange(upsertBehaviorTag(sortedTags, created));
    setNewName('');
    setNewInstruction('');
    setShowNewForm(false);
  };

  const togglePreset = (preset: Omit<BehaviorTag, 'active' | 'order'>) => {
    const presetNameLower = (preset.name || '').toLowerCase();
    const existing = sortedTags.find(
      (t) => t.id === preset.id || (t.name || '').toLowerCase() === presetNameLower,
    );
    if (existing) {
      onChange(
        sortedTags.map((t) => (t.id === existing.id ? { ...t, active: !t.active } : t)),
      );
    } else {
      onChange([
        ...sortedTags,
        {
          ...preset,
          id: `${preset.id}-${Date.now()}`,
          active: true,
          order: sortedTags.length,
        },
      ]);
    }
  };

  const toggleTagActive = (id: string) => {
    onChange(sortedTags.map((t) => (t.id === id ? { ...t, active: !t.active } : t)));
  };

  const deleteTag = (id: string) => {
    onChange(
      sortedTags
        .filter((t) => t.id !== id)
        .map((t, idx) => ({ ...t, order: idx })),
    );
  };

  const moveTag = (index: number, dir: 'up' | 'down') => {
    onChange(reorderTags(sortedTags, index, dir));
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h4 className="text-sm font-semibold text-[var(--elly-text)]">{title}</h4>
          <p className="text-xs text-[var(--elly-muted)]">{subtitle}</p>
        </div>
        <button
          type="button"
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setShowNewForm((v) => !v);
          }}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-purple-500/40 bg-purple-600/15 px-3 py-1.5 text-xs font-medium text-purple-300 hover:bg-purple-600/25 transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="h-3.5 w-3.5" />
          Nova tag editável
        </button>
      </div>

      {showNewForm && (
        <div
          role="region"
          aria-label="Criar nova tag editável"
          className="elly-surface-alt rounded-xl p-4 space-y-3"
        >
          <div>
            <label className="block text-xs font-medium text-[var(--elly-muted)] mb-1">
              Nome da tag (ex: Crise de ansiedade)
            </label>
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  e.stopPropagation();
                  handleAddCustom(e);
                }
              }}
              placeholder="Ex: Crise de ansiedade, Luto, Ciúme..."
              className="w-full min-h-[42px] rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] px-3 text-sm text-[var(--elly-text)] focus:border-purple-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[var(--elly-muted)] mb-1">
              {contextSubjectName
                ? `Como ${contextSubjectName} age quando esta tag está ativa`
                : 'Instrução editável de como a IA deve conduzir esta tag'}
            </label>
            <textarea
              rows={3}
              value={newInstruction}
              onChange={(e) => setNewInstruction(e.target.value)}
              placeholder={
                contextSubjectName
                  ? `Ex: Na crise de ansiedade, ${contextSubjectName} fica em silêncio, aperta as mãos, evita contato visual...`
                  : 'Descreva exatamente como a narrativa e os personagens devem agir quando esta tag estiver ativa...'
              }
              className="w-full rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] p-3 text-sm text-[var(--elly-text)] focus:border-purple-500 focus:outline-none"
            />
          </div>
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setShowNewForm(false);
              }}
              className="min-h-[40px] rounded-xl px-3 py-1.5 text-xs font-medium text-[var(--elly-muted)] hover:bg-white/5"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={!newName.trim()}
              onClick={handleAddCustom}
              className="elly-btn-primary min-h-[40px] rounded-xl px-4 py-1.5 text-xs font-semibold disabled:opacity-50"
            >
              Adicionar tag
            </button>
          </div>
        </div>
      )}

      {/* Quick Presets */}
      <div>
        <p className="text-xs font-medium text-[var(--elly-muted)] mb-2">
          Atalhos rápidos (clique para ativar e depois edite por dentro):
        </p>
        <div className="flex flex-wrap gap-1.5">
          {safePresets
            .filter((p) => allowAdult20 || !p.isAdult)
            .map((preset) => {
              const presetNameLower = (preset.name || '').toLowerCase();
              const activeMatch = sortedTags.find(
                (t) =>
                  (t.id === preset.id || (t.name || '').toLowerCase() === presetNameLower) &&
                  t.active,
              );
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    togglePreset(preset);
                  }}
                  className={`min-h-[36px] rounded-lg px-2.5 py-1 text-xs font-medium transition-colors border whitespace-nowrap shrink-0 ${
                    activeMatch
                      ? 'border-purple-500 bg-purple-600/25 text-purple-200'
                      : 'border-[var(--elly-border)] bg-[var(--elly-bg)] text-[var(--elly-muted)] hover:text-[var(--elly-text)]'
                  }`}
                >
                  {activeMatch ? '✓ ' : '+ '}
                  {preset.name}
                </button>
              );
            })}
        </div>
      </div>

      {/* Configured Tags List (Editable inside each tag) */}
      {sortedTags.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[var(--elly-border)] p-4 text-center text-xs text-[var(--elly-muted)]">
          Nenhuma tag configurada ainda. Use os atalhos acima ou crie uma tag editável personalizada.
        </div>
      ) : (
        <div className="space-y-2.5">
          {sortedTags.map((tag, idx) => {
            const isEditing = editingId === tag.id;
            const safeTagName = tag.name || 'Tag sem nome';
            return (
              <div
                key={tag.id}
                className={`rounded-xl border p-3.5 transition-colors ${
                  tag.active
                    ? 'border-purple-500/40 bg-[var(--elly-surface-elevated)]'
                    : 'border-[var(--elly-border)] bg-[var(--elly-bg)] opacity-70'
                }`}
              >
                {isEditing ? (
                  <div className="space-y-3">
                    <div>
                      <label className="block text-xs font-medium text-[var(--elly-muted)] mb-1">
                        Nome da tag
                      </label>
                      <input
                        type="text"
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            e.stopPropagation();
                            saveEdit();
                          }
                        }}
                        className="w-full min-h-[40px] rounded-lg border border-[var(--elly-border)] bg-[var(--elly-bg)] px-3 text-sm text-[var(--elly-text)] focus:border-purple-500 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[var(--elly-muted)] mb-1">
                        {contextSubjectName
                          ? `Como ${contextSubjectName} age nesta tag`
                          : 'Instrução comportamental / narrativa dentro da tag'}
                      </label>
                      <textarea
                        rows={3}
                        value={editInstruction}
                        onChange={(e) => setEditInstruction(e.target.value)}
                        className="w-full rounded-lg border border-[var(--elly-border)] bg-[var(--elly-bg)] p-2.5 text-sm text-[var(--elly-text)] focus:border-purple-500 focus:outline-none"
                      />
                    </div>
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          setEditingId(null);
                        }}
                        className="inline-flex min-h-[38px] items-center gap-1 rounded-lg px-3 text-xs text-[var(--elly-muted)] hover:bg-white/5"
                      >
                        <X className="h-3.5 w-3.5" /> Cancelar
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          saveEdit();
                        }}
                        className="elly-btn-primary inline-flex min-h-[38px] items-center gap-1 rounded-lg px-3.5 text-xs font-medium"
                      >
                        <Check className="h-3.5 w-3.5" /> Salvar tag
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            toggleTagActive(tag.id);
                          }}
                          aria-pressed={tag.active}
                          className={`min-h-[28px] rounded-md px-2 py-0.5 text-xs font-semibold border transition-colors ${
                            tag.active
                              ? 'border-purple-500/60 bg-purple-600/30 text-purple-200'
                              : 'border-[var(--elly-border)] bg-transparent text-[var(--elly-muted)]'
                          }`}
                        >
                          {tag.active ? 'Ativa' : 'Pausada'}
                        </button>
                        <span className="text-sm font-semibold text-[var(--elly-text)]">
                          {safeTagName}
                        </span>
                      </div>
                      <p className="text-xs leading-relaxed text-[var(--elly-muted)]">
                        {tag.instruction || 'Sem instrução detalhada — clique em Editar para definir como agir.'}
                      </p>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        aria-label={`Mover tag ${safeTagName} para cima`}
                        disabled={idx === 0}
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          moveTag(idx, 'up');
                        }}
                        className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--elly-muted)] hover:bg-white/10 disabled:opacity-30"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Mover tag ${safeTagName} para baixo`}
                        disabled={idx === sortedTags.length - 1}
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          moveTag(idx, 'down');
                        }}
                        className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--elly-muted)] hover:bg-white/10 disabled:opacity-30"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Editar tag ${safeTagName}`}
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          startEdit(tag);
                        }}
                        className="flex h-8 items-center gap-1 rounded-lg px-2 text-xs font-medium text-purple-300 hover:bg-purple-600/20"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                        Editar
                      </button>
                      <button
                        type="button"
                        aria-label={`Excluir tag ${safeTagName}`}
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          deleteTag(tag.id);
                        }}
                        className="flex h-8 w-8 items-center justify-center rounded-lg text-rose-400 hover:bg-rose-500/15"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
