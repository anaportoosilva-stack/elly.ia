import {
  GenerateContentConfig,
  GoogleGenAI,
  HarmBlockThreshold,
  HarmCategory,
} from '@google/genai';
import { AI_PROVIDERS, CATALOG_MODELS, OPENROUTER_FREE_MODELS } from '../src/data/presets';
import { AttachmentItem, ModelInfo, ProviderId } from '../src/types/elly';
import { resolveAndValidateExternalUrl, validateExternalBaseUrl } from './crypto';

export interface ChatTurn {
  role: 'user' | 'assistant';
  content: string;
  attachments?: AttachmentItem[];
}

export type AiQualityMode = 'narrative' | 'fast';

export interface GenerateNarrativeParams {
  provider: ProviderId;
  model: string;
  apiKey: string;
  baseUrl?: string;
  systemInstruction: string;
  history: ChatTurn[];
  temperature?: number;
  maxTokens?: number;
  signal?: AbortSignal;
  totalTimeoutMs?: number;
  qualityMode?: AiQualityMode;
}

export interface StreamStageMetrics {
  connectionMs: number;
  firstTokenMs: number;
  totalStreamMs: number;
}

export interface StreamNarrativeParams extends GenerateNarrativeParams {
  onChunk: (delta: string) => void;
  onMetrics?: (metrics: StreamStageMetrics) => void;
}

export interface ProviderCredentialCandidate {
  keyId?: string;
  provider: ProviderId;
  apiKey: string;
  baseUrl?: string;
  model?: string;
}

export type AiFailureKind =
  | 'authentication'
  | 'quota'
  | 'model'
  | 'endpoint'
  | 'transient'
  | 'safety'
  | 'request'
  | 'unknown';

export interface AiFailureClassification {
  kind: AiFailureKind;
  status: number;
  retryable: boolean;
  affectsKeyHealth: boolean;
  label: string;
}

export function isSafetyBlockError(err: unknown): boolean {
  const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
  return (
    msg.includes('safety:') ||
    msg.includes('prohibited_content') ||
    msg.includes('blocklist') ||
    msg.includes('content_filter')
  );
}

export function isTransientUpstreamError(err: unknown): boolean {
  const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
  return (
    msg.includes('429') ||
    msg.includes('502') ||
    msg.includes('503') ||
    msg.includes('504') ||
    msg.includes('deadline_exceeded') ||
    msg.includes('deadline expired') ||
    msg.includes('timeout') ||
    msg.includes('timed out') ||
    msg.includes('etimedout') ||
    msg.includes('econnreset') ||
    msg.includes('fetch failed') ||
    msg.includes('socket hang up') ||
    msg.includes('unavailable') ||
    msg.includes('high demand') ||
    msg.includes('resource_exhausted') ||
    msg.includes('rate limit')
  );
}

export function isKeyOrProviderFailoverError(err: unknown): boolean {
  const classification = classifyAiFailure(err);
  return classification.retryable;
}

/** Classifica uma falha sem transformar erro de modelo, endpoint ou rede em chave inválida. */
export function classifyAiFailure(err: unknown, _provider?: ProviderId): AiFailureClassification {
  const raw = err instanceof Error ? err.message : String(err || '');
  const lower = raw.toLowerCase();
  if (isSafetyBlockError(err)) {
    return { kind: 'safety', status: 422, retryable: false, affectsKeyHealth: false, label: 'bloqueio de segurança do conteúdo' };
  }
  if (lower.includes('401') || lower.includes('403') || lower.includes('invalid api key') || lower.includes('api_key_invalid') || lower.includes('incorrect api key') || lower.includes('unauthorized') || lower.includes('permission_denied')) {
    return { kind: 'authentication', status: lower.includes('403') ? 403 : 401, retryable: true, affectsKeyHealth: true, label: 'autenticação ou permissão da chave' };
  }
  if (lower.includes('429') || lower.includes('quota') || lower.includes('rate limit') || lower.includes('resource_exhausted') || lower.includes('insufficient_quota')) {
    return { kind: 'quota', status: 429, retryable: true, affectsKeyHealth: true, label: 'cota ou limite temporário do provedor' };
  }
  if (lower.includes('endpoint') || (lower.includes('not found') && lower.includes('chat/completions'))) {
    return { kind: 'endpoint', status: 404, retryable: false, affectsKeyHealth: false, label: 'endpoint incompatível ou não encontrado' };
  }
  if (lower.includes('404') || lower.includes('model_not_found') || lower.includes('model not found')) {
    return { kind: 'model', status: 404, retryable: true, affectsKeyHealth: false, label: 'modelo indisponível para este provedor' };
  }
  if (lower.includes('400') || lower.includes('invalid request') || lower.includes('invalid_argument') || lower.includes('bad request') || lower.includes('payload')) {
    return { kind: 'request', status: 400, retryable: false, affectsKeyHealth: false, label: 'modelo ou formato da requisição incompatível' };
  }
  if (isTransientUpstreamError(err) || lower.includes('500')) {
    return { kind: 'transient', status: lower.includes('504') || lower.includes('timeout') ? 504 : 503, retryable: true, affectsKeyHealth: false, label: 'falha temporária de rede ou serviço' };
  }
  return { kind: 'unknown', status: 502, retryable: false, affectsKeyHealth: false, label: 'erro não identificado do provedor' };
}

function createDeadlineContext(totalTimeoutMs = 46_000, parentSignal?: AbortSignal) {
  const deadlineAt = Date.now() + Math.max(5_000, totalTimeoutMs);
  const controller = new AbortController();

  const onParentAbort = () => {
    controller.abort(parentSignal?.reason || new Error('Solicitação cancelada.'));
  };

  if (parentSignal) {
    if (parentSignal.aborted) {
      onParentAbort();
    } else {
      parentSignal.addEventListener('abort', onParentAbort, { once: true });
    }
  }

  const remainingMs = () => Math.max(0, deadlineAt - Date.now());
  const timer = setTimeout(() => {
    controller.abort(new Error('504 DEADLINE_EXCEEDED: tempo limite global atingido.'));
  }, Math.max(5_000, totalTimeoutMs));

  return {
    signal: controller.signal,
    remainingMs,
    isUserAborted: () => Boolean(parentSignal?.aborted),
    dispose: () => {
      clearTimeout(timer);
      if (parentSignal) {
        parentSignal.removeEventListener('abort', onParentAbort);
      }
    },
  };
}

export function formatAiError(err: unknown, provider: ProviderId): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  const lower = raw.toLowerCase();

  if (
    lower.includes('401') ||
    lower.includes('403') ||
    lower.includes('invalid api key') ||
    lower.includes('api_key_invalid') ||
    lower.includes('incorrect api key') ||
    lower.includes('authentication') ||
    lower.includes('unauthorized') ||
    lower.includes('permission_denied')
  ) {
    return {
      status: 401,
      message: `Chave de API inválida ou sem permissão para ${provider.toUpperCase()}. Verifique sua chave em Perfil > Chave.`,
    };
  }
  if (
    lower.includes('429') ||
    lower.includes('quota') ||
    lower.includes('rate limit') ||
    lower.includes('resource_exhausted') ||
    lower.includes('insufficient_quota')
  ) {
    return {
      status: 429,
      message: `Limite de cota ou requisições atingido no momento. Sua história e memória foram preservadas — tente novamente em instantes ou use outra chave.`,
    };
  }
  if (
    lower.includes('504') ||
    lower.includes('deadline_exceeded') ||
    lower.includes('deadline expired') ||
    lower.includes('etimedout') ||
    lower.includes('timed out') ||
    lower.includes('timeout')
  ) {
    return {
      status: 504,
      message:
        'A resposta demorou além do limite do servidor de IA (504). Tente novamente — sua mensagem e histórico estão salvos.',
    };
  }
  if (lower.includes('503') || lower.includes('unavailable') || lower.includes('high demand')) {
    return {
      status: 503,
      message: `Os servidores de IA estão com alta demanda temporária neste instante. Sua história e memória foram preservadas — tente novamente em alguns segundos.`,
    };
  }
  if (lower.includes('404') || lower.includes('not_found') || lower.includes('model_not_found')) {
    return {
      status: 404,
      message: `O modelo selecionado não está disponível para esta chave. Escolha outro modelo ou verifique sua chave em Perfil > Chave.`,
    };
  }
  if (lower.includes('safety') || lower.includes('blocked') || lower.includes('policy')) {
    return {
      status: 422,
      message:
        'O modelo selecionado não retornou texto para este trecho. Sua história e memória foram preservadas — tente reenviar, gerar outra resposta ou trocar de modelo.',
    };
  }
  return {
    status: 502,
    message: `Erro de comunicação com ${provider.toUpperCase()}: ${raw.slice(0, 220)}. Sua mensagem e histórico estão salvos.`,
  };
}

function resolveOpenAiCompatibleBaseUrl(provider: ProviderId, customBaseUrl?: string): string {
  if (customBaseUrl && customBaseUrl.trim()) {
    return validateExternalBaseUrl(customBaseUrl);
  }
  const def = AI_PROVIDERS.find((p) => p.id === provider);
  if (!def || !def.defaultBaseUrl || def.defaultBaseUrl === 'https://') {
    throw new Error('Informe a URL base (Endpoint) para o provedor personalizado.');
  }
  return def.defaultBaseUrl;
}

export function normalizeChatTurns(history: ChatTurn[]): ChatTurn[] {
  const merged: ChatTurn[] = [];
  for (const turn of history) {
    const content = (turn.content || '').trim();
    const attachments = turn.attachments || [];
    if (!content && attachments.length === 0) continue;

    const prev = merged[merged.length - 1];
    if (prev && prev.role === turn.role) {
      prev.content = [prev.content, content].filter(Boolean).join('\n\n');
      if (attachments.length > 0) {
        prev.attachments = [...(prev.attachments || []), ...attachments];
      }
    } else {
      merged.push({
        role: turn.role,
        content: content || '...',
        attachments: attachments.length > 0 ? [...attachments] : undefined,
      });
    }
  }
  if (merged.length === 0) {
    merged.push({ role: 'user', content: 'Continue a cena.' });
  }
  return merged;
}

export function isVertexExpressApiKey(apiKey: string): boolean {
  return apiKey.trim().startsWith('AQ.');
}

const LEGACY_GEMINI_MODEL_IDS = new Set([
  'gemini-2.5-flash',
  'gemini-2.5-flash-lite',
  'gemini-2.5-pro',
  'gemini-2.0-flash',
  'gemini-2.0-pro',
  'gemini-2.0-flash-thinking',
  'gemini-1.5-flash',
  'gemini-1.5-pro',
  'gemini-pro',
]);

const GEMINI_FALLBACK_MODELS = [
  'gemini-3.8-flash',
  'gemini-4-hydrogen',
  'gemini-3.6-flash',
  'gemini-3.1-flash-lite',
];

export function resolveGeminiModelCandidates(rawModel?: string): string[] {
  const cleaned = (rawModel || '').trim().replace(/^models\//, '');
  const primary = !cleaned || LEGACY_GEMINI_MODEL_IDS.has(cleaned) ? 'gemini-3.8-flash' : cleaned;
  const list = [primary, ...GEMINI_FALLBACK_MODELS];
  return Array.from(new Set(list));
}

export function resolveOpenRouterModelCandidates(rawModel?: string): string[] {
  const cleaned = (rawModel || '').trim();
  const isGeminiLeak = cleaned.startsWith('gemini-') || LEGACY_GEMINI_MODEL_IDS.has(cleaned);
  if (!cleaned || isGeminiLeak) {
    return [...OPENROUTER_FREE_MODELS];
  }
  if (cleaned === 'openrouter/free' || cleaned.endsWith(':free')) {
    return Array.from(new Set([cleaned, ...OPENROUTER_FREE_MODELS]));
  }
  return [cleaned];
}

function isOpenRouterRetryableError(err: unknown): boolean {
  const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
  return (
    msg.includes('404') ||
    msg.includes('429') ||
    msg.includes('502') ||
    msg.includes('503') ||
    msg.includes('504') ||
    msg.includes('overloaded') ||
    msg.includes('rate limit') ||
    msg.includes('unavailable') ||
    msg.includes('no endpoints') ||
    msg.includes('provider returned error') ||
    msg.includes('timeout') ||
    msg.includes('timed out') ||
    msg.includes('resposta vazia')
  );
}

const geminiClientPool = new Map<string, GoogleGenAI>();

function createGeminiClient(apiKey: string, vertexai: boolean, attemptTimeoutMs = 90_000): GoogleGenAI {
  const cleanKey = apiKey.trim();
  const timeoutBucket = Math.max(4_000, Math.min(120_000, Math.round(attemptTimeoutMs / 2000) * 2000));
  const poolKey = `${vertexai ? 'v' : 's'}:${timeoutBucket}:${cleanKey.slice(0, 8)}:${cleanKey.slice(-6)}:${cleanKey.length}`;
  const cached = geminiClientPool.get(poolKey);
  if (cached) return cached;

  const httpOptions = {
    retryOptions: { attempts: 1 },
    timeout: timeoutBucket,
    headers: { 'User-Agent': 'aistudio-build' },
  };
  const client = vertexai
    ? new GoogleGenAI({ apiKey: cleanKey, vertexai: true, httpOptions })
    : new GoogleGenAI({ apiKey: cleanKey, httpOptions });

  if (geminiClientPool.size > 32) {
    const oldest = geminiClientPool.keys().next().value;
    if (oldest) geminiClientPool.delete(oldest);
  }
  geminiClientPool.set(poolKey, client);
  return client;
}

function isGeminiAuthOrEndpointError(err: unknown): boolean {
  const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
  return (
    msg.includes('401') ||
    msg.includes('403') ||
    msg.includes('400') ||
    msg.includes('api_key_invalid') ||
    msg.includes('api key not valid') ||
    msg.includes('permission_denied') ||
    msg.includes('unauthenticated')
  );
}

export function isGeminiModelRetryableError(err: unknown): boolean {
  const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
  return (
    msg.includes('404') ||
    msg.includes('not_found') ||
    msg.includes('no longer available') ||
    msg.includes('503') ||
    msg.includes('504') ||
    msg.includes('deadline_exceeded') ||
    msg.includes('deadline expired') ||
    msg.includes('etimedout') ||
    msg.includes('econnreset') ||
    msg.includes('fetch failed') ||
    msg.includes('socket hang up') ||
    msg.includes('unavailable') ||
    msg.includes('high demand') ||
    msg.includes('429') ||
    msg.includes('resource_exhausted') ||
    msg.includes('quota') ||
    msg.includes('timeout') ||
    msg.includes('timed out') ||
    msg.includes('aborted')
  );
}

const geminiEndpointModeCache = new Map<string, boolean>();
const geminiThinkingUnsupportedModels = new Set<string>();

function getGeminiKeySig(apiKey: string): string {
  const clean = apiKey.trim();
  return `${clean.slice(0, 8)}:${clean.slice(-6)}:${clean.length}`;
}

async function runGeminiWithEndpointFallback<T>(
  apiKey: string,
  fn: (client: GoogleGenAI, isVertex: boolean) => Promise<T>,
  attemptTimeoutMs = 26_000,
): Promise<T> {
  const sig = getGeminiKeySig(apiKey);
  const cachedVertex = geminiEndpointModeCache.get(sig);
  const preferredVertex = cachedVertex ?? false;

  try {
    const result = await fn(createGeminiClient(apiKey, preferredVertex, attemptTimeoutMs), preferredVertex);
    geminiEndpointModeCache.set(sig, preferredVertex);
    return result;
  } catch (primaryErr) {
    if (!isVertexExpressApiKey(apiKey) || !isGeminiAuthOrEndpointError(primaryErr)) {
      throw primaryErr;
    }
    const altVertex = !preferredVertex;
    try {
      const result = await fn(createGeminiClient(apiKey, altVertex, attemptTimeoutMs), altVertex);
      geminiEndpointModeCache.set(sig, altVertex);
      return result;
    } catch {
      throw primaryErr;
    }
  }
}

const MAX_INLINE_PDF_BASE64_CHARS = 16 * 1024 * 1024;

function buildGeminiContents(normalizedHistory: ChatTurn[]) {
  const geminiTurns =
    normalizedHistory[0]?.role === 'assistant'
      ? [{ role: 'user' as const, content: 'Continue considerando o contexto acima.' }, ...normalizedHistory]
      : normalizedHistory;

  return geminiTurns.map((turn) => {
    const parts: Array<
      { text: string } | { inlineData: { mimeType: string; data: string } }
    > = [];
    let textBlock = turn.content;
    const textAttachments = (turn.attachments || []).filter((a) => a.textContent);
    if (textAttachments.length > 0) {
      textBlock +=
        '\n\n[Anexos de texto]:\n' +
        textAttachments.map((a) => `--- ${a.name} ---\n${a.textContent}`).join('\n');
    }
    if (textBlock.trim()) {
      parts.push({ text: textBlock });
    }
    for (const att of turn.attachments || []) {
      const isImage = att.mimeType.startsWith('image/');
      const isPdf = att.mimeType === 'application/pdf' || /\.pdf$/i.test(att.name);
      if (att.dataUrl && (isImage || isPdf)) {
        const base64 = att.dataUrl.split(',')[1];
        if (base64 && (!isPdf || base64.length <= MAX_INLINE_PDF_BASE64_CHARS)) {
          parts.push({
            inlineData: {
              mimeType: isPdf ? 'application/pdf' : att.mimeType,
              data: base64,
            },
          });
        }
      }
    }
    if (parts.length === 0) {
      parts.push({ text: '...' });
    }
    return {
      role: turn.role === 'assistant' ? 'model' : 'user',
      parts,
    };
  });
}

export function buildGeminiConfig(params: {
  model: string;
  systemInstruction: string;
  temperature?: number;
  maxTokens?: number;
  threshold: HarmBlockThreshold;
  disableThinking: boolean;
  signal?: AbortSignal;
}): GenerateContentConfig {
  const isGemini4 = params.model.startsWith('gemini-4-');
  const cfg: GenerateContentConfig = {
    systemInstruction: params.systemInstruction,
    safetySettings: [
      { category: HarmCategory.HARM_CATEGORY_HARASSMENT, threshold: params.threshold },
      { category: HarmCategory.HARM_CATEGORY_HATE_SPEECH, threshold: params.threshold },
      { category: HarmCategory.HARM_CATEGORY_SEXUALLY_EXPLICIT, threshold: params.threshold },
      { category: HarmCategory.HARM_CATEGORY_DANGEROUS_CONTENT, threshold: params.threshold },
    ],
  };
  if (!isGemini4) {
    cfg.temperature = params.temperature ?? 0.85;
    if (params.disableThinking) {
      cfg.thinkingConfig = { thinkingBudget: 0 };
    }
  }
  if (params.maxTokens && params.maxTokens > 0) {
    cfg.maxOutputTokens = params.maxTokens;
  }
  if (params.signal) {
    cfg.abortSignal = params.signal;
  }
  return cfg;
}

function buildAnthropicMessages(normalizedHistory: ChatTurn[]) {
  const anthropicTurns =
    normalizedHistory[0]?.role === 'assistant'
      ? [{ role: 'user' as const, content: 'Continue considerando o contexto acima.' }, ...normalizedHistory]
      : normalizedHistory;
  return anthropicTurns.map((turn) => {
    const contentBlocks: Array<Record<string, unknown>> = [];
    let textBlock = turn.content;
    const textAttachments = (turn.attachments || []).filter((a) => a.textContent);
    if (textAttachments.length > 0) {
      textBlock +=
        '\n\n[Anexos]:\n' +
        textAttachments.map((a) => `--- ${a.name} ---\n${a.textContent}`).join('\n');
    }
    for (const att of turn.attachments || []) {
      const isImage = att.mimeType.startsWith('image/');
      const isPdf = att.mimeType === 'application/pdf' || /\.pdf$/i.test(att.name);
      if (att.dataUrl && isImage) {
        const base64 = att.dataUrl.split(',')[1];
        if (base64) {
          contentBlocks.push({
            type: 'image',
            source: { type: 'base64', media_type: att.mimeType, data: base64 },
          });
        }
      } else if (att.dataUrl && isPdf) {
        const base64 = att.dataUrl.split(',')[1];
        if (base64 && base64.length <= MAX_INLINE_PDF_BASE64_CHARS) {
          contentBlocks.push({
            type: 'document',
            source: { type: 'base64', media_type: 'application/pdf', data: base64 },
          });
        }
      }
    }
    contentBlocks.push({ type: 'text', text: textBlock || '...' });
    return {
      role: turn.role === 'assistant' ? 'assistant' : 'user',
      content: contentBlocks,
    };
  });
}

function buildOpenAiMessages(systemInstruction: string, normalizedHistory: ChatTurn[]) {
  return [
    { role: 'system', content: systemInstruction },
    ...normalizedHistory.map((turn) => {
      let textBlock = turn.content;
      const textAttachments = (turn.attachments || []).filter((a) => a.textContent);
      if (textAttachments.length > 0) {
        textBlock +=
          '\n\n[Anexos]:\n' +
          textAttachments.map((a) => `--- ${a.name} ---\n${a.textContent}`).join('\n');
      }
      const imageAtts = (turn.attachments || []).filter(
        (a) => a.dataUrl && a.mimeType.startsWith('image/'),
      );
      if (imageAtts.length > 0) {
        return {
          role: turn.role,
          content: [
            { type: 'text', text: textBlock || '...' },
            ...imageAtts.map((img) => ({
              type: 'image_url',
              image_url: { url: img.dataUrl },
            })),
          ],
        };
      }
      return { role: turn.role, content: textBlock || '...' };
    }),
  ];
}

function compactOpenAiText(value: string, maxChars: number): string {
  if (value.length <= maxChars) return value;
  const head = Math.max(80, Math.floor(maxChars * 0.62));
  const tail = Math.max(40, maxChars - head - 62);
  return `${value.slice(0, head)}\n[trecho intermediário omitido apenas nesta requisição]\n${value.slice(-tail)}`;
}

/** Limita apenas o payload enviado ao provedor; o histórico persistido permanece intacto. */
function prepareOpenAiRequest(
  messages: ReturnType<typeof buildOpenAiMessages>,
  provider: ProviderId,
  requestedMaxTokens?: number,
): { messages: ReturnType<typeof buildOpenAiMessages>; maxTokens?: number } {
  if (provider !== 'groq') return { messages, maxTokens: requestedMaxTokens };

  const totalCharBudget = 24_000;
  const system = messages[0];
  const systemContent = typeof system.content === 'string' ? system.content : '';
  const compactedSystem = { ...system, content: compactOpenAiText(systemContent, 14_000) };
  const compactedTurns = messages.slice(1).map((message) => {
    if (typeof message.content === 'string') {
      return { ...message, content: compactOpenAiText(message.content, 5_500) };
    }
    const text = (message.content as Array<{ type: string; text?: string }>)
      .filter((part) => part.type === 'text')
      .map((part) => (typeof part.text === 'string' ? part.text : ''))
      .join('\n');
    return { ...message, content: compactOpenAiText(text || '...', 5_500) };
  });

  const kept: typeof compactedTurns = [];
  let used = JSON.stringify(compactedSystem).length;
  for (let i = compactedTurns.length - 1; i >= 0; i -= 1) {
    const turn = compactedTurns[i];
    const cost = JSON.stringify(turn).length;
    if (kept.length > 0 && used + cost > totalCharBudget) break;
    kept.unshift(turn);
    used += cost;
  }
  if (kept.length < compactedTurns.length) {
    kept.unshift({
      role: 'user',
      content: '[Continuidade: turnos antigos permanecem salvos, mas foram reduzidos nesta requisição para caber no limite do modelo.]',
    });
  }

  return {
    messages: [compactedSystem, ...kept] as ReturnType<typeof buildOpenAiMessages>,
    maxTokens: Math.min(requestedMaxTokens && requestedMaxTokens > 0 ? requestedMaxTokens : 1_800, 1_800),
  };
}

export async function generateWithProvider(params: GenerateNarrativeParams): Promise<string> {
  const {
    provider,
    model: rawModel,
    apiKey,
    baseUrl,
    systemInstruction,
    history,
    temperature,
    maxTokens,
    signal,
    qualityMode = 'narrative',
    totalTimeoutMs = qualityMode === 'fast' ? 35_000 : 90_000,
  } = params;

  const cleanedModel = (rawModel || '').trim().replace(/^models\//, '');
  const model =
    provider === 'gemini'
      ? resolveGeminiModelCandidates(cleanedModel)[0]
      : cleanedModel;

  const normalizedHistory = normalizeChatTurns(history);

  if (!apiKey) {
    throw new Error(
      `Nenhuma chave configurada para o provedor ${provider.toUpperCase()}. Adicione sua própria chave em Perfil > Configurações de IA.`,
    );
  }

  const deadline = createDeadlineContext(totalTimeoutMs, signal);

  try {
    if (provider === 'gemini') {
      const contents = buildGeminiContents(normalizedHistory);
      const modelCandidates = resolveGeminiModelCandidates(rawModel);
      let lastError: unknown;

      for (let modelIdx = 0; modelIdx < modelCandidates.length; modelIdx++) {
        const candidateModel = modelCandidates[modelIdx];
        if (deadline.remainingMs() < 2_000) break;
        const hasMoreModels = modelIdx < modelCandidates.length - 1;
        let currentThreshold = HarmBlockThreshold.OFF;
        // Quality above speed: keep thinking/reasoning enabled for narrative generation; only disable for background fast extraction
        let useFastNoThinking =
          qualityMode === 'fast' &&
          !candidateModel.startsWith('gemini-4-') &&
          !geminiThinkingUnsupportedModels.has(candidateModel);

        for (let attempt = 0; attempt < 2; attempt++) {
          if (deadline.signal.aborted) {
            throw deadline.isUserAborted()
              ? new Error('Solicitação cancelada.')
              : new Error('504 DEADLINE_EXCEEDED: tempo limite global atingido.');
          }
          const remainingNow = deadline.remainingMs();
          const perAttemptCap =
            qualityMode === 'fast'
              ? hasMoreModels
                ? Math.min(18_000, Math.max(8_000, Math.floor(remainingNow * 0.55)))
                : 26_000
              : hasMoreModels
                ? Math.min(60_000, Math.max(20_000, Math.floor(remainingNow * 0.65)))
                : 85_000;
          const attemptTimeoutMs = Math.min(perAttemptCap, Math.max(4_000, remainingNow - 500));

          const attemptController = new AbortController();
          const onGlobalAbort = () => attemptController.abort(deadline.signal.reason);
          deadline.signal.addEventListener('abort', onGlobalAbort, { once: true });
          const attemptTimer = setTimeout(() => {
            attemptController.abort(new Error('504 DEADLINE_EXCEEDED: tempo limite da tentativa atingido.'));
          }, attemptTimeoutMs);

          try {
            const response = await runGeminiWithEndpointFallback(
              apiKey,
              (ai) =>
                ai.models.generateContent({
                  model: candidateModel,
                  contents,
                  config: buildGeminiConfig({
                    model: candidateModel,
                    systemInstruction,
                    temperature,
                    maxTokens,
                    threshold: currentThreshold,
                    disableThinking: useFastNoThinking,
                    signal: attemptController.signal,
                  }),
                }),
              attemptTimeoutMs,
            );

            let text = '';
            try {
              text = response.text?.trim() || '';
            } catch {
              text = '';
            }
            if (!text) {
              const candidateParts = response.candidates?.[0]?.content?.parts;
              if (Array.isArray(candidateParts)) {
                text = candidateParts
                  .map((p) => (typeof (p as { text?: string }).text === 'string' ? (p as { text: string }).text : ''))
                  .join('')
                  .trim();
              }
            }
            if (!text) {
              const finishReason = response.candidates?.[0]?.finishReason;
              if (finishReason === 'SAFETY' || finishReason === 'PROHIBITED_CONTENT' || finishReason === 'BLOCKLIST') {
                throw new Error(`SAFETY: ${finishReason}`);
              }
              throw new Error('O modelo Gemini retornou uma resposta vazia.');
            }
            return text;
          } catch (err) {
            if (deadline.isUserAborted()) throw err;
            if (isSafetyBlockError(err)) throw err;
            lastError = err;
            const lowerErr = (err instanceof Error ? err.message : String(err)).toLowerCase();
            if (useFastNoThinking && lowerErr.includes('400') && lowerErr.includes('thinking')) {
              geminiThinkingUnsupportedModels.add(candidateModel);
              useFastNoThinking = false;
              continue;
            }
            if (
              currentThreshold === HarmBlockThreshold.OFF &&
              lowerErr.includes('400') &&
              (lowerErr.includes('threshold') || lowerErr.includes('safety'))
            ) {
              currentThreshold = HarmBlockThreshold.BLOCK_NONE;
              continue;
            }
            if (!isGeminiModelRetryableError(err) || deadline.remainingMs() < 3_000) {
              throw err;
            }
            break;
          } finally {
            clearTimeout(attemptTimer);
            deadline.signal.removeEventListener('abort', onGlobalAbort);
          }
        }
      }
      throw lastError instanceof Error ? lastError : new Error('Nenhum modelo Gemini disponível respondeu no momento.');
    }

    if (provider === 'anthropic') {
      const messages = buildAnthropicMessages(normalizedHistory);
      const resp = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        signal: deadline.signal,
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': apiKey,
          'anthropic-version': '2023-06-01',
        },
        body: JSON.stringify({
          model,
          max_tokens: maxTokens && maxTokens > 0 ? maxTokens : 8192,
          temperature: temperature ?? 0.85,
          system: systemInstruction,
          messages,
        }),
      });

      const data = (await resp.json().catch(() => ({}))) as Record<string, unknown>;
      if (!resp.ok) {
        const errObj = data.error as { message?: string } | undefined;
        throw new Error(`${resp.status} ${errObj?.message || resp.statusText}`);
      }
      const contentArr = data.content as Array<{ type: string; text?: string }> | undefined;
      const text = contentArr
        ?.filter((b) => b.type === 'text' && b.text)
        .map((b) => b.text)
        .join('\n')
        .trim();
      if (!text) throw new Error('Resposta vazia da Anthropic.');
      return text;
    }

    // OpenAI, OpenRouter, Groq, DeepSeek, Mistral, xAI, and Custom OpenAI-compatible endpoints
    const resolvedBase = await resolveAndValidateExternalUrl(
      resolveOpenAiCompatibleBaseUrl(provider, baseUrl),
    );
    const endpoint = resolvedBase.endsWith('/chat/completions')
      ? resolvedBase
      : `${resolvedBase}/chat/completions`;

    const prepared = prepareOpenAiRequest(buildOpenAiMessages(systemInstruction, normalizedHistory), provider, maxTokens);
    const messages = prepared.messages;
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    };
    if (provider === 'openrouter') {
      headers['X-Title'] = 'ELLY.ia';
    }

    let candidateModels =
      provider === 'openrouter' ? resolveOpenRouterModelCandidates(model) : [model];
    let lastOpenAiError: unknown;

    for (let idx = 0; idx < candidateModels.length; idx++) {
      if (deadline.remainingMs() < 2_000) break;
      const candidateModel = candidateModels[idx];
      const isReasoningModel = /^(o1|o3|o4|gpt-5)(-|$)/.test(candidateModel);
      const requestBody: Record<string, unknown> = {
        model: candidateModel,
        messages,
      };
      if (!isReasoningModel) {
        requestBody.temperature = temperature ?? 0.85;
      }
      if (prepared.maxTokens && prepared.maxTokens > 0) {
        requestBody.max_tokens = prepared.maxTokens;
      }

      try {
        const resp = await fetch(endpoint, {
          method: 'POST',
          signal: deadline.signal,
          headers,
          body: JSON.stringify(requestBody),
        });

        const data = (await resp.json().catch(() => ({}))) as Record<string, unknown>;
        if (!resp.ok) {
          const errObj = data.error as { message?: string } | undefined;
          throw new Error(`${resp.status} ${errObj?.message || resp.statusText}`);
        }
        const completion = extractOpenAiCompletionText(data);
        const text = completion.text;
        if (!text) {
          if (completion.finishReason === 'content_filter') {
            throw new Error('SAFETY: content_filter');
          }
          if (completion.finishReason === 'length') {
            throw new Error(
              `O modelo ${candidateModel} atingiu o limite de tokens antes de produzir texto. Reduza o contexto ou aumente o limite de saída.`,
            );
          }
          throw new Error(`O provedor ${provider} retornou resposta vazia para o modelo ${candidateModel}.`);
        }
        return text;
      } catch (err) {
        if (deadline.isUserAborted() || isSafetyBlockError(err)) throw err;
        lastOpenAiError = err;
        const lowerError = err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase();
        if (
          provider !== 'openrouter' &&
          (lowerError.includes('404') || lowerError.includes('model_not_found') || lowerError.includes('does not exist')) &&
          idx === candidateModels.length - 1 &&
          deadline.remainingMs() >= 4_000
        ) {
          try {
            const liveModels = await fetchProviderModels({ provider, apiKey, baseUrl });
            const discovered = liveModels
              .map((item) => item.id)
              .filter((id) => Boolean(id) && !candidateModels.includes(id));
            if (discovered.length > 0) {
              candidateModels = [...candidateModels, ...discovered.reverse()];
            }
          } catch {
            // Keep the original model error if model discovery is unavailable.
          }
        }
        const hasNext = idx < candidateModels.length - 1;
        const canRetryDiscoveredModel =
          hasNext &&
          provider !== 'openrouter' &&
          (lowerError.includes('404') || lowerError.includes('model_not_found') || lowerError.includes('does not exist'));
        if (
          hasNext &&
          ((provider === 'openrouter' && isOpenRouterRetryableError(err)) || canRetryDiscoveredModel) &&
          deadline.remainingMs() >= 2_500
        ) {
          continue;
        }
        throw err;
      }
    }
    throw lastOpenAiError instanceof Error
      ? lastOpenAiError
      : new Error(`Erro ao chamar ${provider}.`);
  } finally {
    deadline.dispose();
  }
}

async function consumeSseLines(
  body: ReadableStream<Uint8Array>,
  onEventData: (dataStr: string) => void,
  signal?: AbortSignal,
): Promise<void> {
  const reader = body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';

  try {
    while (true) {
      if (signal?.aborted) break;
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() || '';
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed || !trimmed.startsWith('data:')) continue;
        onEventData(trimmed.slice(5).trim());
      }
    }
    if (buffer.trim().startsWith('data:')) {
      onEventData(buffer.trim().slice(5).trim());
    }
  } finally {
    try {
      reader.releaseLock();
    } catch {
      // ignore
    }
  }
}

function extractOpenAiCompletionText(data: Record<string, unknown>): {
  text: string;
  finishReason?: string;
} {
  const choices = Array.isArray(data.choices) ? data.choices : [];
  const choice = (choices[0] || {}) as {
    finish_reason?: string;
    text?: unknown;
    message?: {
      content?: unknown;
      output_text?: unknown;
      text?: unknown;
    };
  };
  const content = choice.message?.content ?? choice.message?.output_text ?? choice.message?.text ?? choice.text;
  const text = Array.isArray(content)
    ? content
        .map((part) => {
          if (typeof part === 'string') return part;
          if (part && typeof part === 'object' && typeof (part as { text?: unknown }).text === 'string') {
            return (part as { text: string }).text;
          }
          return '';
        })
        .join('')
        .trim()
    : typeof content === 'string'
      ? content.trim()
      : '';
  return { text, finishReason: choice.finish_reason };
}

export async function generateStreamWithProvider(params: StreamNarrativeParams): Promise<string> {
  const {
    provider,
    model: rawModel,
    apiKey,
    baseUrl,
    systemInstruction,
    history,
    temperature,
    maxTokens,
    signal,
    qualityMode = 'narrative',
    totalTimeoutMs = qualityMode === 'fast' ? 40_000 : 120_000,
    onChunk,
    onMetrics,
  } = params;

  const cleanedModel = (rawModel || '').trim().replace(/^models\//, '');
  const model =
    provider === 'gemini' ? resolveGeminiModelCandidates(cleanedModel)[0] : cleanedModel;
  const normalizedHistory = normalizeChatTurns(history);

  if (!apiKey) {
    throw new Error(
      `Nenhuma chave configurada para o provedor ${provider.toUpperCase()}. Adicione sua própria chave em Perfil > Configurações de IA.`,
    );
  }

  const deadline = createDeadlineContext(totalTimeoutMs, signal);
  const streamStartPerf = performance.now();
  let connectionMs = 0;
  let firstTokenMs = 0;
  const emitTrackedChunk = (delta: string) => {
    if (firstTokenMs === 0) {
      firstTokenMs = Math.round((performance.now() - streamStartPerf) * 100) / 100;
    }
    onChunk(delta);
  };
  const reportMetrics = () => {
    if (!onMetrics) return;
    const totalStreamMs = Math.round((performance.now() - streamStartPerf) * 100) / 100;
    onMetrics({
      connectionMs: connectionMs || firstTokenMs || totalStreamMs,
      firstTokenMs: firstTokenMs || totalStreamMs,
      totalStreamMs,
    });
  };

  try {
    if (provider === 'gemini') {
      const contents = buildGeminiContents(normalizedHistory);
      const modelCandidates = resolveGeminiModelCandidates(rawModel);
      let lastError: unknown;

      for (const candidateModel of modelCandidates) {
        if (deadline.remainingMs() < 2_000) break;
        let currentThreshold = HarmBlockThreshold.OFF;
        // Quality above speed: preserve model thinking/reasoning for narrative streaming
        let useFastNoThinking =
          qualityMode === 'fast' &&
          !candidateModel.startsWith('gemini-4-') &&
          !geminiThinkingUnsupportedModels.has(candidateModel);

        for (let attempt = 0; attempt < 2; attempt++) {
          if (deadline.signal.aborted) {
            throw deadline.isUserAborted()
              ? new Error('Solicitação cancelada.')
              : new Error('504 DEADLINE_EXCEEDED: tempo limite global atingido.');
          }
          const maxAttemptCap = qualityMode === 'fast' ? 26_000 : 95_000;
          const attemptTimeoutMs = Math.min(maxAttemptCap, Math.max(4_000, deadline.remainingMs() - 500));
          let emitted = '';
          try {
            await runGeminiWithEndpointFallback(
              apiKey,
              async (ai) => {
                const connStart = performance.now();
                const streamResp = await ai.models.generateContentStream({
                  model: candidateModel,
                  contents,
                  config: buildGeminiConfig({
                    model: candidateModel,
                    systemInstruction,
                    temperature,
                    maxTokens,
                    threshold: currentThreshold,
                    disableThinking: useFastNoThinking,
                    signal: deadline.signal,
                  }),
                });
                connectionMs = Math.round((performance.now() - connStart) * 100) / 100;

                let usage: { promptTokenCount?: number; candidatesTokenCount?: number; totalTokenCount?: number; cachedContentTokenCount?: number } | undefined;
                for await (const chunk of streamResp) {
                  if (deadline.signal.aborted) break;
                  if (chunk.usageMetadata) usage = chunk.usageMetadata;
                  let delta = '';
                  try {
                    delta = chunk.text || '';
                  } catch {
                    delta = '';
                  }
                  if (!delta) {
                    const parts = chunk.candidates?.[0]?.content?.parts;
                    if (Array.isArray(parts)) {
                      delta = parts
                        .map((p) => (typeof (p as { text?: string }).text === 'string' ? (p as { text: string }).text : ''))
                        .join('');
                    }
                  }
                  if (delta) {
                    emitted += delta;
                    emitTrackedChunk(delta);
                  }
                }
                if (usage) {
                  // Telemetria de consumo: sem conteúdo, apenas contagens, para localizar o que pesa no prompt.
                  console.info(
                    `[ELLY.ia][tokens] model=${candidateModel} prompt=${usage.promptTokenCount ?? '?'} output=${usage.candidatesTokenCount ?? '?'} total=${usage.totalTokenCount ?? '?'} cached=${usage.cachedContentTokenCount ?? 0} systemChars=${systemInstruction.length} turns=${contents.length}`,
                  );
                }
              },
              attemptTimeoutMs,
            );

            if (deadline.isUserAborted()) return emitted.trim();
            const finalText = emitted.trim();
            if (!finalText) {
              throw new Error('O modelo Gemini retornou uma resposta vazia.');
            }
            reportMetrics();
            return finalText;
          } catch (err) {
            if (deadline.isUserAborted() || isSafetyBlockError(err)) throw err;
            if (emitted.trim().length > 0) {
              throw err;
            }
            lastError = err;
            const lowerErr = (err instanceof Error ? err.message : String(err)).toLowerCase();
            if (useFastNoThinking && lowerErr.includes('400') && lowerErr.includes('thinking')) {
              geminiThinkingUnsupportedModels.add(candidateModel);
              useFastNoThinking = false;
              continue;
            }
            if (
              currentThreshold === HarmBlockThreshold.OFF &&
              lowerErr.includes('400') &&
              (lowerErr.includes('threshold') || lowerErr.includes('safety'))
            ) {
              currentThreshold = HarmBlockThreshold.BLOCK_NONE;
              continue;
            }
            if (!isGeminiModelRetryableError(err) || deadline.remainingMs() < 3_000) {
              throw err;
            }
            break;
          }
        }
      }
      throw lastError instanceof Error ? lastError : new Error('Nenhum modelo Gemini disponível respondeu no momento.');
    }

    if (provider === 'anthropic') {
      const messages = buildAnthropicMessages(normalizedHistory);
      const connStart = performance.now();
      const resp = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        signal: deadline.signal,
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': apiKey,
          'anthropic-version': '2023-06-01',
        },
        body: JSON.stringify({
          model,
          max_tokens: maxTokens && maxTokens > 0 ? maxTokens : 8192,
          temperature: temperature ?? 0.85,
          system: systemInstruction,
          messages,
          stream: true,
        }),
      });
      connectionMs = Math.round((performance.now() - connStart) * 100) / 100;

      if (!resp.ok || !resp.body) {
        const data = (await resp.json().catch(() => ({}))) as Record<string, unknown>;
        const errObj = data.error as { message?: string } | undefined;
        throw new Error(`${resp.status} ${errObj?.message || resp.statusText}`);
      }

      let fullText = '';
      await consumeSseLines(
        resp.body,
        (dataStr) => {
          if (!dataStr || dataStr === '[DONE]') return;
          try {
            const parsed = JSON.parse(dataStr) as {
              type?: string;
              delta?: { type?: string; text?: string };
              error?: { message?: string };
            };
            if (parsed.error?.message) {
              throw new Error(parsed.error.message);
            }
            if (parsed.type === 'content_block_delta' && parsed.delta?.type === 'text_delta' && parsed.delta.text) {
              fullText += parsed.delta.text;
              emitTrackedChunk(parsed.delta.text);
            }
          } catch (parseErr) {
            if (parseErr instanceof Error && !parseErr.message.includes('JSON')) throw parseErr;
          }
        },
        deadline.signal,
      );
      const trimmed = fullText.trim();
      if (!trimmed && !deadline.signal.aborted) throw new Error('Resposta vazia da Anthropic.');
      reportMetrics();
      return trimmed;
    }

    // OpenAI-compatible SSE streaming
    const resolvedBase = await resolveAndValidateExternalUrl(
      resolveOpenAiCompatibleBaseUrl(provider, baseUrl),
    );
    const endpoint = resolvedBase.endsWith('/chat/completions')
      ? resolvedBase
      : `${resolvedBase}/chat/completions`;
    const prepared = prepareOpenAiRequest(buildOpenAiMessages(systemInstruction, normalizedHistory), provider, maxTokens);
    const messages = prepared.messages;
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    };
    if (provider === 'openrouter') {
      headers['X-Title'] = 'ELLY.ia';
    }

    let candidateModels =
      provider === 'openrouter' ? resolveOpenRouterModelCandidates(model) : [model];
    let lastStreamError: unknown;

    for (let idx = 0; idx < candidateModels.length; idx++) {
      if (deadline.remainingMs() < 2_000) break;
      const candidateModel = candidateModels[idx];
      const isReasoningModel = /^(o1|o3|o4|gpt-5)(-|$)/.test(candidateModel);
      const requestBody: Record<string, unknown> = {
        model: candidateModel,
        messages,
        stream: true,
      };
      if (!isReasoningModel) {
        requestBody.temperature = temperature ?? 0.85;
      }
      if (prepared.maxTokens && prepared.maxTokens > 0) {
        requestBody.max_tokens = prepared.maxTokens;
      }

      let fullText = '';
      try {
        const connStart = performance.now();
        const resp = await fetch(endpoint, {
          method: 'POST',
          signal: deadline.signal,
          headers,
          body: JSON.stringify(requestBody),
        });
        connectionMs = Math.round((performance.now() - connStart) * 100) / 100;

        if (!resp.ok || !resp.body) {
          const data = (await resp.json().catch(() => ({}))) as Record<string, unknown>;
          const errObj = data.error as { message?: string } | undefined;
          throw new Error(`${resp.status} ${errObj?.message || resp.statusText}`);
        }

        const contentType = resp.headers.get('content-type') || '';
        if (!contentType.includes('text/event-stream')) {
          const data = (await resp.json().catch(() => ({}))) as Record<string, unknown>;
          const completion = extractOpenAiCompletionText(data);
          const fallbackText = completion.text;
          if (fallbackText) {
            emitTrackedChunk(fallbackText);
            reportMetrics();
            return fallbackText;
          }
          if (completion.finishReason === 'length') {
            throw new Error(
              `O modelo ${candidateModel} atingiu o limite de tokens antes de produzir texto. Reduza o contexto ou aumente o limite de saída.`,
            );
          }
          throw new Error(`O provedor ${provider} retornou resposta vazia para o modelo ${candidateModel}.`);
        }

        await consumeSseLines(
          resp.body,
          (dataStr) => {
            if (!dataStr || dataStr === '[DONE]') return;
            try {
              const parsed = JSON.parse(dataStr) as {
                choices?: Array<{ delta?: { content?: string }; finish_reason?: string }>;
                error?: { message?: string };
              };
              if (parsed.error?.message) throw new Error(parsed.error.message);
              const delta = parsed.choices?.[0]?.delta?.content;
              if (delta) {
                fullText += delta;
                emitTrackedChunk(delta);
              }
              if (parsed.choices?.[0]?.finish_reason === 'content_filter' && !fullText) {
                throw new Error('SAFETY: content_filter');
              }
            } catch (parseErr) {
              if (parseErr instanceof Error && !parseErr.message.includes('JSON')) throw parseErr;
            }
          },
          deadline.signal,
        );

        const trimmed = fullText.trim();
        if (!trimmed && !deadline.signal.aborted) {
          throw new Error(`O provedor ${provider} retornou resposta vazia.`);
        }
        reportMetrics();
        return trimmed;
      } catch (err) {
        if (deadline.isUserAborted() || isSafetyBlockError(err) || fullText.trim().length > 0) throw err;
        lastStreamError = err;
        const lowerError = err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase();
        if (
          provider !== 'openrouter' &&
          (lowerError.includes('404') || lowerError.includes('model_not_found') || lowerError.includes('does not exist')) &&
          idx === candidateModels.length - 1 &&
          deadline.remainingMs() >= 4_000
        ) {
          try {
            const liveModels = await fetchProviderModels({ provider, apiKey, baseUrl });
            const discovered = liveModels
              .map((item) => item.id)
              .filter((id) => Boolean(id) && !candidateModels.includes(id));
            if (discovered.length > 0) {
              candidateModels = [...candidateModels, ...discovered.reverse()];
            }
          } catch {
            // Keep the original model error if model discovery is unavailable.
          }
        }
        const hasNext = idx < candidateModels.length - 1;
        const canRetryDiscoveredModel =
          hasNext &&
          provider !== 'openrouter' &&
          (lowerError.includes('404') || lowerError.includes('model_not_found') || lowerError.includes('does not exist'));
        if (
          hasNext &&
          ((provider === 'openrouter' && isOpenRouterRetryableError(err)) || canRetryDiscoveredModel) &&
          deadline.remainingMs() >= 2_500
        ) {
          continue;
        }
        throw err;
      }
    }
    throw lastStreamError instanceof Error
      ? lastStreamError
      : new Error(`Erro ao transmitir resposta de ${provider}.`);
  } finally {
    deadline.dispose();
  }
}

export async function executeAiWithFailover(params: {
  candidates: ProviderCredentialCandidate[];
  systemInstruction: string;
  history: ChatTurn[];
  temperature?: number;
  maxTokens?: number;
  signal?: AbortSignal;
  totalTimeoutMs?: number;
  qualityMode?: AiQualityMode;
  onCandidateError?: (candidate: ProviderCredentialCandidate, error: unknown) => void | Promise<void>;
}): Promise<{ text: string; provider: ProviderId; model: string; keyId?: string }> {
  const {
    candidates,
    systemInstruction,
    history,
    temperature,
    maxTokens,
    signal,
    qualityMode = 'narrative',
    totalTimeoutMs = qualityMode === 'fast' ? 35_000 : 90_000,
    onCandidateError,
  } = params;
  if (candidates.length === 0) {
    throw new Error('Nenhuma chave API configurada. Adicione sua chave em Perfil > Chave.');
  }

  const startAt = Date.now();
  let lastErr: unknown;

  for (let i = 0; i < candidates.length; i++) {
    const c = candidates[i];
    const remaining = Math.max(0, totalTimeoutMs - (Date.now() - startAt));
    if (remaining < 3_000 || signal?.aborted) break;

    const chosenModel =
      (c.model || '').trim() ||
      CATALOG_MODELS.find((m) => m.provider === c.provider)?.id ||
      'gemini-3.8-flash';

    try {
      const text = await generateWithProvider({
        provider: c.provider,
        model: chosenModel,
        apiKey: c.apiKey,
        baseUrl: c.baseUrl,
        systemInstruction,
        history,
        temperature,
        maxTokens,
        signal,
        totalTimeoutMs: remaining,
        qualityMode,
      });
      return { text, provider: c.provider, model: chosenModel, keyId: c.keyId };
    } catch (err) {
      lastErr = err;
      await onCandidateError?.(c, err);
      if (signal?.aborted || !isKeyOrProviderFailoverError(err)) {
        throw err;
      }
    }
  }

  throw lastErr instanceof Error ? lastErr : new Error('Nenhum provedor configurado respondeu.');
}

export async function executeAiStreamWithFailover(params: {
  candidates: ProviderCredentialCandidate[];
  systemInstruction: string;
  history: ChatTurn[];
  temperature?: number;
  maxTokens?: number;
  signal?: AbortSignal;
  totalTimeoutMs?: number;
  qualityMode?: AiQualityMode;
  onChunk: (delta: string) => void;
  onCandidateError?: (candidate: ProviderCredentialCandidate, error: unknown) => void | Promise<void>;
}): Promise<{ text: string; provider: ProviderId; model: string; keyId?: string; metrics?: StreamStageMetrics }> {
  const {
    candidates,
    systemInstruction,
    history,
    temperature,
    maxTokens,
    signal,
    qualityMode = 'narrative',
    totalTimeoutMs = qualityMode === 'fast' ? 40_000 : 120_000,
    onChunk,
    onCandidateError,
  } = params;

  if (candidates.length === 0) {
    throw new Error('Nenhuma chave API configurada. Adicione sua chave em Perfil > Chave.');
  }

  const startAt = Date.now();
  let lastErr: unknown;

  for (let i = 0; i < candidates.length; i++) {
    const c = candidates[i];
    const remaining = Math.max(0, totalTimeoutMs - (Date.now() - startAt));
    if (remaining < 3_000 || signal?.aborted) break;

    const chosenModel =
      (c.model || '').trim() ||
      CATALOG_MODELS.find((m) => m.provider === c.provider)?.id ||
      'gemini-3.8-flash';

    let emittedAny = false;
    let streamMetrics: StreamStageMetrics | undefined;
    try {
      const text = await generateStreamWithProvider({
        provider: c.provider,
        model: chosenModel,
        apiKey: c.apiKey,
        baseUrl: c.baseUrl,
        systemInstruction,
        history,
        temperature,
        maxTokens,
        signal,
        totalTimeoutMs: remaining,
        qualityMode,
        onChunk: (delta) => {
          emittedAny = true;
          onChunk(delta);
        },
        onMetrics: (m) => {
          streamMetrics = m;
        },
      });
      return { text, provider: c.provider, model: chosenModel, metrics: streamMetrics, keyId: c.keyId };
    } catch (err) {
      lastErr = err;
      await onCandidateError?.(c, err);
      if (emittedAny || signal?.aborted || !isKeyOrProviderFailoverError(err)) {
        throw err;
      }
    }
  }

  throw lastErr instanceof Error ? lastErr : new Error('Nenhum provedor configurado respondeu.');
}

export async function fetchProviderModels(params: {
  provider: ProviderId;
  apiKey: string;
  baseUrl?: string;
}): Promise<ModelInfo[]> {
  const { provider, apiKey, baseUrl } = params;
  const curated = CATALOG_MODELS.filter((m) => m.provider === provider);
  if (!apiKey) return curated;

  try {
    if (provider === 'gemini') {
      const resp = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey.trim())}`,
      );
      if (resp.ok) {
        const data = (await resp.json()) as {
          models?: Array<{
            name: string;
            displayName?: string;
            inputTokenLimit?: number;
            supportedGenerationMethods?: string[];
          }>;
        };
        const liveModels: ModelInfo[] = (data.models || [])
          .filter((m) => m.supportedGenerationMethods?.includes('generateContent'))
          .map((m) => {
            const id = m.name.replace(/^models\//, '');
            const existing = curated.find((c) => c.id === id);
            if (existing) return existing;
            return {
              id,
              name: m.displayName || id,
              provider: 'gemini',
              tier: id.includes('pro') ? 'avancado' : 'equilibrado',
              speed: id.includes('lite') || id.includes('flash') ? 'Rápida' : 'Equilibrada',
              contextWindow: m.inputTokenLimit ? `${Math.round(m.inputTokenLimit / 1000)}K tokens` : '1M tokens',
              capability: 'Modelo dinâmico carregado da sua conta Google AI Studio',
              costNote: 'Sua chave Gemini',
              available: true,
            };
          });
        const merged = [...curated];
        for (const lm of liveModels) {
          if (!merged.some((c) => c.id === lm.id)) merged.push(lm);
        }
        return merged;
      }

      if (isVertexExpressApiKey(apiKey)) {
        const vResp = await fetch(
          'https://aiplatform.googleapis.com/v1beta1/publishers/google/models',
          { headers: { 'x-goog-api-key': apiKey.trim() } },
        );
        if (!vResp.ok) return curated;
        const data = (await vResp.json()) as {
          publisherModels?: Array<{ name?: string; versionId?: string }>;
        };
        const liveVertex: ModelInfo[] = (data.publisherModels || [])
          .map((m) => {
            const rawName = m.name || '';
            const id = rawName.split('/').pop() || '';
            if (!id || !id.includes('gemini')) return null;
            const existing = curated.find((c) => c.id === id);
            if (existing) return existing;
            return {
              id,
              name: id,
              provider: 'gemini' as const,
              tier: id.includes('pro') ? ('avancado' as const) : ('equilibrado' as const),
              speed: id.includes('lite') || id.includes('flash') ? 'Rápida' : 'Equilibrada',
              contextWindow: '1M tokens',
              capability: 'Modelo carregado da sua chave Vertex Express',
              costNote: 'Sua chave pessoal',
              available: true,
            };
          })
          .filter((x): x is ModelInfo => Boolean(x));
        const merged = [...curated];
        for (const lm of liveVertex) {
          if (!merged.some((c) => c.id === lm.id)) merged.push(lm);
        }
        return merged;
      }
      return curated;
    }

    if (provider === 'anthropic') {
      const resp = await fetch('https://api.anthropic.com/v1/models', {
        headers: {
          'x-api-key': apiKey,
          'anthropic-version': '2023-06-01',
        },
      });
      if (!resp.ok) return curated;
      const data = (await resp.json()) as { data?: Array<{ id: string; display_name?: string }> };
      const live: ModelInfo[] = (data.data || []).map((m) => ({
        id: m.id,
        name: m.display_name || m.id,
        provider: 'anthropic',
        tier: m.id.includes('haiku') ? 'economico' : 'qualidade',
        speed: m.id.includes('haiku') ? 'Muito rápida' : 'Equilibrada',
        contextWindow: '200K tokens',
        capability: 'Carregado dinamicamente da API Anthropic',
        costNote: 'Sua chave Anthropic',
        available: true,
      }));
      return live.length > 0 ? live : curated;
    }

    const resolvedBase = await resolveAndValidateExternalUrl(
      resolveOpenAiCompatibleBaseUrl(provider, baseUrl),
    );
    const modelsUrl = `${resolvedBase.replace(/\/chat\/completions$/, '')}/models`;
    const resp = await fetch(modelsUrl, {
      headers: { Authorization: `Bearer ${apiKey}` },
    });
    if (!resp.ok) return curated;
    const data = (await resp.json()) as { data?: Array<{ id: string; name?: string; context_length?: number }> };
    const rawList = (data.data || [])
      .filter((m) => {
        if (provider === 'openai') {
          return /^(gpt-|o1|o3|o4|chatgpt)/.test(m.id);
        }
        return true;
      });
    const live: ModelInfo[] = rawList.map((m) => {
      const found = curated.find((c) => c.id === m.id);
      if (found) return found;
      return {
        id: m.id,
        name: m.name || m.id,
        provider,
        tier: 'equilibrado',
        speed: 'Variável',
        contextWindow: m.context_length ? `${Math.round(m.context_length / 1000)}K tokens` : 'Variável',
        capability: `Modelo disponível via ${provider.toUpperCase()}`,
        costNote: 'Sua chave',
        available: true,
      };
    });
    const merged = [...curated];
    for (const item of live) {
      if (!merged.some((c) => c.id === item.id)) merged.push(item);
    }
    return merged;
  } catch {
    return curated;
  }
}

export async function testProviderKey(params: {
  provider: ProviderId;
  apiKey: string;
  baseUrl?: string;
  model?: string;
}): Promise<{ ok: boolean; message: string; modelsCount: number }> {
  const { provider, apiKey, baseUrl, model } = params;
  if (provider === 'anthropic') {
    const resp = await fetch('https://api.anthropic.com/v1/models', {
      headers: {
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
      },
    });
    if (!resp.ok) {
      throw new Error(`${resp.status} Falha na autenticação Anthropic`);
    }
    const data = (await resp.json()) as { data?: unknown[] };
    return {
      ok: true,
      message: 'Conexão com Anthropic verificada com sucesso!',
      modelsCount: data.data?.length ?? 0,
    };
  }

  if (provider === 'gemini') {
    const cleanKey = apiKey.trim();
    const listResp = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(cleanKey)}`,
    );
    if (listResp.ok) {
      const data = (await listResp.json()) as { models?: unknown[] };
      return {
        ok: true,
        message: 'Conexão com Google AI Studio verificada com sucesso!',
        modelsCount: data.models?.length ?? 0,
      };
    }

    if (isVertexExpressApiKey(cleanKey)) {
      const testModel = resolveGeminiModelCandidates(model)[0];
      try {
        const res = await createGeminiClient(cleanKey, true).models.generateContent({
          model: testModel,
          contents: 'Responda apenas: OK',
        });
        const okText = res.text?.trim() || res.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
        if (okText) {
          return {
            ok: true,
            message: 'Conexão com Google Gemini verificada com sucesso!',
            modelsCount: 1,
          };
        }
      } catch {
        // Fall through to report primary Google AI Studio error
      }
    }

    const errJson = (await listResp.json().catch(() => ({}))) as { error?: { message?: string } };
    throw new Error(`${listResp.status} ${errJson.error?.message || 'API_KEY_INVALID'}`);
  }

  // OpenRouter auth/key endpoint verifies actual API key validity
  const resolvedBase = await resolveAndValidateExternalUrl(
    resolveOpenAiCompatibleBaseUrl(provider, baseUrl),
  );
  if (provider === 'openrouter' && resolvedBase.includes('openrouter.ai')) {
    const keyResp = await fetch('https://openrouter.ai/api/v1/auth/key', {
      headers: { Authorization: `Bearer ${apiKey}` },
    });
    if (!keyResp.ok) {
      throw new Error(`${keyResp.status} Chave OpenRouter inválida ou sem permissão.`);
    }
    return {
      ok: true,
      message: 'Conexão com OpenRouter verificada com sucesso!',
      modelsCount: OPENROUTER_FREE_MODELS.length,
    };
  }

  // OpenAI-compatible check via /models or tiny completion fallback
  const modelsUrl = `${resolvedBase.replace(/\/chat\/completions$/, '')}/models`;
  const resp = await fetch(modelsUrl, {
    headers: { Authorization: `Bearer ${apiKey}` },
  });
  if (resp.ok) {
    const data = (await resp.json().catch(() => ({}))) as { data?: unknown[] };
    return {
      ok: true,
      message: `Conexão com ${provider.toUpperCase()} verificada com sucesso!`,
      modelsCount: data.data?.length ?? 0,
    };
  }
  // Some custom endpoints only expose /chat/completions without /models
  if (resp.status === 404 && model) {
    await generateWithProvider({
      provider,
      model,
      apiKey,
      baseUrl: resolvedBase,
      systemInstruction: 'Responda apenas OK.',
      history: [{ role: 'user', content: 'OK' }],
      maxTokens: 16,
    });
    return {
      ok: true,
      message: `Endpoint ${provider.toUpperCase()} respondeu com sucesso!`,
      modelsCount: 1,
    };
  }
  throw new Error(`${resp.status} Falha ao autenticar em ${provider.toUpperCase()}`);
}
