import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Copy,
  Edit3,
  History,
  Plus,
  Power,
  Save,
  Shield,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { GoldenRuleClassification, GoldenRuleItem, Story } from '../types/elly';
import {
  duplicateChatGoldenRules,
  reorderGoldenRules,
  updateGoldenRuleWithHistory,
} from '../utils/promptBuilder';

const CHAT_RULE_EXAMPLES: Array<{ group: string; items: string[] }> = [
  {
    group: 'Regras gerais do chat e controle',
    items: [
      'Quando determinado personagem não estiver na cena, ele não deve falar, agir ou ser narrado.',
      'Somente os personagens presentes na cena podem participar diretamente da interação.',
      'Quando a personagem principal controlada pela usuária estiver em cena com outras pessoas, a narrativa deve priorizar a perspectiva da personagem principal.',
      'A IA deve narrar os personagens secundários e as consequências das ações, mas não controlar a personagem da usuária.',
      'A personagem da usuária decide suas próprias falas, pensamentos, ações e decisões.',
      'Não escrever falas ou pensamentos da personagem principal sem autorização.',
      'Não fazer personagens aparecerem instantaneamente sem uma justificativa narrativa.',
      'Respeitar a personalidade, a forma de falar e as tags individuais de cada personagem.',
      'Não misturar informações de personagens diferentes.',
      'Não revelar segredos antes do momento definido na história.',
      'Não repetir apresentações ou informações já estabelecidas.',
      'Manter o tempo, o local e a continuidade da cena.',
      'Não avançar a narrativa para outra cena sem uma transição coerente.',
      'Quando houver dúvida sobre uma regra, preservar a continuidade já estabelecida e perguntar à usuária antes de contradizê-la.',
    ],
  },
  {
    group: 'Exemplos de regras de perspectiva',
    items: [
      'Quando a personagem principal estiver na cena, narre prioritariamente pelo ponto de vista dela.',
      'A narrativa deve acompanhar a personagem principal, mesmo quando outros personagens estiverem falando.',
      'Quando a personagem principal sair da cena, o narrador pode acompanhar os personagens que permanecerem.',
      'Quando a personagem principal não estiver presente, não narrar pensamentos privados dela.',
      'Descrever apenas o que o narrador ou os personagens presentes poderiam saber.',
    ],
  },
  {
    group: 'Exemplos de regras de presença',
    items: [
      'Manter controle rigoroso de quais personagens estão presentes e quais estão ausentes na cena.',
      'Descrever apenas quem pode ouvir a conversa ou saber determinada informação naquele ambiente.',
      'Nenhum personagem ausente pode aparecer ou ouvir o diálogo sem ser chamado ou introduzido na cena.',
      'Quando a personagem principal não estiver na cena, apenas os personagens presentes podem narrar/agir.',
    ],
  },
];

const STORY_RULE_EXAMPLES: Array<{ group: string; items: string[] }> = [
  {
    group: 'Exemplos de regras do casal',
    items: [
      'O casal nunca quebra a promessa que fez no início da história.',
      'Eles sempre conversam depois de uma discussão importante.',
      'Nenhum dos dois abandona o outro em uma situação de perigo.',
      'O relacionamento entre eles deve evoluir gradualmente.',
      'A confiança entre os dois é construída por acontecimentos, não aparece instantaneamente.',
      'Um personagem não perdoa imediatamente uma traição; o perdão exige desenvolvimento narrativo.',
      'Eles não podem se separar definitivamente sem que a usuária autorize.',
      'Os sentimentos e limites estabelecidos para o casal devem ser respeitados em todas as cenas.',
      'Nenhum personagem externo pode alterar automaticamente a relação do casal.',
      'As regras do relacionamento só podem mudar quando a usuária editar as Regras de Ouro da História.',
    ],
  },
  {
    group: 'Leis do universo, segredos e enredo',
    items: [
      'Eventos já ocorridos na história nunca podem ser contraditos sem autorização explícita.',
      'Segredos definidos para os personagens devem permanecer protegidos até o momento certo da trama.',
      'Respeitar as regras de poder, sociedade, tecnologia ou magia estabelecidas desde o início.',
      'Toda ação importante gera consequências coerentes e permanentes nas relações e no mundo.',
    ],
  },
];

const CLASSIFICATION_OPTIONS: Array<{
  id: GoldenRuleClassification;
  label: string;
  badgeClass: string;
}> = [
  {
    id: 'obrigatoria',
    label: 'Regra obrigatória',
    badgeClass: 'border-rose-500/50 bg-rose-500/15 text-rose-200',
  },
  {
    id: 'prioritaria',
    label: 'Regra prioritária',
    badgeClass: 'border-purple-500/50 bg-purple-600/20 text-purple-200',
  },
  {
    id: 'flexivel',
    label: 'Regra flexível',
    badgeClass: 'border-sky-500/40 bg-sky-500/15 text-sky-200',
  },
  {
    id: 'temporaria',
    label: 'Regra temporária',
    badgeClass: 'border-amber-500/40 bg-amber-500/15 text-amber-200',
  },
  {
    id: 'desativada',
    label: 'Regra desativada',
    badgeClass: 'border-zinc-600/50 bg-zinc-800/40 text-zinc-400',
  },
];

interface GoldenRulesPanelProps {
  currentStoryId?: string;
  characters?: Story['characters'];
  chatRules: GoldenRuleItem[];
  storyRules: GoldenRuleItem[];
  allStories?: Story[];
  onChangeChatRules: (next: GoldenRuleItem[]) => Promise<void> | void;
  onChangeStoryRules: (next: GoldenRuleItem[]) => Promise<void> | void;
  onDuplicateChatRulesToStory?: (targetStoryId: string, duplicated: GoldenRuleItem[]) => Promise<void>;
  onToast?: (msg: string) => void;
}

export const GoldenRulesPanel: React.FC<GoldenRulesPanelProps> = ({
  currentStoryId,
  characters = [],
  chatRules,
  storyRules,
  allStories = [],
  onChangeChatRules,
  onChangeStoryRules,
  onDuplicateChatRulesToStory,
  onToast,
}) => {
  const [activeTab, setActiveTab] = useState<'chat' | 'story'>('chat');
  const [newRuleText, setNewRuleText] = useState('');
  const [newRuleClass, setNewRuleClass] = useState<GoldenRuleClassification>('prioritaria');
  const [showExamples, setShowExamples] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState('');
  const [editingClass, setEditingClass] = useState<GoldenRuleClassification>('prioritaria');
  const [newRuleCharacterIds, setNewRuleCharacterIds] = useState<string[]>([]);
  const [editingCharacterIds, setEditingCharacterIds] = useState<string[]>([]);
  const [expandedHistoryId, setExpandedHistoryId] = useState<string | null>(null);
  const rulesRef = useRef<GoldenRuleItem[]>([]);
  const rulesRefTab = useRef<'chat' | 'story' | null>(null);

  // Explicit duplication state
  const [dupTargetId, setDupTargetId] = useState('');
  const [dupConfirming, setDupConfirming] = useState(false);

  const isChat = activeTab === 'chat';
  const rules = isChat ? chatRules : storyRules;
  if (rulesRefTab.current !== activeTab) {
    rulesRef.current = rules;
    rulesRefTab.current = activeTab;
  }
  const setRules = isChat ? onChangeChatRules : onChangeStoryRules;
  const commitRules = async (next: GoldenRuleItem[]) => {
    rulesRef.current = next;
    await setRules(next);
  };

  const activeChatCount = useMemo(
    () => chatRules.filter((r) => r.active && r.classification !== 'desativada').length,
    [chatRules],
  );
  const activeStoryCount = useMemo(
    () => storyRules.filter((r) => r.active && r.classification !== 'desativada').length,
    [storyRules],
  );

  const duplicableTargets = useMemo(
    () => allStories.filter((s) => s.id !== currentStoryId && !s.archived),
    [allStories, currentStoryId],
  );

  const handleAddRule = async (textOverride?: string) => {
    const clean = (textOverride ?? newRuleText).trim();
    if (!clean) return;
    const now = Date.now();
    const effectiveClass: GoldenRuleClassification =
      textOverride !== undefined ? (isChat ? 'prioritaria' : 'obrigatoria') : newRuleClass;
    const item: GoldenRuleItem = {
      id: `rule-${activeTab}-${now}-${Math.random().toString(36).slice(2, 6)}`,
      scope: activeTab,
      text: clean,
      classification: effectiveClass,
      active: effectiveClass !== 'desativada',
      order: rules.length,
      characterIds: newRuleCharacterIds,
      history: [],
      createdAt: now,
      updatedAt: now,
    };
    await commitRules([...(rulesRef.current), item]);
    if (textOverride === undefined) {
      setNewRuleText('');
      setNewRuleCharacterIds([]);
    }
    onToast?.(
      isChat
        ? 'Regra adicionada às Regras de Ouro do Chat.'
        : 'Regra adicionada às Regras de Ouro da História.',
    );
  };

  const handleSaveEdit = async (ruleId: string) => {
    if (!editingText.trim()) return;
    const updated = updateGoldenRuleWithHistory(rulesRef.current, ruleId, {
      text: editingText.trim(),
      classification: editingClass,
    });
    await commitRules(updated.map((rule) =>
      rule.id === ruleId ? { ...rule, characterIds: editingCharacterIds } : rule,
    ));
    setEditingId(null);
    setEditingText('');
    setEditingCharacterIds([]);
    onToast?.('Regra atualizada com histórico de versão salvo.');
  };

  const handleExplicitSaveButton = async () => {
    await commitRules([...rulesRef.current]);
    onToast?.(
      isChat
        ? 'Regras de Ouro do Chat salvas e ativas para todas as mensagens.'
        : 'Regras de Ouro da História salvas com persistência isolada.',
    );
  };

  const handleConfirmDuplicate = async () => {
    if (!dupTargetId || !onDuplicateChatRulesToStory || chatRules.length === 0) return;
    const cloned = duplicateChatGoldenRules(chatRules);
    await onDuplicateChatRulesToStory(dupTargetId, cloned);
    setDupConfirming(false);
    setDupTargetId('');
    onToast?.('Regras de Ouro do Chat duplicadas para o chat selecionado.');
  };

  return (
    <div className="space-y-4">
      {/* Top Tabs + Active Rule Counters */}
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => {
            setActiveTab('chat');
            setNewRuleClass('prioritaria');
            setEditingId(null);
          }}
          className={`rounded-xl border p-3 text-left transition-colors ${
            isChat
              ? 'border-purple-500 bg-purple-600/20 text-white'
              : 'border-[var(--elly-border)] bg-[var(--elly-bg)] text-[var(--elly-muted)]'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold">Regras de Ouro do Chat</span>
            <span className="rounded-md bg-purple-600/30 px-1.5 py-0.5 font-mono-tabular text-[10px] text-purple-200">
              {activeChatCount} ativa(s)
            </span>
          </div>
          <p className="text-[11px] opacity-80 mt-0.5">
            Controla como a IA narra, perspectiva e presença
          </p>
        </button>

        <button
          type="button"
          onClick={() => {
            setActiveTab('story');
            setNewRuleClass('obrigatoria');
            setEditingId(null);
          }}
          className={`rounded-xl border p-3 text-left transition-colors ${
            !isChat
              ? 'border-amber-500/70 bg-amber-500/15 text-white'
              : 'border-[var(--elly-border)] bg-[var(--elly-bg)] text-[var(--elly-muted)]'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold">Regras de Ouro da História</span>
            <span className="rounded-md bg-amber-500/25 px-1.5 py-0.5 font-mono-tabular text-[10px] text-amber-200">
              {activeStoryCount} ativa(s)
            </span>
          </div>
          <p className="text-[11px] opacity-80 mt-0.5">
            Leis permanentes do universo, casal e enredo
          </p>
        </button>
      </div>

      {/* Comparison Table (Section 3 of Spec) */}
      <details className="rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] p-3 text-xs">
        <summary className="cursor-pointer font-semibold text-purple-300 flex items-center gap-1.5">
          <Shield className="h-3.5 w-3.5" />
          Diferença entre os dois tipos de regra
        </summary>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left border-collapse text-[11px]">
            <thead>
              <tr className="border-b border-[var(--elly-border)] text-[var(--elly-muted)]">
                <th className="py-1.5 pr-3">Tipo</th>
                <th className="py-1.5 pr-3">Finalidade</th>
                <th className="py-1.5">Exemplo</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--elly-border)]/60 text-[var(--elly-text)]">
              <tr>
                <td className="py-2 pr-3 font-semibold text-purple-200">Regra de Ouro do Chat</td>
                <td className="py-2 pr-3">Controla como a IA narra</td>
                <td className="py-2">“Não escreva ações da personagem controlada pela usuária.”</td>
              </tr>
              <tr>
                <td className="py-2 pr-3 font-semibold text-amber-200">Regra de Ouro da História</td>
                <td className="py-2 pr-3">Controla o que é verdade no universo</td>
                <td className="py-2">“O casal não quebra a promessa feita no início.”</td>
              </tr>
            </tbody>
          </table>
        </div>
      </details>

      {/* Add New Rule Box */}
      <div className="elly-surface-alt rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="text-xs font-semibold text-[var(--elly-text)]">
            {isChat ? 'Nova Regra de Ouro do Chat' : 'Nova Regra de Ouro da História'}
          </label>
          <button
            type="button"
            onClick={() => setShowExamples((v) => !v)}
            className="inline-flex items-center gap-1 rounded-lg border border-purple-500/35 bg-purple-600/15 px-2.5 py-1 text-[11px] font-medium text-purple-200 hover:bg-purple-600/25"
          >
            <Sparkles className="h-3 w-3" />
            {showExamples ? 'Ocultar exemplos prontos' : 'Ver exemplos de regras prontas'}
          </button>
        </div>

        <textarea
          rows={3}
          value={newRuleText}
          onChange={(e) => setNewRuleText(e.target.value)}
          placeholder={
            isChat
              ? 'Escreva aqui as regras permanentes que a ELLY.ia deve seguir neste chat.'
              : 'Escreva aqui as regras permanentes que existem nesta história e que não podem ser quebradas.'
          }
          className="w-full rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] p-3 text-sm text-[var(--elly-text)] focus:border-purple-500 focus:outline-none"
        />

        {characters.length > 0 && (
          <div className="space-y-1.5">
            <span className="text-[11px] text-[var(--elly-muted)]">
              Personagens vinculados (opcional; sem seleção = regra geral)
            </span>
            <div className="flex flex-wrap gap-1.5">
              {characters.map((character) => {
                const selected = newRuleCharacterIds.includes(character.id);
                return (
                  <button
                    key={character.id}
                    type="button"
                    onClick={() =>
                      setNewRuleCharacterIds((ids) =>
                        selected ? ids.filter((id) => id !== character.id) : [...ids, character.id],
                      )
                    }
                    className={`rounded-lg border px-2 py-1 text-[11px] ${
                      selected
                        ? 'border-purple-400 bg-purple-600/25 text-purple-100'
                        : 'border-[var(--elly-border)] text-[var(--elly-muted)]'
                    }`}
                  >
                    {character.name}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2">
          <select
            value={newRuleClass}
            onChange={(e) => setNewRuleClass(e.target.value as GoldenRuleClassification)}
            className="min-h-[38px] rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] px-3 text-xs text-[var(--elly-text)]"
          >
            {CLASSIFICATION_OPTIONS.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label}
              </option>
            ))}
          </select>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={!newRuleText.trim()}
              onClick={() => handleAddRule()}
              className="elly-btn-primary inline-flex min-h-[38px] items-center gap-1.5 rounded-xl px-4 text-xs font-semibold disabled:opacity-40"
            >
              <Plus className="h-3.5 w-3.5" />
              Adicionar regra
            </button>
            <button
              type="button"
              onClick={handleExplicitSaveButton}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-purple-500/40 bg-purple-600/15 px-3 text-xs font-semibold text-purple-200 hover:bg-purple-600/25"
            >
              <Save className="h-3.5 w-3.5" />
              {isChat ? 'Salvar regras do chat' : 'Salvar regras da história'}
            </button>
          </div>
        </div>

        {showExamples && (
          <div className="space-y-3 pt-2 border-t border-[var(--elly-border)] max-h-64 overflow-y-auto pr-1">
            {(isChat ? CHAT_RULE_EXAMPLES : STORY_RULE_EXAMPLES).map((grp) => (
              <div key={grp.group} className="space-y-1.5">
                <p className="text-[11px] font-semibold text-purple-300">{grp.group}</p>
                <div className="flex flex-wrap gap-1.5">
                  {grp.items.map((exampleText) => (
                    <button
                      key={exampleText}
                      type="button"
                      onClick={() => handleAddRule(exampleText)}
                      className="rounded-lg border border-[var(--elly-border)] bg-[var(--elly-bg)] px-2.5 py-1.5 text-left text-[11px] text-[var(--elly-text)] hover:border-purple-500/50"
                    >
                      + {exampleText}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Rules List */}
      {rules.length === 0 ? (
        <p className="text-xs text-[var(--elly-muted)] text-center py-4">
          {isChat
            ? 'Nenhuma Regra de Ouro do Chat configurada ainda. Adicione uma regra acima ou escolha um exemplo pronto.'
            : 'Nenhuma Regra de Ouro da História configurada ainda. Adicione leis permanentes do universo ou do casal acima.'}
        </p>
      ) : (
        <div className="space-y-2.5">
          {rules.map((rule, idx) => {
            const clsMeta =
              CLASSIFICATION_OPTIONS.find((c) => c.id === rule.classification) ||
              CLASSIFICATION_OPTIONS[1];
            const isEditing = editingId === rule.id;
            const historyCount = rule.history?.length || 0;

            return (
              <div
                key={rule.id}
                className={`rounded-xl border p-3.5 space-y-2 ${
                  rule.active && rule.classification !== 'desativada'
                    ? 'border-[var(--elly-border)] bg-[var(--elly-bg)]'
                    : 'border-[var(--elly-border)]/50 bg-[var(--elly-bg)]/40 opacity-70'
                }`}
              >
                {isEditing ? (
                  <div className="space-y-2.5">
                    <textarea
                      rows={3}
                      value={editingText}
                      onChange={(e) => setEditingText(e.target.value)}
                      className="w-full rounded-lg border border-purple-500/50 bg-[var(--elly-surface)] p-2.5 text-xs text-[var(--elly-text)] focus:outline-none"
                    />
                    {characters.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {characters.map((character) => {
                          const selected = editingCharacterIds.includes(character.id);
                          return (
                            <button
                              key={character.id}
                              type="button"
                              onClick={() =>
                                setEditingCharacterIds((ids) =>
                                  selected ? ids.filter((id) => id !== character.id) : [...ids, character.id],
                                )
                              }
                              className={`rounded-lg border px-2 py-1 text-[11px] ${
                                selected ? 'border-purple-400 bg-purple-600/25 text-purple-100' : 'border-[var(--elly-border)] text-[var(--elly-muted)]'
                              }`}
                            >
                              {character.name}
                            </button>
                          );
                        })}
                      </div>
                    )}
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <select
                        value={editingClass}
                        onChange={(e) =>
                          setEditingClass(e.target.value as GoldenRuleClassification)
                        }
                        className="min-h-[34px] rounded-lg border border-[var(--elly-border)] bg-[var(--elly-surface)] px-2.5 text-xs text-[var(--elly-text)]"
                      >
                        {CLASSIFICATION_OPTIONS.map((opt) => (
                          <option key={opt.id} value={opt.id}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          className="min-h-[34px] rounded-lg px-3 text-xs text-[var(--elly-muted)]"
                        >
                          Cancelar
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSaveEdit(rule.id)}
                          className="elly-btn-primary inline-flex min-h-[34px] items-center gap-1 rounded-lg px-3 text-xs font-semibold"
                        >
                          <Check className="h-3.5 w-3.5" />
                          Salvar edição
                        </button>
                      </div>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="space-y-1 flex-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono-tabular text-[10px] text-[var(--elly-muted)]">
                            #{idx + 1}
                          </span>
                          <span
                            className={`rounded-md border px-2 py-0.5 text-[10px] font-medium ${clsMeta.badgeClass}`}
                          >
                            {clsMeta.label}
                          </span>
                          <span className="text-[10px] text-[var(--elly-muted)]">
                            {rule.active && rule.classification !== 'desativada' ? 'Ativa' : 'Desativada'}
                          </span>
                        </div>
                        <p className="text-xs leading-relaxed text-[var(--elly-text)]">{rule.text}</p>
                        {rule.characterIds && rule.characterIds.length > 0 && (
                          <div className="flex flex-wrap gap-1 pt-1">
                            {rule.characterIds.map((characterId) => {
                              const character = characters.find((item) => item.id === characterId);
                              return character ? (
                                <span key={character.id} className="rounded-md border border-purple-500/30 bg-purple-600/15 px-1.5 py-0.5 text-[10px] text-purple-200">
                                  {character.name}
                                </span>
                              ) : null;
                            })}
                          </div>
                        )}
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          aria-label="Mover regra para cima"
                          disabled={idx === 0}
                          onClick={() => void commitRules(reorderGoldenRules(rulesRef.current, idx, 'up'))}
                          className="rounded-lg p-1.5 text-[var(--elly-muted)] hover:bg-white/10 disabled:opacity-30"
                        >
                          <ArrowUp className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          aria-label="Mover regra para baixo"
                          disabled={idx === rules.length - 1}
                          onClick={() => void commitRules(reorderGoldenRules(rulesRef.current, idx, 'down'))}
                          className="rounded-lg p-1.5 text-[var(--elly-muted)] hover:bg-white/10 disabled:opacity-30"
                        >
                          <ArrowDown className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          aria-label={rule.active ? 'Desativar regra' : 'Ativar regra'}
                          onClick={() =>
                            void commitRules(
                              rulesRef.current.map((r) =>
                                r.id === rule.id
                                  ? {
                                      ...r,
                                      active: !r.active,
                                      classification:
                                        !r.active && r.classification === 'desativada'
                                          ? 'flexivel'
                                          : r.classification,
                                      updatedAt: Date.now(),
                                    }
                                  : r,
                              ),
                            )
                          }
                          className={`rounded-lg p-1.5 ${
                            rule.active
                              ? 'text-emerald-300 hover:bg-emerald-500/15'
                              : 'text-zinc-400 hover:bg-white/10'
                          }`}
                        >
                          <Power className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          aria-label="Editar regra"
                          onClick={() => {
                            setEditingId(rule.id);
                            setEditingText(rule.text);
                            setEditingClass(rule.classification);
                            setEditingCharacterIds(rule.characterIds || []);
                          }}
                          className="rounded-lg p-1.5 text-purple-300 hover:bg-purple-500/15"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          aria-label="Excluir regra"
                          onClick={() => void commitRules(rulesRef.current.filter((r) => r.id !== rule.id))}
                          className="rounded-lg p-1.5 text-rose-400 hover:bg-rose-500/15"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-[var(--elly-muted)] pt-1">
                      <span>
                        Criada em {new Date(rule.createdAt).toLocaleDateString('pt-BR')} · Alterada em{' '}
                        {new Date(rule.updatedAt).toLocaleString('pt-BR')}
                      </span>
                      {historyCount > 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedHistoryId((curr) => (curr === rule.id ? null : rule.id))
                          }
                          className="inline-flex items-center gap-1 text-purple-300 hover:underline"
                        >
                          <History className="h-3 w-3" />
                          Histórico de versões ({historyCount})
                        </button>
                      )}
                    </div>

                    {expandedHistoryId === rule.id && rule.history && rule.history.length > 0 && (
                      <div className="mt-2 rounded-lg border border-[var(--elly-border)] bg-[var(--elly-surface)]/70 p-2.5 space-y-1.5">
                        <p className="text-[10px] font-semibold text-purple-200">
                          Versões anteriores preservadas:
                        </p>
                        {rule.history.map((h, hIdx) => (
                          <div key={hIdx} className="text-[11px] text-[var(--elly-muted)]">
                            <span className="text-[10px] text-purple-300">
                              {new Date(h.editedAt).toLocaleString('pt-BR')} ({h.classification}):
                            </span>{' '}
                            {h.text}
                          </div>
                        ))}
                      </div>
                    )}
                  </>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Explicit Duplication ONLY for Chat Golden Rules (never automatic) */}
      {isChat && onDuplicateChatRulesToStory && duplicableTargets.length > 0 && chatRules.length > 0 && (
        <div className="rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] p-3.5 space-y-2.5">
          <p className="text-xs font-semibold text-[var(--elly-text)] flex items-center gap-1.5">
            <Copy className="h-3.5 w-3.5 text-purple-300" />
            Duplicar Regras de Ouro do Chat para outro chat (ação explícita)
          </p>
          <p className="text-[11px] text-[var(--elly-muted)]">
            As Regras de Ouro da História permanecem isoladas. Somente as Regras de Ouro do Chat selecionadas abaixo serão copiadas quando você confirmar.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={dupTargetId}
              onChange={(e) => {
                setDupTargetId(e.target.value);
                setDupConfirming(false);
              }}
              className="flex-1 min-h-[38px] rounded-xl border border-[var(--elly-border)] bg-[var(--elly-surface)] px-3 text-xs text-[var(--elly-text)]"
            >
              <option value="">Escolha o chat de destino...</option>
              {duplicableTargets.map((st) => (
                <option key={st.id} value={st.id}>
                  {st.title} ({st.writingMode})
                </option>
              ))}
            </select>
            {!dupConfirming ? (
              <button
                type="button"
                disabled={!dupTargetId}
                onClick={() => setDupConfirming(true)}
                className="min-h-[38px] rounded-xl border border-purple-500/40 bg-purple-600/20 px-3 text-xs font-semibold text-purple-200 disabled:opacity-40"
              >
                Duplicar regras do chat
              </button>
            ) : (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleConfirmDuplicate}
                  className="elly-btn-primary min-h-[38px] rounded-xl px-3 text-xs font-semibold"
                >
                  Confirmar duplicação
                </button>
                <button
                  type="button"
                  onClick={() => setDupConfirming(false)}
                  className="min-h-[38px] rounded-xl border border-[var(--elly-border)] px-3 text-xs text-[var(--elly-muted)]"
                >
                  Cancelar
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
