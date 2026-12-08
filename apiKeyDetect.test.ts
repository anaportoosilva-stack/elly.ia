import test from 'node:test';
import assert from 'node:assert/strict';
import { detectProviderFromApiKey, getDefaultModelForProvider } from './apiKeyDetect';

test('detectProviderFromApiKey identifies unambiguous provider keys', () => {
  assert.equal(detectProviderFromApiKey('AIzaSyExampleKey123'), 'gemini');
  assert.equal(detectProviderFromApiKey('AQ.Ab8RN6ExampleKey'), 'gemini');
  assert.equal(detectProviderFromApiKey('sk-ant-api03-example'), 'anthropic');
  assert.equal(detectProviderFromApiKey('sk-or-v1-example'), 'openrouter');
  assert.equal(detectProviderFromApiKey('gsk_example123'), 'groq');
  assert.equal(detectProviderFromApiKey('xai-example123'), 'xai');
  // OpenAI e DeepSeek podem compartilhar o prefixo sk-; a escolha manual é necessária.
  assert.equal(detectProviderFromApiKey('sk-proj-example123'), null);
  assert.equal(detectProviderFromApiKey('sk-deepseek-example123'), null);
  assert.equal(detectProviderFromApiKey('custom-bearer-token'), null);
});

test('getDefaultModelForProvider returns valid default models', () => {
  assert.equal(getDefaultModelForProvider('gemini'), 'gemini-3.8-flash');
  assert.equal(
    getDefaultModelForProvider('openrouter'),
    'cognitivecomputations/dolphin-mistral-24b-venice-edition:free',
  );
  assert.equal(getDefaultModelForProvider('openai'), 'gpt-4o');
  assert.equal(getDefaultModelForProvider('anthropic'), 'claude-sonnet-4-20250514');
});
