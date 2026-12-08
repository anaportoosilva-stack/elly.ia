import React, { useRef, useState } from 'react';
import { ArrowLeft, FileUp, Paperclip, Save, Star, Trash2, X } from 'lucide-react';
import {
  CHARACTER_COLOR_PALETTE,
  DEFAULT_CHARACTER_TAG_TEMPLATES,
} from '../data/presets';
import { Character } from '../types/elly';
import { readFilesAsAttachments } from '../utils/fileAttachments';
import { importedFieldEntries, ImportedCharacterFields, parseCharacterFile } from '../utils/characterImport';
import { TagManager } from './TagManager';

interface CharacterEditorModalProps {
  initialCharacter?: Character;
  titleLabel?: string;
  onSave: (character: Character) => void | Promise<void>;
  onCancel: () => void;
}

export function createEmptyCharacter(): Character {
  return {
    id: `char-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: '',
    age: '',
    universe: '',
    category: 'OC',
    favorite: false,
    nickname: '',
    characteristics: '',
    personality: '',
    physicalDescription: '',
    behaviors: '',
    modeOfActing: '',
    modeOfDressing: '',
    routineAndHabits: '',
    history: '',
    abilities: '',
    limits: '',
    relationships: '',
    secrets: '',
    speechStyle: '',
    likes: '',
    dislikes: '',
    additionalInfo: '',
    relevantConditions: '',
    vicesAndHabits: '',
    objectivesAndMotivations: '',
    workAndCareer: '',
    wealthAndAssets: '',
    customPrompt: '',
    exclusiveInstructions: '',
    color: CHARACTER_COLOR_PALETTE[0],
    tags: [],
    attachments: [],
    controlMode: 'ai',
    narrativeRole: 'main',
    updatedAt: Date.now(),
  };
}

export const CharacterEditorModal: React.FC<CharacterEditorModalProps> = ({
  initialCharacter,
  titleLabel,
  onSave,
  onCancel,
}) => {
  const [char, setChar] = useState<Character>(() => {
    if (!initialCharacter) return createEmptyCharacter();
    return {
      ...createEmptyCharacter(),
      ...initialCharacter,
      color: initialCharacter.color || CHARACTER_COLOR_PALETTE[0],
      tags: Array.isArray(initialCharacter.tags) ? initialCharacter.tags : [],
      attachments: Array.isArray(initialCharacter.attachments) ? initialCharacter.attachments : [],
      controlMode: initialCharacter.controlMode || 'ai',
      narrativeRole:
        initialCharacter.narrativeRole ||
        (initialCharacter.controlMode === 'user'
          ? 'user'
          : initialCharacter.isSecondary
            ? 'secondary'
            : 'main'),
    };
  });
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const importInputRef = useRef<HTMLInputElement>(null);
  const [importPreview, setImportPreview] = useState<{
    fields: ImportedCharacterFields;
    unmappedText: string;
    attachment: Character['attachments'][number];
  } | null>(null);
  const [importError, setImportError] = useState('');
  const [preserveExisting, setPreserveExisting] = useState(true);

  const update = <K extends keyof Character>(key: K, value: Character[K]) => {
    setChar((prev) => ({ ...prev, [key]: value }));
  };

  const handleFiles = async (files: FileList | null) => {
    const attached = await readFilesAsAttachments(files);
    if (attached.length > 0) {
      update('attachments', [...(char.attachments || []), ...attached]);
    }
  };

  const handleCharacterImport = async (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    setImportError('');
    try {
      if (!/\.(txt|md|markdown)$/i.test(file.name)) {
        throw new Error('Escolha um arquivo .txt ou .md para importar a ficha.');
      }
      const [attachment] = await readFilesAsAttachments([file]);
      const text = attachment?.textContent || '';
      if (!text.trim()) throw new Error('Não foi possível ler texto desse arquivo.');
      const parsed = parseCharacterFile(text);
      if (importedFieldEntries(parsed.fields).length === 0) {
        throw new Error('Não encontrei campos reconhecíveis. Use títulos como Nome, Personalidade, História ou Relações.');
      }
      setImportPreview({ fields: parsed.fields, unmappedText: parsed.unmappedText, attachment });
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Não foi possível importar a ficha.');
    } finally {
      if (importInputRef.current) importInputRef.current.value = '';
    }
  };

  const applyCharacterImport = () => {
    if (!importPreview) return;
    setChar((prev) => {
      const next = { ...prev } as Character;
      for (const [key, value] of importedFieldEntries(importPreview.fields)) {
        const current = String(next[key as keyof Character] || '');
        if (!preserveExisting || !current.trim()) {
          (next as unknown as Record<string, unknown>)[key] = value;
        }
      }
      if (importPreview.unmappedText) {
        next.additionalInfo = [
          next.additionalInfo?.trim(),
          `Informações preservadas do arquivo ${importPreview.attachment.name}:\n${importPreview.unmappedText}`,
        ].filter(Boolean).join('\n\n');
      }
      next.attachments = [...(next.attachments || []), importPreview.attachment];
      return next;
    });
    setImportPreview(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!char.name.trim()) {
      setError('Informe o nome do personagem.');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      const resolvedControlMode: 'ai' | 'user' =
        char.narrativeRole === 'user' ? 'user' : char.controlMode || 'ai';
      const resolvedRole =
        resolvedControlMode === 'user' ? 'user' : char.narrativeRole || 'main';
      await onSave({
        ...char,
        name: char.name.trim(),
        color: char.color || CHARACTER_COLOR_PALETTE[0],
        tags: Array.isArray(char.tags) ? char.tags : [],
        attachments: Array.isArray(char.attachments) ? char.attachments : [],
        controlMode: resolvedControlMode,
        narrativeRole: resolvedRole,
        isSecondary: resolvedRole === 'secondary',
        narratorPriority:
          resolvedRole === 'main' && char.narratorPriority && char.narratorPriority > 0
            ? Math.floor(char.narratorPriority)
            : undefined,
        updatedAt: Date.now(),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao salvar personagem.');
    } finally {
      setSubmitting(false);
    }
  };

  const textareaFields: Array<{
    key: keyof Character;
    label: string;
    placeholder: string;
    rows?: number;
  }> = [
    { key: 'characteristics', label: 'Características principais', placeholder: 'O que define esse personagem em poucas linhas' },
    { key: 'personality', label: 'Personalidade', placeholder: 'Traços psicológicos, contradições e temperamento' },
    { key: 'physicalDescription', label: 'Descrição física', placeholder: 'Aparência, vestimenta, postura e detalhes marcantes' },
    { key: 'behaviors', label: 'Comportamentos e maneirismos', placeholder: 'Gestos recorrentes, tiques e reações corporais' },
    { key: 'modeOfActing', label: 'Modo de agir', placeholder: 'Comportamento cotidiano, tratamento das pessoas, reações emocionais, gestos, linguagem corporal, conflitos, diferenças entre público e privado e hábitos.', rows: 5 },
    { key: 'modeOfDressing', label: 'Modo de se vestir', placeholder: 'Estilo predominante, roupas para trabalho, lazer e eventos, cores, tecidos, acessórios, calçados, peças que evita e adaptação ao ambiente.', rows: 5 },
    { key: 'routineAndHabits', label: 'Rotina e hábitos', placeholder: 'Rotina diária e semanal, sono, refeições, trabalho ou estudos, hobbies, vida social, tarefas, manias, hábitos secretos e lugares frequentados. Descreva também compromissos recorrentes e diferenças entre dias úteis e folgas.', rows: 6 },
    { key: 'history', label: 'História e passado', placeholder: 'Origem, traumas, memórias e acontecimentos decisivos' },
    { key: 'workAndCareer', label: 'Trabalho e carreira', placeholder: 'Profissão, cargo, empresa, rotina profissional, conquistas ou ambições na carreira' },
    { key: 'wealthAndAssets', label: 'Riqueza e patrimônio', placeholder: 'Situação financeira, fortuna, imóveis, veículos, empresas, herança ou estilo de vida' },
    { key: 'relevantConditions', label: 'Condições relevantes (quando aplicável)', placeholder: 'Ex: ansiedade, insônia, fobia, condição médica...' },
    { key: 'vicesAndHabits', label: 'Vícios e hábitos', placeholder: 'Rotinas, compulsões ou vícios' },
    { key: 'abilities', label: 'Habilidades e poderes', placeholder: 'O que sabe fazer, talentos especiais ou domínio técnico' },
    { key: 'limits', label: 'Limites, barreiras e fraquezas', placeholder: 'Fraquezas físicas ou emocionais, bloqueios morais e o que nunca faria' },
    { key: 'relationships', label: 'Relações com os demais', placeholder: 'Aliados, rivais, família e vínculos afetivos' },
    { key: 'secrets', label: 'Segredos', placeholder: 'O que esconde dos outros personagens' },
    { key: 'objectivesAndMotivations', label: 'Objetivos e motivações', placeholder: 'O que busca alcançar a curto e longo prazo' },
    { key: 'speechStyle', label: 'Forma de falar e maneirismos verbais', placeholder: 'Ritmo, gírias, formalidade, silêncios' },
    { key: 'likes', label: 'Gostos', placeholder: 'Coisas, lugares e sensações que aprecia' },
    { key: 'dislikes', label: 'Aversões', placeholder: 'O que evita ou detesta' },
    { key: 'additionalInfo', label: 'Informações adicionais e contradições internas', placeholder: 'Detalhes extras de mundo, dilemas íntimos ou notas livres da ficha' },
    { key: 'customPrompt', label: 'Prompt personalizado do personagem', placeholder: 'Diretriz de interpretação específica' },
    { key: 'exclusiveInstructions', label: 'Instruções exclusivas do personagem', placeholder: 'Regras fixas de atuação para a IA seguir sempre sobre este personagem', rows: 4 },
  ];

  const safeColor = char.color || CHARACTER_COLOR_PALETTE[0];
  const effectiveRole =
    char.controlMode === 'user' ? 'user' : char.narrativeRole || (char.isSecondary ? 'secondary' : 'main');

  return (
    <div className="fixed inset-0 z-[60] overflow-y-auto overscroll-contain bg-[var(--elly-bg)]/95 backdrop-blur-md pt-safe pb-safe">
      <div className="mx-auto max-w-3xl px-4 pt-[max(1.5rem,env(safe-area-inset-top))] pb-[calc(6rem+env(safe-area-inset-bottom))]">
        <div className="sticky top-0 z-30 -mx-4 mb-6 flex items-center justify-between gap-4 bg-[var(--elly-bg)]/95 px-4 py-2 backdrop-blur-md">
          <button
            type="button"
            onClick={onCancel}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium text-[var(--elly-muted)] hover:text-[var(--elly-text)] hover:bg-white/5"
          >
            <ArrowLeft className="h-4 w-4" />
            Voltar
          </button>
          <button
            type="button"
            onClick={() => update('favorite', !char.favorite)}
            className={`inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium transition-colors ${
              char.favorite
                ? 'border-amber-400/50 bg-amber-500/15 text-amber-300'
                : 'border-[var(--elly-border)] text-[var(--elly-muted)]'
            }`}
          >
            <Star className={`h-4 w-4 ${char.favorite ? 'fill-amber-400 text-amber-400' : ''}`} />
            {char.favorite ? 'Favorito' : 'Favoritar'}
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-6">
          <div>
            <h2 className="font-editorial text-3xl font-semibold text-[var(--elly-text)]">
              {titleLabel || (initialCharacter ? `Editar ${char.name || 'personagem'}` : 'Novo personagem')}
            </h2>
            <p className="mt-1 text-xs text-[var(--elly-muted)]">
              Só o nome é obrigatório — todo o resto cresce com a história e fica salvo no contexto da IA.
            </p>
          </div>

          {error && (
            <div role="alert" className="rounded-xl border border-rose-500/40 bg-rose-950/30 p-3 text-xs text-rose-200">
              {error}
            </div>
          )}

          <div className="elly-card rounded-2xl p-5 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-[var(--elly-muted)] mb-1">
                  Nome do personagem *
                </label>
                <input
                  type="text"
                  required
                  value={char.name}
                  onChange={(e) => update('name', e.target.value)}
                  placeholder="Ex: Luna Vex"
                  className="w-full min-h-[44px] rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] px-3 text-sm text-[var(--elly-text)] focus:border-purple-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--elly-muted)] mb-1">
                  Apelido
                </label>
                <input
                  type="text"
                  value={char.nickname}
                  onChange={(e) => update('nickname', e.target.value)}
                  placeholder="Como é chamado(a) em diálogos"
                  className="w-full min-h-[44px] rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] px-3 text-sm text-[var(--elly-text)] focus:border-purple-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--elly-muted)] mb-1">
                  Idade
                </label>
                <input
                  type="text"
                  value={char.age}
                  onChange={(e) => update('age', e.target.value)}
                  placeholder="17, 26, 300 anos, desconhecida..."
                  className="w-full min-h-[44px] rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] px-3 text-sm text-[var(--elly-text)] focus:border-purple-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--elly-muted)] mb-1">
                  Universo / Fandom
                </label>
                <input
                  type="text"
                  value={char.universe}
                  onChange={(e) => update('universe', e.target.value)}
                  placeholder="OC, BNHA, TWD, Original..."
                  className="w-full min-h-[44px] rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] px-3 text-sm text-[var(--elly-text)] focus:border-purple-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--elly-muted)] mb-1">
                  Categoria
                </label>
                <select
                  value={char.category}
                  onChange={(e) => update('category', e.target.value as 'OC' | 'Fandom')}
                  className="w-full min-h-[44px] rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] px-3 text-sm text-[var(--elly-text)] focus:border-purple-500 focus:outline-none"
                >
                  <option value="OC">Personagem original (OC)</option>
                  <option value="Fandom">Personagem de Fandom</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--elly-muted)] mb-1">
                  Avatar (URL ou caminho opcional)
                </label>
                <input
                  type="text"
                  value={char.avatar || ''}
                  onChange={(e) => update('avatar', e.target.value)}
                  placeholder="https://... ou /assets/..."
                  className="w-full min-h-[44px] rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] px-3 text-sm text-[var(--elly-text)] focus:border-purple-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--elly-muted)] mb-1">
                  Quem controla este personagem nas histórias?
                </label>
                <select
                  value={char.controlMode || 'ai'}
                  onChange={(e) => {
                    const nextControl = e.target.value as 'ai' | 'user';
                    setChar((prev) => ({
                      ...prev,
                      controlMode: nextControl,
                      narrativeRole:
                        nextControl === 'user'
                          ? 'user'
                          : prev.narrativeRole === 'user'
                            ? 'main'
                            : prev.narrativeRole || 'main',
                      isSecondary: nextControl === 'user' ? false : prev.narrativeRole === 'secondary',
                    }));
                  }}
                  className="w-full min-h-[44px] rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] px-3 text-sm text-[var(--elly-text)] focus:border-purple-500 focus:outline-none"
                >
                  <option value="ai">Controlado pela IA (interpreta falas e ações)</option>
                  <option value="user">Controlado pelo usuário (IA nunca controla)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--elly-muted)] mb-1">
                  Papel na hierarquia de narração
                </label>
                <select
                  value={effectiveRole}
                  disabled={char.controlMode === 'user'}
                  onChange={(e) => {
                    const nextRole = e.target.value as 'main' | 'secondary' | 'user';
                    setChar((prev) => ({
                      ...prev,
                      narrativeRole: nextRole,
                      controlMode: nextRole === 'user' ? 'user' : 'ai',
                      isSecondary: nextRole === 'secondary',
                      narratorPriority: nextRole === 'main' ? prev.narratorPriority : undefined,
                    }));
                  }}
                  className="w-full min-h-[44px] rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] px-3 text-sm text-[var(--elly-text)] focus:border-purple-500 focus:outline-none disabled:opacity-60"
                >
                  <option value="main">Personagem Principal (prioridade de narração)</option>
                  <option value="secondary">Personagem Secundário (coadjuvante / interlocutor)</option>
                  <option value="user">Personagem da Usuária (nunca narrado pela IA)</option>
                </select>
              </div>

              {effectiveRole === 'main' && (
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-[var(--elly-muted)] mb-1">
                    Ordem de prioridade como narrador principal (opcional — ex: 1, 2, 3)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={99}
                    value={char.narratorPriority ?? ''}
                    onChange={(e) => {
                      const raw = e.target.value.trim();
                      update('narratorPriority', raw ? Math.max(1, Number(raw)) : undefined);
                    }}
                    placeholder="Automático (01 = narrador prioritário quando presente na cena)"
                    className="w-full min-h-[42px] rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] px-3 text-sm text-[var(--elly-text)] focus:border-purple-500 focus:outline-none"
                  />
                </div>
              )}
            </div>

            {/* Individual Color Picker */}
            <div className="pt-2 border-t border-[var(--elly-border)]">
              <label className="block text-xs font-medium text-[var(--elly-muted)] mb-2">
                Cor individual no chat (nome e falas aparecem nesta cor)
              </label>
              <div className="flex flex-wrap items-center gap-2">
                {CHARACTER_COLOR_PALETTE.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    aria-label={`Escolher cor ${hex}`}
                    onClick={() => update('color', hex)}
                    className={`h-9 w-9 rounded-full border-2 transition-transform ${
                      safeColor.toLowerCase() === hex.toLowerCase()
                        ? 'scale-110 border-white'
                        : 'border-transparent opacity-80 hover:opacity-100'
                    }`}
                    style={{ backgroundColor: hex }}
                  />
                ))}
                <label className="inline-flex items-center gap-2 rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] px-3 py-1.5 text-xs text-[var(--elly-text)] cursor-pointer">
                  <span>Qualquer cor</span>
                  <input
                    type="color"
                    value={safeColor}
                    onChange={(e) => update('color', e.target.value)}
                    className="h-6 w-8 cursor-pointer bg-transparent border-0"
                  />
                </label>
              </div>
            </div>
          </div>

          {/* Per-Character Editable Behavioral Tags */}
          <div className="elly-card rounded-2xl p-5">
            <TagManager
              title={`Tags comportamentais de ${char.name || 'personagem'}`}
              subtitle="Crie ou edite tags específicas para este personagem (ex: Crise de ansiedade) e defina exatamente como ele(a) age."
              tags={char.tags}
              presets={DEFAULT_CHARACTER_TAG_TEMPLATES}
              contextSubjectName={char.name || 'este personagem'}
              onChange={(nextTags) => update('tags', nextTags)}
            />
          </div>

          {/* Detailed Psychological & Narrative Fields */}
          <div className="elly-card rounded-2xl p-5 space-y-4">
            {textareaFields.map((field) => {
              const val = (char[field.key] as string) || '';
              return (
                <div key={field.key}>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-medium text-[var(--elly-muted)]">
                      {field.label}
                    </label>
                    <span className="font-mono-tabular text-[11px] text-[var(--elly-muted)]">
                      {val.length.toLocaleString('pt-BR')} caracteres
                    </span>
                  </div>
                  <textarea
                    rows={field.rows || 2}
                    value={val}
                    onChange={(e) => update(field.key, e.target.value as never)}
                    placeholder={field.placeholder}
                    className="w-full rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] p-3 text-sm text-[var(--elly-text)] focus:border-purple-500 focus:outline-none"
                  />
                </div>
              );
            })}
          </div>

          {/* Reference Documents & Images */}
          <div className="elly-card rounded-2xl p-5 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h4 className="text-sm font-semibold text-[var(--elly-text)]">
                  Documentos e imagens de referência
                </h4>
                <p className="text-xs text-[var(--elly-muted)]">
                  PDF, DOC, DOCX, TXT, PNG ou JPG — usados como referência privada da ficha.
                </p>
              </div>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] px-3 py-1.5 text-xs font-medium text-[var(--elly-text)] hover:border-purple-500/50 whitespace-nowrap"
              >
                <Paperclip className="h-3.5 w-3.5 text-purple-400" />
                Anexar
              </button>
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept=".pdf,.doc,.docx,.txt,.md,image/*"
                onChange={(e) => handleFiles(e.target.files)}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => importInputRef.current?.click()}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-purple-500/45 bg-purple-600/15 px-3 py-1.5 text-xs font-medium text-purple-200 hover:bg-purple-600/25 whitespace-nowrap"
              >
                <FileUp className="h-3.5 w-3.5" />
                Importar ficha
              </button>
              <input
                ref={importInputRef}
                type="file"
                accept=".txt,.md,.markdown,text/plain,text/markdown"
                onChange={(e) => handleCharacterImport(e.target.files)}
                className="hidden"
              />
            </div>

            {importError && (
              <p className="rounded-xl border border-rose-500/35 bg-rose-950/20 p-2.5 text-xs text-rose-200">{importError}</p>
            )}
            {importPreview && (
              <div className="rounded-2xl border border-purple-500/40 bg-purple-950/20 p-4 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h4 className="text-sm font-semibold text-purple-100">Prévia da importação: {importPreview.attachment.name}</h4>
                    <p className="mt-1 text-xs text-purple-200/75">Revise os campos antes de aplicar. O arquivo original será mantido anexado ao personagem.</p>
                  </div>
                  <button type="button" onClick={() => setImportPreview(null)} aria-label="Cancelar prévia" className="text-purple-200/70 hover:text-white"><X className="h-4 w-4" /></button>
                </div>
                <label className="flex items-center gap-2 text-xs text-[var(--elly-muted)]">
                  <input type="checkbox" checked={preserveExisting} onChange={(e) => setPreserveExisting(e.target.checked)} className="h-3.5 w-3.5 accent-purple-500" />
                  Preservar campos já preenchidos
                </label>
                <div className="max-h-56 overflow-y-auto space-y-2 pr-1">
                  {importedFieldEntries(importPreview.fields).map(([key, value]) => (
                    <div key={key} className="rounded-lg border border-[var(--elly-border)] bg-[var(--elly-bg)] p-2.5">
                      <p className="text-[10px] font-semibold uppercase tracking-wide text-purple-300">{key}</p>
                      <p className="mt-1 whitespace-pre-wrap text-xs text-[var(--elly-text)]">{value}</p>
                    </div>
                  ))}
                  {importPreview.unmappedText && <p className="text-xs text-amber-200">Texto não classificado será preservado em Informações adicionais.</p>}
                </div>
                <div className="flex justify-end gap-2">
                  <button type="button" onClick={() => setImportPreview(null)} className="rounded-xl border border-[var(--elly-border)] px-3 py-2 text-xs text-[var(--elly-muted)]">Cancelar</button>
                  <button type="button" onClick={applyCharacterImport} className="rounded-xl bg-purple-600 px-3 py-2 text-xs font-semibold text-white hover:bg-purple-500">Aplicar prévia</button>
                </div>
              </div>
            )}

            {(char.attachments || []).length === 0 ? (
              <p className="text-xs text-[var(--elly-muted)]">Nenhum arquivo anexado ainda.</p>
            ) : (
              <div className="space-y-2">
                {(char.attachments || []).map((att) => (
                  <div
                    key={att.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] px-3 py-2 text-xs"
                  >
                    <span className="truncate text-[var(--elly-text)]">{att.name}</span>
                    <button
                      type="button"
                      aria-label={`Remover anexo ${att.name}`}
                      onClick={() =>
                        update(
                          'attachments',
                          (char.attachments || []).filter((a) => a.id !== att.id),
                        )
                      }
                      className="text-rose-400 hover:text-rose-300"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="flex items-center gap-3">
            <button
              type="submit"
              disabled={submitting}
              className="elly-btn-primary flex-1 min-h-[48px] rounded-xl px-5 py-3 text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-60"
            >
              <Save className="h-4 w-4" />
              {submitting ? 'Salvando...' : 'Salvar personagem'}
            </button>
            <button
              type="button"
              onClick={onCancel}
              className="min-h-[48px] rounded-xl border border-[var(--elly-border)] px-5 py-3 text-sm font-medium text-[var(--elly-muted)] hover:text-[var(--elly-text)]"
            >
              Cancelar
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
