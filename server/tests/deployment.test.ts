import { afterEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';

process.env.JWT_SECRET = 'deployment-test-secret-longer-than-thirty-two-characters';
const { app } = await import('../src/app.js');

describe('deployment flag', () => {
  afterEach(() => vi.unstubAllEnvs());
  it('tells the website whether this is the free practice demo, without caching', async () => {
    vi.stubEnv('BASIC_DEMO', 'true');
    const on = await request(app).get('/api/deployment').expect(200);
    expect(on.body).toEqual({ basicDemo: true });
    expect(on.headers['cache-control']).toBe('no-store');
    vi.stubEnv('BASIC_DEMO', '');
    expect((await request(app).get('/api/deployment').expect(200)).body).toEqual({ basicDemo: false });
  });
});
