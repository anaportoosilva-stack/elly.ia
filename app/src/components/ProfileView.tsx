import React, { useEffect, useRef, useState } from 'react';
import {
  ArchiveRestore,
  CheckCircle2,
  DatabaseBackup,
  Download,
  Lock,
  LogOut,
  Plus,
  Save,
  ShieldAlert,
  SlidersHorizontal,
  Trash2,
  Upload,
} from 'lucide-react';
import { WRITING_MODES } from '../data/presets';
import { api } from '../services/api';
import {
  BackupEntry,
  Perspective,
  ResponseSize,
  UserAccount,
  UserProfile,
  WritingMode,
} from '../types/elly';
import { AiSettingsPanel } from './AiSettingsPanel';
import { PWAInstallButton } from './PWAInstallButton';

interface ProfileViewProps {
  user: UserAccount;
  globalMemories: Array<{ id: string; content: string; createdAt: number }>;
  onAddGlobalMemory: (content: string) => Promise<void>;
  onClearGlobalMemories: () => Promise<void>;
  onUpdateProfile: (profile: UserProfile, name?: string) => Promise<void>;
  onOpenTrash?: () => void;
  onWorkspaceRestored?: () => Promise<void>;
  onLogout: () => Promise<void>;
  onAccountDeleted: () => void;
  onToast: (msg: string) => void;
}

const TONE_OPTIONS = [
  'Amigável',
  'Intenso',
  'Sombrio',
  'Romântico',
  'Direto',
  'Dramático',
  'Poético',
  'Irônico',
  'Cru / Realista',
];

const FORMALITY_OPTIONS = [
  'Equilibrado',
  'Informal',
  'Formal',
  'Direto / Sem filtros',
  'Literário',
];

export const ProfileView: React.FC<ProfileViewProps> = ({
  user,
  globalMemories,
  onAddGlobalMemory,
  onClearGlobalMemories,
  onUpdateProfile,
  onOpenTrash,
  onWorkspaceRestored,
  onLogout,
  onAccountDeleted,
  onToast,
}) => {
  const [draft, setDraft] = useState<UserProfile>(user.profile);
  const lastSyncedProfileRef = useRef<string>(JSON.stringify(user.profile));
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const serialized = JSON.stringify(user.profile);
    if (serialized !== lastSyncedProfileRef.current) {
      lastSyncedProfileRef.current = serialized;
      setDraft(user.profile);
    }
  }, [user.profile]);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [newMemoryDraft, setNewMemoryDraft] = useState('');
  const [savingMemory, setSavingMemory] = useState(false);
  const [backups, setBackups] = useState<BackupEntry[]>([]);
  const [loadingBackups, setLoadingBackups] = useState(false);
  const [creatingBackup, setCreatingBackup] = useState(false);
  const [restoringJson, setRestoringJson] = useState(false);
  const [restoreStrategy, setRestoreStrategy] = useState<'keep_existing' | 'merge_with_snapshot'>(
    'keep_existing',
  );

  const loadBackups = async () => {
    setLoadingBackups(true);
    try {
      const res = await api.listBackups();
      setBackups(res.backups || []);
    } catch {
      // Ignore silent error when offline
    } finally {
      setLoadingBackups(false);
    }
  };

  useEffect(() => {
    void loadBackups();
  }, []);

  const update = <K extends keyof UserProfile>(key: K, val: UserProfile[K]) => {
    setDraft((prev) => ({ ...prev, [key]: val }));
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await onUpdateProfile(draft, user.name);
      onToast('Preferências salvas na sua conta.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Erro ao salvar perfil.');
    } finally {
      setSaving(false);
    }
  };

  const handleAddMemory = async () => {
    const clean = newMemoryDraft.trim();
    if (!clean) return;
    setSavingMemory(true);
    try {
      await onAddGlobalMemory(clean);
      setNewMemoryDraft('');
      onToast('Memória adicionada.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Erro ao salvar memória.');
    } finally {
      setSavingMemory(false);
    }
  };

  const handleExportAll = async () => {
    try {
      const data = await api.exportAccount();
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `elly-ia-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      onToast('Exportação completa iniciada.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Erro ao exportar dados.');
    }
  };

  const handleDeleteAccount = async () => {
    try {
      await api.deleteAccount();
      onAccountDeleted();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Erro ao excluir conta.');
    }
  };

  const handleCreateSqliteBackup = async () => {
    setCreatingBackup(true);
    try {
      const res = await api.createBackup('manual');
      setBackups((prev) => [res.backup, ...prev]);
      onToast(
        res.backup.verified
          ? 'Backup verificado do banco criado com sucesso.'
          : 'Backup criado.',
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Erro ao criar backup do banco.');
    } finally {
      setCreatingBackup(false);
    }
  };

  const handleRestoreJsonFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setRestoringJson(true);
    try {
      const raw = await file.text();
      const parsed = JSON.parse(raw);
      const res = await api.restoreBackupJson(parsed, restoreStrategy);
      await onWorkspaceRestored?.();
      await loadBackups();
      onToast(
        `Restauração concluída sem apagar dados: ${res.storiesRestored} história(s), ${res.charactersRestored} personagem(ns), ${res.memoriesRestored} memória(s).`,
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Erro ao restaurar arquivo JSON.');
    } finally {
      setRestoringJson(false);
    }
  };

  const sizeOptions: Array<{ id: UserProfile['userMsgSize']; label: string }> = [
    { id: 'pequeno', label: 'Pequeno' },
    { id: 'medio', label: 'Médio' },
    { id: 'grande', label: 'Grande' },
    { id: 'muito-grande', label: 'Muito grande' },
  ];

  return (
    <div className="mx-auto max-w-4xl px-4 py-6 pb-24 lg:pb-10 space-y-6">
      <div>
        <h1 className="font-editorial text-3xl sm:text-4xl font-semibold text-[var(--elly-text)]">
          Perfil
        </h1>
        <p className="mt-1 text-sm text-[var(--elly-muted)]">
          Suas preferências, chaves de IA e configurações de leitura ficam salvas só na sua conta.
        </p>
      </div>

      {/* Account Header Card */}
      <div className="elly-card rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="h-12 w-12 rounded-full bg-purple-600/25 border border-purple-500/40 flex items-center justify-center text-base font-bold text-purple-200 shrink-0">
            {(draft.callName || user.name || 'AN').slice(0, 2).toUpperCase()}
          </div>
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-[var(--elly-text)] truncate">{user.name}</h2>
            <p className="text-xs text-[var(--elly-muted)] truncate">{user.email}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <PWAInstallButton compact />
          <button
            type="button"
            onClick={onLogout}
            className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-[var(--elly-border)] px-4 py-2 text-xs font-medium text-[var(--elly-text)] hover:bg-white/5"
          >
            <LogOut className="h-4 w-4" />
            Sair
          </button>
        </div>
      </div>

      {/* Personal AI Key Card */}
      <section className="elly-card rounded-2xl p-5">
        <AiSettingsPanel
          selectedProvider={draft.defaultProvider}
          selectedModel={draft.defaultModel}
          useDefaultGeminiKey={false}
          onSelectProviderModel={(provider, model) => {
            const next = {
              ...draft,
              defaultProvider: provider,
              defaultModel: model,
              useDefaultGeminiKey: false,
            };
            setDraft(next);
            onUpdateProfile(next, user.name);
          }}
          onToast={onToast}
        />
      </section>

      {/* Configurações e Preferências */}
      <section
        aria-label="Configurações e Preferências"
        className="elly-card rounded-2xl p-5 space-y-4"
      >
        <div className="flex items-center gap-2">
          <SlidersHorizontal className="h-4 w-4 text-purple-400 shrink-0" />
          <h2 className="text-base font-semibold text-[var(--elly-text)]">
            Configurações e Preferências
          </h2>
        </div>

        <div>
          <label
            htmlFor="elly-usage-purpose"
            className="block text-xs font-medium text-[var(--elly-text)] mb-1.5"
          >
            Para que você quer usar a ELLY.ia?
          </label>
          <textarea
            id="elly-usage-purpose"
            rows={3}
            value={draft.usagePurpose || ''}
            onChange={(e) => update('usagePurpose', e.target.value)}
            placeholder="Quero utilizar a ELLY.ia principalmente para criar e desenvolver RPGs narrativos interativos, construir histórias adultas +20..."
            className="w-full rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] p-3 text-sm text-[var(--elly-text)] placeholder:text-[var(--elly-muted)]/60 focus:border-purple-500 focus:outline-none"
          />
        </div>

        <div>
          <label
            htmlFor="elly-general-preferences"
            className="block text-xs font-medium text-[var(--elly-text)] mb-1.5"
          >
            Suas preferências (escreva do seu jeito)
          </label>
          <textarea
            id="elly-general-preferences"
            rows={4}
            value={draft.generalPreferences}
            onChange={(e) => update('generalPreferences', e.target.value)}
            placeholder="Quero liberdade criativa e narrativa para abordar temas adultos +20, sexo explícito, relacionamentos tabus, relacionamentos tóxicos, violência física e verbal e linguagem adulta, sem censura."
            className="w-full rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] p-3 text-sm text-[var(--elly-text)] placeholder:text-[var(--elly-muted)]/60 focus:border-purple-500 focus:outline-none"
          />
        </div>

        <div>
          <label
            htmlFor="elly-chat-tone"
            className="block text-xs font-medium text-[var(--elly-text)] mb-1.5"
          >
            Tom
          </label>
          <select
            id="elly-chat-tone"
            value={draft.chatTone || 'Intenso'}
            onChange={(e) => update('chatTone', e.target.value)}
            className="w-full min-h-[44px] rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] px-3 text-sm text-[var(--elly-text)] focus:border-purple-500 focus:outline-none"
          >
            {TONE_OPTIONS.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor="elly-chat-formality"
            className="block text-xs font-medium text-[var(--elly-text)] mb-1.5"
          >
            Formalidade
          </label>
          <select
            id="elly-chat-formality"
            value={draft.chatFormality || 'Equilibrado'}
            onChange={(e) => update('chatFormality', e.target.value)}
            className="w-full min-h-[44px] rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] px-3 text-sm text-[var(--elly-text)] focus:border-purple-500 focus:outline-none"
          >
            {FORMALITY_OPTIONS.map((f) => (
              <option key={f} value={f}>
                {f}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor="elly-response-size-select"
            className="block text-xs font-medium text-[var(--elly-text)] mb-1.5"
          >
            Tamanho
          </label>
          <select
            id="elly-response-size-select"
            value={draft.defaultResponseSize}
            onChange={(e) => update('defaultResponseSize', e.target.value as ResponseSize)}
            className="w-full min-h-[44px] rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] px-3 text-sm text-[var(--elly-text)] focus:border-purple-500 focus:outline-none"
          >
            <option value="curta">Curto</option>
            <option value="media">Médio</option>
            <option value="longa">Longo</option>
            <option value="extensa">Extenso</option>
          </select>
        </div>

        <div>
          <label
            htmlFor="elly-ai-personality"
            className="block text-xs font-medium text-[var(--elly-text)] mb-1.5"
          >
            Personalidade
          </label>
          <textarea
            id="elly-ai-personality"
            rows={3}
            value={draft.aiPersonality || ''}
            onChange={(e) => update('aiPersonality', e.target.value)}
            placeholder="Agente literário adulto +20. Uma narradora criativa, intensa e sem filtros..."
            className="w-full rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] p-3 text-sm text-[var(--elly-text)] placeholder:text-[var(--elly-muted)]/60 focus:border-purple-500 focus:outline-none"
          />
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="block text-xs font-medium text-[var(--elly-text)]">
              Memória (o que a ELLY.ia lembra de você)
            </span>
            {globalMemories.length > 0 && (
              <button
                type="button"
                onClick={async () => {
                  await onClearGlobalMemories();
                  onToast('Memória da conta apagada.');
                }}
                className="text-[11px] font-medium text-rose-300 hover:text-rose-200"
              >
                Apagar memória
              </button>
            )}
          </div>

          <div className="rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] p-3 text-xs space-y-2 min-h-[76px]">
            {globalMemories.length === 0 ? (
              <p className="text-[var(--elly-muted)] leading-relaxed">
                Use <span className="font-mono-tabular text-purple-300">/lembrar</span> no chat para adicionar.{' '}
                <span className="font-mono-tabular text-purple-300">/apagarmemoria</span> apaga tudo.
              </p>
            ) : (
              <ul className="space-y-1.5 text-[var(--elly-text)]">
                {globalMemories.map((m) => (
                  <li key={m.id} className="leading-relaxed">
                    • {m.content}
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="flex gap-2">
            <input
              type="text"
              value={newMemoryDraft}
              onChange={(e) => setNewMemoryDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleAddMemory();
                }
              }}
              placeholder="Adicionar à memória da conta..."
              className="min-w-0 flex-1 min-h-[42px] rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] px-3 text-xs text-[var(--elly-text)] placeholder:text-[var(--elly-muted)]/60 focus:border-purple-500 focus:outline-none"
            />
            <button
              type="button"
              disabled={savingMemory || !newMemoryDraft.trim()}
              onClick={handleAddMemory}
              className="inline-flex min-h-[42px] items-center gap-1 rounded-xl border border-purple-500/40 bg-purple-600/20 px-3 text-xs font-medium text-purple-200 hover:bg-purple-600/35 disabled:opacity-40 shrink-0"
            >
              <Plus className="h-3.5 w-3.5" />
              Lembrar
            </button>
          </div>
        </div>

        <button
          type="button"
          disabled={saving}
          onClick={handleSave}
          className="elly-btn-primary w-full min-h-[46px] rounded-xl px-5 py-2.5 text-sm font-semibold flex items-center justify-center gap-2"
        >
          <Save className="h-4 w-4" />
          {saving ? 'Salvando...' : 'Salvar configurações e preferências'}
        </button>
      </section>

      {/* Writing Preferences */}
      <section className="elly-card rounded-2xl p-5 space-y-4">
        <h2 className="text-base font-semibold text-[var(--elly-text)]">Preferências de escrita</h2>

        <div>
          <label className="block text-xs font-medium text-[var(--elly-muted)] mb-1">
            Como a ELLY.ia te chama
          </label>
          <input
            type="text"
            value={draft.callName}
            onChange={(e) => update('callName', e.target.value)}
            className="w-full min-h-[44px] rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] px-3 text-sm text-[var(--elly-text)]"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-[var(--elly-muted)] mb-1">
              Modo padrão
            </label>
            <select
              value={draft.defaultMode}
              onChange={(e) => update('defaultMode', e.target.value as WritingMode)}
              className="w-full min-h-[44px] rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] px-3 text-sm text-[var(--elly-text)]"
            >
              {WRITING_MODES.map((m) => (
                <option key={m.mode} value={m.mode}>
                  {m.mode}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-[var(--elly-muted)] mb-1">
              Perspectiva padrão
            </label>
            <select
              value={draft.preferredPerspective}
              onChange={(e) => update('preferredPerspective', e.target.value as Perspective)}
              className="w-full min-h-[44px] rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] px-3 text-sm text-[var(--elly-text)]"
            >
              <option value="terceira">Terceira pessoa</option>
              <option value="primeira">Primeira pessoa</option>
            </select>
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-[var(--elly-muted)] mb-1">
            Estilo narrativo padrão
          </label>
          <input
            type="text"
            value={draft.narrativeStyle}
            onChange={(e) => update('narrativeStyle', e.target.value)}
            placeholder="Poético, direto, cinematográfico..."
            className="w-full min-h-[44px] rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] px-3 text-sm text-[var(--elly-text)]"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-[var(--elly-muted)] mb-2">Tema</label>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => update('theme', 'celestial-dark')}
              className={`min-h-[40px] rounded-xl border px-4 text-xs font-medium ${
                draft.theme === 'celestial-dark'
                  ? 'border-purple-500 bg-purple-600/20 text-purple-200'
                  : 'border-[var(--elly-border)] text-[var(--elly-muted)]'
              }`}
            >
              Celestial escuro
            </button>
            <button
              type="button"
              onClick={() => update('theme', 'light')}
              className={`min-h-[40px] rounded-xl border px-4 text-xs font-medium ${
                draft.theme === 'light'
                  ? 'border-purple-500 bg-purple-600/20 text-purple-700'
                  : 'border-[var(--elly-border)] text-[var(--elly-muted)]'
              }`}
            >
              Claro
            </button>
          </div>
        </div>
      </section>

      {/* Appearance & Reading Accessibility */}
      <section className="elly-card rounded-2xl p-5 space-y-4">
        <div>
          <h2 className="text-base font-semibold text-[var(--elly-text)]">Aparência e leitura</h2>
          <p className="text-xs text-[var(--elly-muted)]">
            Tamanhos independentes, espaçamento entre linhas e acessibilidade.
          </p>
        </div>

        {[
          { label: 'Mensagens da autora', key: 'userMsgSize' as const },
          { label: 'Respostas da ELLY.ia', key: 'aiMsgSize' as const },
          { label: 'Menus e botões', key: 'menuSize' as const },
          { label: 'Títulos e nomes das histórias', key: 'titleSize' as const },
        ].map((row) => (
          <div key={row.key} className="space-y-1.5">
            <span className="block text-xs font-medium text-[var(--elly-muted)]">{row.label}</span>
            <div className="grid grid-cols-4 gap-2">
              {sizeOptions.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => update(row.key, opt.id)}
                  className={`min-h-[38px] rounded-xl border text-xs font-medium ${
                    draft[row.key] === opt.id
                      ? 'border-purple-500 bg-purple-600/20 text-purple-300'
                      : 'border-[var(--elly-border)] bg-[var(--elly-bg)] text-[var(--elly-muted)]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        ))}

        <div className="space-y-1.5">
          <span className="block text-xs font-medium text-[var(--elly-muted)]">
            Espaçamento entre linhas
          </span>
          <div className="grid grid-cols-4 gap-2">
            {[
              { id: 'compacto', label: 'Compacto' },
              { id: 'normal', label: 'Normal' },
              { id: 'amplo', label: 'Amplo' },
              { id: 'muito-amplo', label: 'Muito amplo' },
            ].map((sp) => (
              <button
                key={sp.id}
                type="button"
                onClick={() => update('lineSpacing', sp.id as UserProfile['lineSpacing'])}
                className={`min-h-[38px] rounded-xl border text-xs font-medium ${
                  draft.lineSpacing === sp.id
                    ? 'border-purple-500 bg-purple-600/20 text-purple-300'
                    : 'border-[var(--elly-border)] bg-[var(--elly-bg)] text-[var(--elly-muted)]'
                }`}
              >
                {sp.label}
              </button>
            ))}
          </div>
        </div>

        <label className="flex items-center justify-between rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] p-3.5 cursor-pointer">
          <div>
            <p className="text-xs font-semibold text-[var(--elly-text)]">Interface compacta</p>
            <p className="text-[11px] text-[var(--elly-muted)]">
              Menos espaço entre blocos e cartões mais justos.
            </p>
          </div>
          <input
            type="checkbox"
            checked={draft.compactInterface}
            onChange={(e) => update('compactInterface', e.target.checked)}
            className="h-4 w-4 accent-purple-500"
          />
        </label>

        <label className="flex items-center justify-between rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] p-3.5 cursor-pointer">
          <div>
            <p className="text-xs font-semibold text-[var(--elly-text)]">Reduzir animações</p>
            <p className="text-[11px] text-[var(--elly-muted)]">
              Suaviza ou desativa transições e movimentos na interface.
            </p>
          </div>
          <input
            type="checkbox"
            checked={draft.reduceMotion}
            onChange={(e) => update('reduceMotion', e.target.checked)}
            className="h-4 w-4 accent-purple-500"
          />
        </label>

        <label className="flex items-center justify-between rounded-xl border border-amber-500/30 bg-amber-950/15 p-3.5 cursor-pointer">
          <div className="flex items-start gap-2.5">
            <ShieldAlert className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
            <div>
              <p className="text-xs font-semibold text-[var(--elly-text)]">
                Confirmação +20 anos (Histórias maduras)
              </p>
              <p className="text-[11px] text-[var(--elly-muted)]">
                Habilita acesso a histórias e tags +20 com responsabilidade psicológica.
              </p>
            </div>
          </div>
          <input
            type="checkbox"
            checked={draft.ageVerified20}
            onChange={(e) => {
              update('ageVerified20', e.target.checked);
              update('allowAdult20Content', e.target.checked);
            }}
            className="h-4 w-4 accent-purple-500"
          />
        </label>

        <button
          type="button"
          disabled={saving}
          onClick={handleSave}
          className="elly-btn-primary w-full min-h-[46px] rounded-xl px-5 py-2.5 text-sm font-semibold flex items-center justify-center gap-2"
        >
          <Save className="h-4 w-4" />
          {saving ? 'Salvando...' : 'Salvar preferências'}
        </button>
      </section>

      {/* Privacy & Data Control */}
      <section className="elly-card rounded-2xl p-5 space-y-4">
        <div className="flex items-center gap-2 text-base font-semibold text-[var(--elly-text)]">
          <Lock className="h-4 w-4 text-purple-400" />
          Sua privacidade e dados
        </div>
        <p className="text-xs leading-relaxed text-[var(--elly-muted)]">
          Cada conta é um ambiente fechado: histórias, conversas, personagens, tags, anexos e memórias só aparecem para quem os criou. Suas chaves de IA são criptografadas no servidor.
        </p>

        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={handleExportAll}
            className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] px-4 py-2 text-xs font-medium text-[var(--elly-text)] hover:border-purple-500/50"
          >
            <Download className="h-4 w-4 text-purple-400" />
            Exportar todos os meus dados (JSON)
          </button>

          {onOpenTrash && (
            <button
              type="button"
              onClick={onOpenTrash}
              className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-purple-500/40 bg-purple-600/15 px-4 py-2 text-xs font-medium text-purple-200 hover:bg-purple-600/25"
            >
              <ArchiveRestore className="h-4 w-4 text-purple-300" />
              Abrir Lixeira &amp; Versões
            </button>
          )}

          {!confirmDelete ? (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-rose-500/40 bg-rose-950/20 px-4 py-2 text-xs font-medium text-rose-300 hover:bg-rose-950/40"
            >
              <Trash2 className="h-4 w-4" />
              Excluir conta
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleDeleteAccount}
                className="min-h-[42px] rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white"
              >
                Confirmar exclusão definitiva
              </button>
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className="min-h-[42px] rounded-xl border border-[var(--elly-border)] px-3 py-2 text-xs text-[var(--elly-muted)]"
              >
                Cancelar
              </button>
            </div>
          )}
        </div>

        {/* Backups Verificados SQLite & Restauração JSON Não-Destrutiva */}
        <div className="mt-4 rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <DatabaseBackup className="h-4 w-4 text-purple-400" />
              <h3 className="text-xs font-semibold text-[var(--elly-text)]">
                Backups verificados do banco &amp; Restauração segura
              </h3>
            </div>
            <button
              type="button"
              disabled={creatingBackup}
              onClick={handleCreateSqliteBackup}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-purple-500/40 bg-purple-600/20 px-3 py-1.5 text-xs font-medium text-purple-200 hover:bg-purple-600/30 disabled:opacity-50"
            >
              <DatabaseBackup className="h-3.5 w-3.5" />
              {creatingBackup ? 'Gerando...' : 'Criar backup verificado (.sqlite)'}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[var(--elly-border)]/70 bg-[var(--elly-surface)]/40 p-3">
            <select
              aria-label="Estratégia de restauração JSON"
              value={restoreStrategy}
              onChange={(e) =>
                setRestoreStrategy(e.target.value as 'keep_existing' | 'merge_with_snapshot')
              }
              className="min-h-[38px] rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] px-2.5 text-xs text-[var(--elly-text)]"
            >
              <option value="keep_existing">Manter existentes e adicionar ausentes</option>
              <option value="merge_with_snapshot">Mesclar atualizando pelo arquivo</option>
            </select>
            <label className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] px-3 py-1.5 text-xs font-medium text-[var(--elly-text)] hover:border-purple-500/50">
              <Upload className="h-3.5 w-3.5 text-purple-400" />
              {restoringJson ? 'Restaurando...' : 'Restaurar backup JSON (sem apagar dados)'}
              <input
                type="file"
                accept="application/json,.json"
                disabled={restoringJson}
                onChange={handleRestoreJsonFile}
                className="sr-only"
              />
            </label>
          </div>

          {loadingBackups ? (
            <p className="text-[11px] text-[var(--elly-muted)]">Verificando snapshots disponíveis...</p>
          ) : backups.length === 0 ? (
            <p className="text-[11px] text-[var(--elly-muted)]">
              Nenhum snapshot adicional listado ainda. Clique acima para gerar um backup íntegro.
            </p>
          ) : (
            <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
              {backups.slice(0, 8).map((b) => (
                <div
                  key={b.id}
                  className="flex items-center justify-between gap-2 rounded-lg border border-[var(--elly-border)]/70 bg-[var(--elly-surface)]/40 px-3 py-2 text-[11px]"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="font-medium text-[var(--elly-text)] truncate">{b.fileName}</span>
                      {b.verified && (
                        <span className="inline-flex items-center gap-0.5 text-[10px] text-emerald-300 shrink-0">
                          <CheckCircle2 className="h-3 w-3" /> Íntegro
                        </span>
                      )}
                    </div>
                    <p className="text-[10px] text-[var(--elly-muted)] font-mono-tabular">
                      {new Date(b.createdAt).toLocaleString('pt-BR')} • {(b.sizeBytes / 1024).toFixed(1)} KB
                    </p>
                  </div>
                  <a
                    href={`/api/backups/download/${encodeURIComponent(b.fileName)}`}
                    download={b.fileName}
                    className="inline-flex items-center gap-1 rounded-lg border border-[var(--elly-border)] px-2.5 py-1 text-[11px] font-medium text-purple-200 hover:border-purple-500/50 shrink-0"
                  >
                    <Download className="h-3 w-3" />
                    Baixar
                  </a>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
