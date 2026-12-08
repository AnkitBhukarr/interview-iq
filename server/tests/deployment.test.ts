import { afterEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';

process.env.JWT_SECRET = 'deployment-test-secret-longer-than-thirty-two-characters';
const { app } = await import('../src/app.js');

describe('deployment flag', () => {
  afterEach(() => vi.unstubAllEnvs());
  it('tells the website whether this is the free practice demo, without caching', async () => {
    vi.stubEnv('BASIC_DEMO', 'true'); vi.stubEnv('AI_PROVIDER', 'practice');
    const on = await request(app).get('/api/deployment').expect(200);
    expect(on.body).toEqual({ basicDemo: true, ai: false, voice: false });
    expect(on.headers['cache-control']).toBe('no-store');
    vi.stubEnv('BASIC_DEMO', '');
    expect((await request(app).get('/api/deployment').expect(200)).body).toEqual({ basicDemo: false, ai: false, voice: false });
  });
  it('says whether hosted AI and voice answers are on, and treats a broken AI setting as off', async () => {
    vi.stubEnv('BASIC_DEMO', 'true'); vi.stubEnv('AI_PROVIDER', 'compatible'); vi.stubEnv('LLM_BASE_URL', 'https://api.groq.com/openai/v1');
    vi.stubEnv('LLM_GATEWAY_TOKEN', ''); vi.stubEnv('GROQ_API_KEY', 'groq-test-not-real');
    vi.stubEnv('INTERVIEWER_MODEL', 'test-interviewer'); vi.stubEnv('JUDGE_MODEL', 'test-judge'); vi.stubEnv('TRANSCRIPTION_MODEL', '');
    expect((await request(app).get('/api/deployment').expect(200)).body).toEqual({ basicDemo: true, ai: true, voice: false });
    vi.stubEnv('TRANSCRIPTION_MODEL', 'test-whisper');
    expect((await request(app).get('/api/deployment').expect(200)).body).toEqual({ basicDemo: true, ai: true, voice: true });
    vi.stubEnv('GROQ_API_KEY', '');
    expect((await request(app).get('/api/deployment').expect(200)).body).toEqual({ basicDemo: true, ai: false, voice: false });
  });
});
