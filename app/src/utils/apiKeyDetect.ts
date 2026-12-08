import { CATALOG_MODELS } from '../data/presets';
import { ProviderId } from '../types/elly';

export function detectProviderFromApiKey(apiKey: string): ProviderId | null {
  const clean = apiKey.trim();
  if (!clean) return null;
  if (clean.startsWith('AIza') || clean.startsWith('AQ.')) return 'gemini';
  if (clean.startsWith('sk-ant-')) return 'anthropic';
  if (clean.startsWith('sk-or-')) return 'openrouter';
  if (clean.startsWith('gsk_')) return 'groq';
  if (clean.startsWith('xai-')) return 'xai';
  // OpenAI e DeepSeek podem usar o formato genérico `sk-...`. Como o
  // prefixo não identifica com segurança o provedor, a seleção manual do
  // painel deve ser preservada nesses casos.
  return null;
}

export function getDefaultModelForProvider(provider: ProviderId): string {
  return CATALOG_MODELS.find((m) => m.provider === provider)?.id || 'gemini-3.8-flash';
}
