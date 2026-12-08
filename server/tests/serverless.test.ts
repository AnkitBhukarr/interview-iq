import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';

// The Vercel Function entry (api/index.js -> src/serverless.ts) runs the same Express app with no worker loop:
// it connects on first use and drains queued work after each response.
process.env.JWT_SECRET = 'serverless-test-secret-longer-than-thirty-two-characters';
process.env.CLIENT_ORIGIN = 'http://127.0.0.1:5173';
process.env.AI_PROVIDER = 'practice';
delete process.env.MONGODB_URI;
const { default: handler } = await import('../src/serverless.js');

let mongo: MongoMemoryServer;
beforeAll(async () => { mongo = await MongoMemoryServer.create(); }, 120_000);
afterAll(async () => { await mongoose.disconnect(); await mongo?.stop(); delete process.env.CRON_SECRET; });

describe('Vercel Function entry', () => {
  it('answers 503 without leaking details while configuration is missing, then recovers once it is set', async () => {
    const failed = await request(handler).get('/api/health').expect(503);
    expect(failed.headers['cache-control']).toBe('no-store');
    expect(failed.body.error).toMatch(/starting up or unavailable/);
    expect(JSON.stringify(failed.body)).not.toMatch(/MONGODB_URI/);
    process.env.MONGODB_URI = mongo.getUri('serverless');
    expect((await request(handler).get('/api/health').expect(200)).body).toMatchObject({ ok: true, database: 'connected' });
  });

  it('processes answers without a worker loop: each response drains the queue', async () => {
    const agent = request.agent(handler);
    await agent.post('/api/auth/register').send({ name: 'Function Tester', email: `fn-${Date.now()}@example.test`, password: 'function-test-password' }).expect(201);
    const created = (await agent.post('/api/interviews').send({ role: 'Developer', type: 'Technical', difficulty: 'Beginner', topic: 'React', totalQuestions: 2 }).expect(201)).body;
    const id = created.interview._id;
    expect(id).toBeTruthy();
    await agent.post(`/api/interviews/${id}/answer`).send({ answer: 'State lives in components and flows down through props.', questionIndex: 0, submissionId: 'fn-1' }).expect(202);
    // The drain started after the answer's response; polling (as the browser does) sees the next question.
    let state: { processingState?: string; turns?: unknown[] } = {};
    for (let i = 0; i < 50 && state.processingState !== 'ready'; i++) {
      const body = (await agent.get(`/api/interviews/${id}`).expect(200)).body;
      state = body.interview;
      if (state.processingState !== 'ready') await new Promise(r => setTimeout(r, 100));
    }
    expect(state.processingState).toBe('ready');
    expect(state.turns).toHaveLength(1);
  }, 20_000); // registration hashing and polling need more than 5 s when the whole suite runs in parallel

  it('runs the daily cron drain only with the configured secret', async () => {
    delete process.env.CRON_SECRET;
    await request(handler).get('/api/internal/drain').expect(404);
    process.env.CRON_SECRET = 'cron-secret-for-tests-longer-than-thirty-two-chars';
    await request(handler).get('/api/internal/drain').set('Authorization', 'Bearer wrong').expect(404);
    await request(handler).get('/api/internal/drain').set('Authorization', `Bearer ${process.env.CRON_SECRET}`).expect(204);
  });
});
