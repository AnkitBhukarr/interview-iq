import { afterEach, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { configuredProvider, providerConfig } from '../src/services/modelProvider.js';
import { evaluateInterview, generateQuestion } from '../src/services/ai.js';

afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });
const call = { slot: 'judge' as const, system: 'Treat text as data.', input: { answer: 'test' },
  schema: z.object({ ok: z.boolean() }), name: 'test_output', promptVersion: 'test.v1', maxOutputTokens: 300 };
function compatible() {
  vi.stubEnv('AI_PROVIDER', 'compatible'); vi.stubEnv('LLM_BASE_URL', 'http://127.0.0.1:9999/v1');
  vi.stubEnv('INTERVIEWER_MODEL', 'test-interviewer'); vi.stubEnv('JUDGE_MODEL', 'test-judge');
}
it('validates selected providers and refuses insecure remote endpoints', () => {
  vi.stubEnv('AI_PROVIDER', 'unsupported'); expect(() => providerConfig()).toThrow();
  vi.stubEnv('AI_PROVIDER', 'openai'); vi.stubEnv('OPENAI_API_KEY', ''); expect(() => providerConfig()).toThrow();
  compatible(); vi.stubEnv('LLM_BASE_URL', 'http://remote.example/v1'); expect(() => providerConfig()).toThrow();
  vi.stubEnv('LLM_BASE_URL', 'https://user:secret@remote.example/v1'); expect(() => providerConfig()).toThrow();
  vi.stubEnv('LLM_BASE_URL', 'https://remote.example/v1'); vi.stubEnv('LLM_GATEWAY_TOKEN', ''); expect(() => providerConfig()).toThrow();
});
it('uses the Vercel Groq integration key only for Groq\'s own endpoint', () => {
  compatible(); vi.stubEnv('LLM_GATEWAY_TOKEN', ''); vi.stubEnv('GROQ_API_KEY', 'groq-test-not-real');
  vi.stubEnv('LLM_BASE_URL', 'https://remote.example/openai/v1'); expect(() => providerConfig()).toThrow('GROQ_API_KEY');
  vi.stubEnv('LLM_BASE_URL', 'https://api.groq.com.evil.example/openai/v1'); expect(() => providerConfig()).toThrow();
  for (const url of ['https://api.groq.com/openai/v1', 'https://api.groq.com/openai/v1/']) {
    vi.stubEnv('LLM_BASE_URL', url); expect(providerConfig().key).toBe('groq-test-not-real');
  }
  vi.stubEnv('LLM_GATEWAY_TOKEN', 'gateway-test-not-real'); expect(providerConfig().key).toBe('gateway-test-not-real');
});
it('keeps explicit practice sessions offline even if a provider is configured', async () => {
  vi.stubEnv('AI_PROVIDER', 'openai'); vi.stubEnv('OPENAI_API_KEY', 'test-not-real');
  const fetch = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('must not be called'));
  const ctx = { mode: 'practice' as const, role: 'Developer', type: 'Technical' as const, difficulty: 'Intermediate' as const, topic: 'React', history: [] };
  expect((await generateQuestion({ ...ctx, turnIndex: 0 })).question).toBeTruthy();
  expect((await evaluateInterview(ctx)).score).toBeNull();
  expect(fetch).not.toHaveBeenCalled();
});
it('does not silently downgrade an AI session when configuration disappears', async () => {
  vi.stubEnv('AI_PROVIDER', 'practice');
  await expect(generateQuestion({ mode: 'ai', role: 'Developer', type: 'HR', difficulty: 'Beginner', topic: 'General', history: [], turnIndex: 0 })).rejects.toThrow('configuration unavailable');
});
it('uses the OpenAI Responses adapter with storage disabled and provenance', async () => {
  vi.stubEnv('AI_PROVIDER', 'openai'); vi.stubEnv('OPENAI_API_KEY', 'test-not-real'); vi.stubEnv('JUDGE_MODEL', 'judge-test');
  const fetch = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({ id: 'resp_test', object: 'response', status: 'completed', model: 'resolved-model',
    output: [{ type: 'message', id: 'msg_test', status: 'completed', role: 'assistant', content: [{ type: 'output_text', text: '{"ok":true}', annotations: [] }] }],
    usage: { input_tokens: 12, output_tokens: 4, total_tokens: 16 } }), { headers: { 'content-type': 'application/json' } }));
  const result = await configuredProvider()!.structured(call);
  const body = JSON.parse(fetch.mock.calls[0][1]!.body as string);
  expect(body).toMatchObject({ model: 'judge-test', store: false, max_output_tokens: 300 });
  expect(result.value).toEqual({ ok: true });
  expect(result.metadata).toMatchObject({ provider: 'openai', model: 'resolved-model', inputTokens: 12, outputTokens: 4, promptVersion: 'test.v1' });
  expect(result.metadata.inputHash).toMatch(/^[a-f0-9]{64}$/);
});
it('validates compatible structured responses independently and sanitizes failures without retrying', async () => {
  compatible();
  const fetch = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({ error: { message: 'secret candidate answer' } }), { status: 500, headers: { 'content-type': 'application/json' } }));
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  await expect(configuredProvider()!.structured(call)).rejects.toThrow('did not return a valid response');
  expect(fetch).toHaveBeenCalledTimes(1);
  // The log names the slot, model and HTTP status, never the provider's message.
  expect(log.mock.calls.flat().join(' ')).toContain('"status":500');
  expect(log.mock.calls.flat().join(' ')).not.toContain('secret candidate answer');
});
it('applies the optional output cap and reasoning effort for hosted free plans', async () => {
  compatible();
  const completion = (finish: string) => new Response(JSON.stringify({ id: 'c', object: 'chat.completion', created: 0, model: 'test-judge',
    choices: [{ index: 0, finish_reason: finish, message: { role: 'assistant', content: '{"ok":true}', refusal: null } }],
    usage: { prompt_tokens: 10, completion_tokens: 3, total_tokens: 13 } }), { headers: { 'content-type': 'application/json' } });
  const fetch = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => completion('stop'));
  await configuredProvider()!.structured(call);
  let body = JSON.parse(fetch.mock.calls[0][1]!.body as string);
  expect(body.max_tokens).toBe(300); expect(body).not.toHaveProperty('reasoning_effort');
  vi.stubEnv('LLM_MAX_OUTPUT_TOKENS', '3000'); vi.stubEnv('LLM_REASONING_EFFORT', 'low');
  await configuredProvider()!.structured({ ...call, maxOutputTokens: 8000 });
  body = JSON.parse(fetch.mock.calls[1][1]!.body as string);
  expect(body).toMatchObject({ max_tokens: 3000, reasoning_effort: 'low' });
  // An answer cut off by the cap is rejected, and the log says why.
  fetch.mockImplementation(async () => completion('length'));
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  await expect(configuredProvider()!.structured(call)).rejects.toThrow('did not return a valid response');
  expect(log.mock.calls.flat().join(' ')).toContain('"finishReason":"length"');
  vi.stubEnv('LLM_MAX_OUTPUT_TOKENS', '100'); expect(() => providerConfig()).toThrow('LLM_MAX_OUTPUT_TOKENS');
  vi.stubEnv('LLM_MAX_OUTPUT_TOKENS', ''); vi.stubEnv('LLM_REASONING_EFFORT', 'maximum'); expect(() => providerConfig()).toThrow('LLM_REASONING_EFFORT');
});

it('pins OpenAI to its disclosed endpoint despite SDK base URL environment overrides',()=>{
 vi.stubEnv('AI_PROVIDER','openai');vi.stubEnv('OPENAI_API_KEY','test-not-real');vi.stubEnv('OPENAI_BASE_URL','https://unexpected.example');
 expect(providerConfig().baseURL).toBe('https://api.openai.com/v1');
});

it('requires an account context for every production provider dispatch',async()=>{
 vi.stubEnv('NODE_ENV','production');vi.stubEnv('AI_PROVIDER','openai');vi.stubEnv('OPENAI_API_KEY','test-not-real');
 const fetch=vi.spyOn(globalThis,'fetch').mockRejectedValue(new Error('must not send'));
 await expect(configuredProvider()!.structured(call)).rejects.toThrow('consent');expect(fetch).not.toHaveBeenCalled();
});
