import assert from 'node:assert/strict';
import test from 'node:test';
import { GEMINI_MODELS, runGemini, validateServiceRequest } from './gemini.mjs';

const request = {
  action: 'generate',
  prompt: 'Create a hello world program',
  to: 'python',
};
const success = () => new Response(JSON.stringify({
  candidates: [{
    content: {
      parts: [{ text: JSON.stringify({ code: 'print("hello")', notes: [], warnings: [] }) }],
    },
  }],
}), { status: 200 });

test('uses Gemini 3.6 Flash when Hydrogen is temporarily unavailable', async () => {
  const models = [];
  const result = await runGemini(request, {
    apiKey: 'test-key',
    fetchImpl: async (url) => {
      models.push(new URL(url).pathname.split('/').at(-1).split(':')[0]);
      return models.length === 1
        ? new Response('{}', { status: 503 })
        : success();
    },
  });

  assert.deepEqual(models, GEMINI_MODELS);
  assert.equal(result.code, 'print("hello")');
});

test('keeps the API key in the request header, not the URL', async () => {
  let calledUrl;
  let sentKey;
  await runGemini(request, {
    apiKey: 'test-key',
    fetchImpl: async (url, options) => {
      calledUrl = String(url);
      sentKey = options.headers['x-goog-api-key'];
      return success();
    },
  });

  assert.equal(sentKey, 'test-key');
  assert.equal(calledUrl.includes('test-key'), false);
  assert.equal(new URL(calledUrl).search, '');
});

test('does not retry invalid credentials against the fallback model', async () => {
  let calls = 0;
  await assert.rejects(
    runGemini(request, {
      apiKey: 'test-key',
      fetchImpl: async () => {
        calls += 1;
        return new Response('{}', { status: 403 });
      },
    }),
    (error) => error.code === 'AI_AUTH_FAILED',
  );
  assert.equal(calls, 1);
});

test('accepts each newly supported language for generation and translation', () => {
  const languages = [
    'assembly', 'sql', 'matlab', 'objectivec', 'perl', 'bash', 'haskell',
    'r', 'lua', 'ruby', 'dart', 'scala', 'elixir',
  ];

  for (const language of languages) {
    assert.equal(
      validateServiceRequest({
        action: 'generate',
        prompt: 'Create a hello world program',
        to: language,
      }),
      true,
      `${language} generation`,
    );
    assert.equal(
      validateServiceRequest({
        action: 'translate',
        code: 'hello',
        from: 'python',
        to: language,
      }),
      true,
      `${language} translation`,
    );
  }
});
