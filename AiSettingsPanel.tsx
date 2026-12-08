import React, { useEffect, useState } from 'react';
import { Check, KeyRound, Trash2, Zap } from 'lucide-react';
import { AI_PROVIDERS } from '../data/presets';
import { api } from '../services/api';
import { ProviderId, ProviderKeySummary } from '../types/elly';
import { detectProviderFromApiKey, getDefaultModelForProvider } from '../utils/apiKeyDetect';

interface AiSettingsPanelProps {
  selectedProvider: ProviderId;
  selectedModel: string;
  useDefaultGeminiKey: boolean;
  onSelectProviderModel: (provider: ProviderId, model: string, useDefaultKey: boolean) => void;
  onToast: (msg: string) => void;
}

const PROVIDER_THEME: Record<ProviderId, { active: string; idle: string; dot: string }> = {
  gemini: {
    active: 'border-purple-500/70 bg-purple-600/20',
    idle: 'border-purple-500/30 bg-purple-950/15',
    dot: 'bg-purple-400',
  },
  groq: {
    active: 'border-orange-500/70 bg-orange-600/15',
    idle: 'border-orange-500/30 bg-orange-950/10',
    dot: 'bg-orange-400',
  },
  openai: {
    active: 'border-emerald-500/60 bg-emerald-600/15',
    idle: 'border-emerald-500/25 bg-emerald-950/10',
    dot: 'bg-emerald-400',
  },
  anthropic: {
    active: 'border-amber-500/65 bg-amber-600/15',
    idle: 'border-amber-500/25 bg-amber-950/10',
    dot: 'bg-amber-400',
  },
  openrouter: {
    active: 'border-cyan-500/65 bg-cyan-600/15',
    idle: 'border-cyan-500/25 bg-cyan-950/10',
    dot: 'bg-cyan-400',
  },
  deepseek: {
    active: 'border-sky-500/65 bg-sky-600/15',
    idle: 'border-sky-500/25 bg-sky-950/10',
    dot: 'bg-sky-400',
  },
  mistral: {
    active: 'border-rose-500/65 bg-rose-600/15',
    idle: 'border-rose-500/25 bg-rose-950/10',
    dot: 'bg-rose-400',
  },
  xai: {
    active: 'border-slate-400/70 bg-slate-700/35',
    idle: 'border-slate-500/35 bg-black/25',
    dot: 'bg-slate-200',
  },
  custom: {
    active: 'border-zinc-400/65 bg-zinc-700/30',
    idle: 'border-zinc-500/30 bg-zinc-900/25',
    dot: 'bg-zinc-300',
  },
};

export const AiSettingsPanel: React.FC<AiSettingsPanelProps> = ({
  selectedProvider,
  selectedModel,
  onSelectProviderModel,
  onToast,
}) => {
  const [savedKeys, setSavedKeys] = useState<ProviderKeySummary[]>([]);
  const [editingProvider, setEditingProvider] = useState<ProviderId>(selectedProvider);
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [modelInput, setModelInput] = useState(() => {
    const clean = (selectedModel || '').trim();
    if (!clean || clean === getDefaultModelForProvider(selectedProvider) || clean === 'gemini-3.8-flash') {
      return '';
    }
    return clean;
  });
  const [baseUrlInput, setBaseUrlInput] = useState('');
  const [showEndpointOption, setShowEndpointOption] = useState(false);
  const [testing, setTesting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null);

  const loadKeys = async () => {
    try {
      const res = await api.getKeys();
      setSavedKeys(res.keys);
    } catch {
      // Ignore silent load error
    }
  };

  useEffect(() => {
    loadKeys();
  }, []);

  useEffect(() => {
    setEditingProvider(selectedProvider);
    const clean = (selectedModel || '').trim();
    if (!clean || clean === getDefaultModelForProvider(selectedProvider) || clean === 'gemini-3.8-flash') {
      setModelInput('');
    } else {
      setModelInput(clean);
    }
    const saved = savedKeys.find((k) => k.provider === selectedProvider && k.isActive !== false)
      || savedKeys.find((k) => k.provider === selectedProvider);
    if (saved?.baseUrl) {
      setBaseUrlInput(saved.baseUrl);
    } else {
      setBaseUrlInput('');
    }
  }, [selectedProvider, selectedModel, savedKeys]);

  const activeSavedKey =
    savedKeys.find((k) => k.provider === editingProvider && k.isActive !== false) ||
    savedKeys.find((k) => k.provider === editingProvider) ||
    savedKeys[0] ||
    null;

  const resolveEffectiveProvider = (rawKey: string): ProviderId => {
    if (showEndpointOption && baseUrlInput.trim()) {
      return editingProvider === 'gemini' || editingProvider === 'anthropic'
        ? 'custom'
        : editingProvider;
    }
    const detected = detectProviderFromApiKey(rawKey);
    if (detected) return detected;
    return editingProvider || activeSavedKey?.provider || 'openrouter';
  };

  const handleKeyInputChange = (val: string) => {
    setApiKeyInput(val);
    const detected = detectProviderFromApiKey(val);
    if (detected && !showEndpointOption) {
      setEditingProvider(detected);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const hasNewKey = Boolean(apiKeyInput.trim());
    if (!hasNewKey && !activeSavedKey) return;

    const targetProvider = hasNewKey
      ? resolveEffectiveProvider(apiKeyInput)
      : showEndpointOption
        ? editingProvider
        : activeSavedKey?.provider || editingProvider;
    const providerDef = AI_PROVIDERS.find((p) => p.id === targetProvider);
    const chosenModel = modelInput.trim() || getDefaultModelForProvider(targetProvider);

    setSaving(true);
    setTestResult(null);
    try {
      if (hasNewKey) {
        await api.saveKey({
          provider: targetProvider,
          apiKey: apiKeyInput.trim(),
          baseUrl:
            providerDef?.supportsCustomUrl && baseUrlInput.trim()
              ? baseUrlInput.trim()
              : undefined,
          label: providerDef?.name || 'Chave API',
        });
        setApiKeyInput('');
        setEditingProvider(targetProvider);
        await loadKeys();
      }
      onSelectProviderModel(targetProvider, chosenModel, false);
      onToast(
        hasNewKey
          ? 'Chave conectada com criptografia no servidor.'
          : modelInput.trim()
            ? 'Modelo salvo.'
            : 'Seleção automática de modelo ativada.',
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Erro ao salvar configuração.');
    } finally {
      setSaving(false);
    }
  };

  const handleTest = async () => {
    const targetProvider = apiKeyInput.trim()
      ? resolveEffectiveProvider(apiKeyInput)
      : activeSavedKey?.provider || editingProvider;
    setTesting(true);
    setTestResult(null);
    try {
      const res = await api.testKey({
        provider: targetProvider,
        apiKey: apiKeyInput.trim() || undefined,
        baseUrl: baseUrlInput.trim() || activeSavedKey?.baseUrl || undefined,
        model: modelInput.trim() || getDefaultModelForProvider(targetProvider),
        useSaved: !apiKeyInput.trim(),
      });
      setTestResult({ ok: true, message: res.message });
    } catch (err) {
      setTestResult({
        ok: false,
        message: err instanceof Error ? err.message : 'Falha ao testar conexão.',
      });
    } finally {
      setTesting(false);
    }
  };

  const handleActivateKey = async (keyItem: ProviderKeySummary) => {
    try {
      await api.activateKey(keyItem.id);
      await loadKeys();
      setEditingProvider(keyItem.provider);
      onSelectProviderModel(
        keyItem.provider,
        selectedProvider === keyItem.provider && selectedModel
          ? selectedModel
          : getDefaultModelForProvider(keyItem.provider),
        false,
      );
      onToast(`Chave ${keyItem.label || keyItem.provider} (${keyItem.maskedKey}) definida como principal.`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Erro ao ativar chave.');
    }
  };

  const handleDeleteKeyById = async (keyId: string) => {
    try {
      await api.deleteKeyById(keyId);
      await loadKeys();
      setTestResult(null);
      onToast('Chave removida com segurança.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Erro ao remover chave.');
    }
  };

  return (
    <form onSubmit={handleSave} className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <KeyRound className="h-5 w-5 text-[var(--elly-text)] shrink-0" />
          <h3 className="text-base font-semibold text-[var(--elly-text)]">Chaves de API &amp; Failover</h3>
        </div>
        <span className="text-[11px] font-mono-tabular text-[var(--elly-muted)]">
          {savedKeys.length} conectada(s)
        </span>
      </div>

      <div className="space-y-2 text-xs sm:text-sm leading-relaxed text-[var(--elly-muted)]">
        <p>
          Conecte uma ou mais chaves (OpenRouter, Google AI Studio, OpenAI, Anthropic, Groq, DeepSeek, Mistral, xAI ou endpoint compatível). A próxima chave entra em ação automaticamente quando houver falha real de autenticação/cota ou indisponibilidade temporária. Erros de modelo, endpoint e rede não são tratados como chave inválida.
        </p>
      </div>

      {savedKeys.length > 0 && (
        <div className="space-y-2">
          {savedKeys.map((k) => {
            const isPrimary = k.isActive !== false && k.provider === selectedProvider;
            const theme = PROVIDER_THEME[k.provider] || PROVIDER_THEME.custom;
            return (
              <div
                key={k.id}
                className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-xs ${
                  isPrimary ? theme.active : theme.idle
                }`}
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--elly-text)]">
                      <span className={`h-2 w-2 rounded-full ${theme.dot}`} aria-hidden="true" />
                      {k.label || k.provider}
                    </span>
                    <span className="font-mono-tabular text-[11px] text-[var(--elly-muted)]">
                      {k.maskedKey}
                    </span>
                    {k.isActive !== false ? (
                      <span className="rounded-md border border-emerald-500/40 bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-medium text-emerald-200">
                        Ativa
                      </span>
                    ) : (
                      <span className="rounded-md border border-[var(--elly-border)] px-1.5 py-0.5 text-[10px] text-[var(--elly-muted)]">
                        Reserva
                      </span>
                    )}
                  </div>
                  {k.baseUrl && (
                    <p className="text-[10px] text-[var(--elly-muted)] truncate">{k.baseUrl}</p>
                  )}
                  {k.cooldownUntil && k.cooldownUntil > Date.now() ? (
                    <p className="text-[10px] text-amber-300">
                      Em pausa até {new Date(k.cooldownUntil).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
                      {k.failureCount ? ` · ${k.failureCount} tentativa(s) com impacto na chave` : ''}
                    </p>
                  ) : k.failureCount || k.lastError ? (
                    <div className="space-y-0.5">
                      {k.failureCount ? (
                        <p className="text-[10px] text-amber-300">{k.failureCount} tentativa(s) com impacto na chave; a chave continua salva e disponível.</p>
                      ) : null}
                      {k.lastError ? (
                        <p className="text-[10px] text-[var(--elly-muted)] truncate" title={k.lastError}>Último diagnóstico: {k.lastError}</p>
                      ) : null}
                    </div>
                  ) : null}
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleActivateKey(k)}
                    className="inline-flex items-center gap-1 rounded-lg border border-purple-500/40 bg-purple-600/20 px-2.5 py-1 text-[11px] font-medium text-purple-200 hover:bg-purple-600/35"
                    title="Priorizar esta chave; as demais continuam disponíveis no failover automático"
                  >
                    <Check className="h-3 w-3" /> Usar
                  </button>
                  <button
                    type="button"
                    aria-label={`Remover chave ${k.label || k.provider} ${k.maskedKey}`}
                    onClick={() => handleDeleteKeyById(k.id)}
                    className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] text-rose-400 hover:bg-rose-500/15"
                  >
                    <Trash2 className="h-3.5 w-3.5" /> Remover
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <div>
        <label className="block text-sm font-medium text-[var(--elly-text)] mb-1.5">
          Chave de API
        </label>
        <input
          type="password"
          autoComplete="off"
          value={apiKeyInput}
          onChange={(e) => handleKeyInputChange(e.target.value)}
          placeholder="Cole sua chave de API"
          className="w-full min-h-[46px] rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] px-3.5 text-base sm:text-sm text-[var(--elly-text)] placeholder:text-[var(--elly-muted)] focus:border-purple-500 focus:outline-none"
        />
      </div>

      <div>
        <label className="block text-sm font-medium text-[var(--elly-text)] mb-1.5">
          Modelo (opcional)
        </label>
        <input
          type="text"
          autoComplete="off"
          value={modelInput}
          onChange={(e) => setModelInput(e.target.value)}
          placeholder="Opcional — deixe vazio para seleção automática"
          className="w-full min-h-[46px] rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] px-3.5 text-base sm:text-sm text-[var(--elly-text)] placeholder:text-[var(--elly-muted)] focus:border-purple-500 focus:outline-none"
        />
      </div>

      <div>
        <button
          type="button"
          onClick={() => setShowEndpointOption((v) => !v)}
          className="text-xs text-[var(--elly-muted)] underline-offset-4 hover:text-[var(--elly-text)] hover:underline"
        >
          {showEndpointOption
            ? 'Ocultar endpoint personalizado'
            : 'Endpoint personalizado (opcional)'}
        </button>

        {showEndpointOption && (
          <div className="mt-3 space-y-3 rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)]/60 p-3.5">
            <div>
              <label className="block text-xs font-medium text-[var(--elly-muted)] mb-1">
                URL Base da API (opcional)
              </label>
              <input
                type="url"
                value={baseUrlInput}
                onChange={(e) => setBaseUrlInput(e.target.value)}
                placeholder="https://api.exemplo.com/v1"
                className="w-full min-h-[42px] rounded-xl border border-[var(--elly-border)] bg-[var(--elly-bg)] px-3 text-base sm:text-xs text-[var(--elly-text)] focus:border-purple-500 focus:outline-none"
              />
            </div>
          </div>
        )}
      </div>

      {testResult && (
        <div
          className={`rounded-xl border px-3 py-2 text-xs ${
            testResult.ok
              ? 'border-emerald-500/40 bg-emerald-950/30 text-emerald-200'
              : 'border-rose-500/40 bg-rose-950/30 text-rose-200'
          }`}
        >
          {testResult.message}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2.5 pt-0.5">
        <button
          type="submit"
          disabled={saving || (!apiKeyInput.trim() && !activeSavedKey)}
          className="elly-btn-primary min-h-[44px] rounded-2xl px-5 py-2 text-sm font-semibold disabled:opacity-50"
        >
          {saving
            ? 'Salvando...'
            : apiKeyInput.trim()
              ? 'Salvar conexão'
              : 'Salvar modelo'}
        </button>
        <button
          type="button"
          disabled={testing || (!apiKeyInput.trim() && !activeSavedKey)}
          onClick={handleTest}
          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-2xl border border-[var(--elly-border)] bg-[var(--elly-bg)] px-4 py-2 text-xs font-medium text-[var(--elly-text)] hover:border-purple-500/50 disabled:opacity-50"
        >
          <Zap className="h-3.5 w-3.5 text-purple-400" />
          {testing ? 'Testando...' : 'Testar conexão'}
        </button>
      </div>
    </form>
  );
};
