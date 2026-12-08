import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatAiError,
  generateWithProvider,
  isVertexExpressApiKey,
  normalizeChatTurns,
  classifyAiFailure,
} from './aiProviders';

test('normalizeChatTurns merges consecutive same-role turns after retries/errors', () => {
  const turns = normalizeChatTurns([
    { role: 'user', content: 'Primeira tentativa' },
    { role: 'user', content: 'Segunda tentativa' },
    { role: 'assistant', content: 'Resposta 1' },
    { role: 'assistant', content: 'Complemento' },
    { role: 'user', content: 'Terceira fala' },
  ]);

  assert.equal(turns.length, 3);
  assert.equal(turns[0].role, 'user');
  assert.match(turns[0].content, /Primeira tentativa[\s\S]*Segunda tentativa/);
  assert.equal(turns[1].role, 'assistant');
  assert.match(turns[1].content, /Resposta 1[\s\S]*Complemento/);
  assert.equal(turns[2].role, 'user');
});

test('isVertexExpressApiKey detects AQ. Express Mode keys vs AIza Studio keys', () => {
  assert.equal(isVertexExpressApiKey('AQ.Ab8RN6abcdef'), true);
  assert.equal(isVertexExpressApiKey('  AQ.Test1234  '), true);
  assert.equal(isVertexExpressApiKey('AIzaSyTest1234'), false);
});

test('generateWithProvider routes AQ. keys with quality-first narrative mode (thinking enabled + quality fallback) and supports explicit fast mode', async () => {
  const originalFetch = globalThis.fetch;
  try {
    const requestedUrls: string[] = [];
    const capturedBodies: Array<Record<string, unknown>> = [];
    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      requestedUrls.push(url);
      capturedBodies.push(JSON.parse(String(init?.body || '{}')) as Record<string, unknown>);
      if (url.includes('gemini-3.8-flash')) {
        return new Response(
          JSON.stringify({
            error: { code: 503, message: 'This model is currently experiencing high demand.', status: 'UNAVAILABLE' },
          }),
          { status: 503, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                role: 'model',
                parts: [{ text: 'Narrador: Resposta recebida via Google AI Studio.' }],
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }) as typeof fetch;

    const text = await generateWithProvider({
      provider: 'gemini',
      model: 'gemini-2.5-flash',
      apiKey: 'AQ.Ab8RN6TestKey123',
      systemInstruction: 'Você é a ELLY.ia.',
      history: [{ role: 'user', content: 'Olá' }],
    });

    assert.equal(text, 'Narrador: Resposta recebida via Google AI Studio.');
    assert.match(requestedUrls[0], /^https:\/\/generativelanguage\.googleapis\.com\//);
    assert.match(requestedUrls[0], /gemini-3\.8-flash/);
    assert.match(requestedUrls[1], /gemini-4-hydrogen/);
    // Narrative mode must NOT disable thinking on primary model
    const firstGenConfig = capturedBodies[0].generationConfig as
      | { thinkingConfig?: { thinkingBudget?: number } }
      | undefined;
    assert.equal(firstGenConfig?.thinkingConfig, undefined);
    const safetySettings = capturedBodies[1].safetySettings as Array<{ category: string; threshold: string }>;
    assert.equal(Array.isArray(safetySettings), true);
    assert.equal(safetySettings.length, 4);
    assert.equal(safetySettings.every((s) => s.threshold === 'OFF'), true);

    // Explicit fast mode (used by background memory extraction) keeps thinkingBudget=0 on 3.8-flash
    capturedBodies.length = 0;
    globalThis.fetch = (async (_input: string | URL | Request, init?: RequestInit) => {
      capturedBodies.push(JSON.parse(String(init?.body || '{}')) as Record<string, unknown>);
      return new Response(
        JSON.stringify({
          candidates: [{ content: { role: 'model', parts: [{ text: '{"memories":[]}' }] } }],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }) as typeof fetch;

    await generateWithProvider({
      provider: 'gemini',
      model: 'gemini-3.8-flash',
      apiKey: 'AQ.Ab8RN6TestKey123',
      systemInstruction: 'Extrator rápido',
      history: [{ role: 'user', content: 'Extraia' }],
      qualityMode: 'fast',
    });
    const fastGenConfig = capturedBodies[0].generationConfig as
      | { thinkingConfig?: { thinkingBudget?: number } }
      | undefined;
    assert.equal(fastGenConfig?.thinkingConfig?.thinkingBudget, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('generateWithProvider calls OpenAI-compatible endpoints cleanly and parses string or array responses', async () => {
  const originalFetch = globalThis.fetch;
  try {
    let capturedBody: Record<string, unknown> = {};
    globalThis.fetch = (async (_url: string | URL | Request, init?: RequestInit) => {
      capturedBody = JSON.parse(String(init?.body || '{}')) as Record<string, unknown>;
      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: [{ type: 'text', text: 'Narrador: A porta se abriu devagar.' }],
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }) as typeof fetch;

    const text = await generateWithProvider({
      provider: 'openai',
      model: 'gpt-4o-mini',
      apiKey: 'sk-test-123456',
      systemInstruction: 'Você é a ELLY.ia.',
      history: [{ role: 'user', content: 'Oi' }],
      temperature: 0.85,
    });

    assert.equal(text, 'Narrador: A porta se abriu devagar.');
    assert.equal(capturedBody.model, 'gpt-4o-mini');
    assert.equal(capturedBody.temperature, 0.85);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('generateWithProvider discovers a live model after a provider reports the configured model as missing', async () => {
  const originalFetch = globalThis.fetch;
  try {
    const requests: string[] = [];
    let completionCalls = 0;
    globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
      const target = typeof url === 'string' ? url : url instanceof URL ? url.toString() : url.url;
      requests.push(`${target} ${String(init?.body || '')}`);
      if (target.endsWith('/chat/completions') && completionCalls++ === 0) {
        return new Response(
          JSON.stringify({ error: { message: 'The model `old-model` does not exist' } }),
          { status: 404, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (target.endsWith('/models')) {
        return new Response(
          JSON.stringify({ data: [{ id: 'live-groq-model' }] }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(
        JSON.stringify({ choices: [{ message: { content: 'Resposta com modelo live' } }] }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }) as typeof fetch;

    const result = await generateWithProvider({
      provider: 'custom',
      model: 'old-model',
      apiKey: 'gsk_test_key',
      baseUrl: 'https://api.example.com/v1',
      systemInstruction: 'Sistema',
      history: [{ role: 'user', content: 'Teste' }],
    });
    assert.equal(result, 'Resposta com modelo live');
    assert.equal(requests.length, 3);
    assert.match(requests[1], /\/models/);
    assert.match(requests[2], /live-groq-model/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('generateWithProvider omits temperature for OpenAI reasoning models and prefixes assistant-first Anthropic history', async () => {
  const originalFetch = globalThis.fetch;
  try {
    let openaiBody: Record<string, unknown> = {};
    globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
      const target = String(url);
      const parsed = JSON.parse(String(init?.body || '{}')) as Record<string, unknown>;
      if (target.includes('anthropic.com')) {
        openaiBody = parsed;
        return new Response(
          JSON.stringify({
            content: [{ type: 'text', text: 'Dante: Eu estava esperando você.' }],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      openaiBody = parsed;
      return new Response(
        JSON.stringify({
          choices: [{ message: { content: 'Resposta o3' } }],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }) as typeof fetch;

    const r1 = await generateWithProvider({
      provider: 'openai',
      model: 'o3-mini',
      apiKey: 'sk-test-123456',
      systemInstruction: 'Sistema',
      history: [{ role: 'user', content: 'Teste' }],
      temperature: 0.9,
    });
    assert.equal(r1, 'Resposta o3');
    assert.equal('temperature' in openaiBody, false);

    const r2 = await generateWithProvider({
      provider: 'anthropic',
      model: 'claude-sonnet-4-20250514',
      apiKey: 'sk-ant-test-123456',
      systemInstruction: 'Sistema',
      history: [{ role: 'assistant', content: 'Cena de abertura do cinema.' }],
    });
    assert.equal(r2, 'Dante: Eu estava esperando você.');
    const sentMessages = openaiBody.messages as Array<{ role: string }>;
    assert.equal(sentMessages[0].role, 'user');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('formatAiError maps 401, 404, 429 and safety blocks to clear Portuguese messages', () => {
  assert.equal(formatAiError(new Error('401 Unauthorized'), 'gemini').status, 401);
  assert.equal(formatAiError(new Error('404 model_not_found'), 'openai').status, 404);
  assert.equal(formatAiError(new Error('429 rate limit exceeded'), 'groq').status, 429);
  assert.equal(formatAiError(new Error('SAFETY: PROHIBITED_CONTENT'), 'gemini').status, 422);
});

test('classifyAiFailure separates key failures from model, endpoint and network failures', () => {
  const model = classifyAiFailure(new Error('404 model_not_found'), 'groq');
  assert.equal(model.kind, 'model');
  assert.equal(model.retryable, true);
  assert.equal(model.affectsKeyHealth, false);

  const endpoint = classifyAiFailure(new Error('404 endpoint /v1/chat/completions not found'), 'groq');
  assert.equal(endpoint.kind, 'endpoint');
  assert.equal(endpoint.affectsKeyHealth, false);

  const network = classifyAiFailure(new Error('fetch failed: ECONNRESET'), 'gemini');
  assert.equal(network.kind, 'transient');
  assert.equal(network.retryable, true);
  assert.equal(network.affectsKeyHealth, false);

  const quota = classifyAiFailure(new Error('429 quota exceeded'), 'groq');
  assert.equal(quota.kind, 'quota');
  assert.equal(quota.affectsKeyHealth, true);

  const auth = classifyAiFailure(new Error('401 invalid api key'), 'groq');
  assert.equal(auth.kind, 'authentication');
  assert.equal(auth.affectsKeyHealth, true);
});

test('generateWithProvider falls back across OpenRouter free models when primary is unavailable and sets X-Title', async () => {
  const originalFetch = globalThis.fetch;
  try {
    const requestedModels: string[] = [];
    let capturedHeaders: Record<string, string> = {};
    globalThis.fetch = (async (_url: string | URL | Request, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body || '{}')) as { model?: string };
      requestedModels.push(String(body.model || ''));
      capturedHeaders = (init?.headers as Record<string, string>) || {};
      if (body.model === 'cognitivecomputations/dolphin-mistral-24b-venice-edition:free') {
        return new Response(
          JSON.stringify({ error: { code: 503, message: 'Provider overloaded' } }),
          { status: 503, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(
        JSON.stringify({
          choices: [{ message: { content: 'Narrador: Cena continuada com Hermes.' } }],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }) as typeof fetch;

    const text = await generateWithProvider({
      provider: 'openrouter',
      model: '',
      apiKey: 'sk-or-v1-test-key',
      systemInstruction: 'Você é a ELLY.ia.',
      history: [{ role: 'user', content: 'Continue' }],
    });

    assert.equal(text, 'Narrador: Cena continuada com Hermes.');
    assert.deepEqual(requestedModels, [
      'cognitivecomputations/dolphin-mistral-24b-venice-edition:free',
      'nousresearch/hermes-3-llama-3.1-405b:free',
    ]);
    assert.equal(capturedHeaders['X-Title'], 'ELLY.ia');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('resolveGeminiModelCandidates keeps gemini-4-hydrogen valid and buildGeminiConfig omits temperature and thinkingBudget on Gemini 4', async () => {
  const { HarmBlockThreshold } = await import('@google/genai');
  const { buildGeminiConfig, resolveGeminiModelCandidates } = await import('./aiProviders');

  const cands = resolveGeminiModelCandidates('gemini-4-hydrogen');
  assert.equal(cands[0], 'gemini-4-hydrogen');

  const cfg4 = buildGeminiConfig({
    model: 'gemini-4-hydrogen',
    systemInstruction: 'Sistema',
    temperature: 0.9,
    threshold: HarmBlockThreshold.OFF,
    disableThinking: true,
  });
  assert.equal('temperature' in cfg4, false);
  assert.equal('thinkingConfig' in cfg4, false);
});

test('executeAiWithFailover rotates across keys on 429/503 but NEVER fails over on SAFETY blocks', async () => {
  const { executeAiWithFailover } = await import('./aiProviders');
  const originalFetch = globalThis.fetch;
  try {
    let calls = 0;
    globalThis.fetch = (async (_url: string | URL | Request, init?: RequestInit) => {
      calls += 1;
      const auth = String((init?.headers as Record<string, string>)?.Authorization || '');
      if (auth.includes('key-1')) {
        return new Response(
          JSON.stringify({ error: { message: '429 quota exceeded' } }),
          { status: 429, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(
        JSON.stringify({ choices: [{ message: { content: 'Sucesso na chave 2' } }] }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }) as typeof fetch;

    const okRes = await executeAiWithFailover({
      candidates: [
        { provider: 'openai', apiKey: 'key-1', model: 'gpt-4o-mini' },
        { provider: 'openai', apiKey: 'key-2', model: 'gpt-4o-mini' },
      ],
      systemInstruction: 'Sistema',
      history: [{ role: 'user', content: 'Oi' }],
    });
    assert.equal(okRes.text, 'Sucesso na chave 2');
    assert.equal(calls, 2);

    // Safety block must abort immediately without trying candidate 2
    let safetyCalls = 0;
    globalThis.fetch = (async () => {
      safetyCalls += 1;
      return new Response(
        JSON.stringify({
          choices: [{ finish_reason: 'content_filter', message: { content: '' } }],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }) as typeof fetch;

    await assert.rejects(
      () =>
        executeAiWithFailover({
          candidates: [
            { provider: 'openai', apiKey: 'key-1', model: 'gpt-4o-mini' },
            { provider: 'openai', apiKey: 'key-2', model: 'gpt-4o-mini' },
          ],
          systemInstruction: 'Sistema',
          history: [{ role: 'user', content: 'Teste' }],
        }),
      /SAFETY/,
    );
    assert.equal(safetyCalls, 1);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
