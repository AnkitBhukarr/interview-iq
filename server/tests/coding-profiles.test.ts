import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createServer, type IncomingMessage } from 'node:http';
import type { AddressInfo } from 'node:net';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { CodingProfile } from '../src/models/CodingProfile.js';
import { codeforcesRank, parseHandle, streaks } from '../src/services/codingProfiles.js';

process.env.JWT_SECRET = 'coding-profiles-test-secret-longer-than-thirty-two-characters';
const { app } = await import('../src/app.js');

// Stand-ins for LeetCode's GraphQL endpoint, the Codeforces API and the GitHub API.
const DAY = 86_400_000;
const midnight = (daysAgo: number) => Math.floor((Date.now() - daysAgo * DAY) / DAY) * DAY / 1000;
const seen: { url: string; body: string; headers: IncomingMessage['headers'] }[] = [];
let leetcodeDown = false;
let busyCalls = 0;
const fake = createServer(async (req, res) => {
  let body = '';
  for await (const chunk of req) body += chunk;
  seen.push({ url: req.url!, body, headers: req.headers });
  const url = new URL(req.url!, 'http://fake');
  const json = (status: number, value: unknown) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(value)); };
  if (url.pathname === '/graphql') {
    if (leetcodeDown) { res.writeHead(403, { 'Content-Type': 'text/html' }); res.end('<html>blocked</html>'); return; }
    const username = JSON.parse(body).variables.username;
    if (username !== 'asha_codes') { json(200, { errors: [{ message: 'That user does not exist.' }], data: { matchedUser: null, userContestRanking: null, allQuestionsCount: [] } }); return; }
    json(200, { data: {
      matchedUser: { profile: { ranking: 120345 }, submitStatsGlobal: { acSubmissionNum: [{ difficulty: 'All', count: 150 }, { difficulty: 'Easy', count: 70 }, { difficulty: 'Medium', count: 65 }, { difficulty: 'Hard', count: 15 }] },
        submissionCalendar: JSON.stringify({ [midnight(0)]: 3, [midnight(1)]: 2, [midnight(500)]: 9 }) },
      userContestRanking: { rating: 1612.4, attendedContestsCount: 9, topPercentage: 24.5 },
      allQuestionsCount: [{ difficulty: 'All', count: 3400 }, { difficulty: 'Easy', count: 850 }, { difficulty: 'Medium', count: 1780 }, { difficulty: 'Hard', count: 770 }],
    } });
    return;
  }
  if (url.pathname.startsWith('/cf/')) {
    const handle = url.searchParams.get('handle');
    if (handle === 'busy' && busyCalls++ === 0) { json(503, { status: 'FAILED', comment: 'Call limit exceeded' }); return; }
    if (handle !== 'asha.cf' && handle !== 'busy') { json(400, { status: 'FAILED', comment: `handle: User with handle ${handle} not found` }); return; }
    if (url.pathname === '/cf/user.rating') { json(200, { status: 'OK', result: [{ newRating: 1350 }, { newRating: 1650 }, { newRating: 1520 }] }); return; }
    const now = Math.floor(Date.now() / 1000);
    const sub = (contestId: number, index: string, verdict: string, daysAgo: number, tags: string[]) => ({ creationTimeSeconds: now - daysAgo * 86400, verdict, problem: { contestId, index, tags } });
    json(200, { status: 'OK', result: [
      sub(1, 'A', 'OK', 0, ['greedy', 'math']), sub(1, 'A', 'OK', 0, ['greedy', 'math']), sub(1, 'B', 'WRONG_ANSWER', 3, ['dp']),
      sub(2, 'C', 'OK', 3, ['dp', '*special']), sub(3, 'D', 'OK', 800, ['graphs']),
    ] });
    return;
  }
  if (url.pathname === '/gh/users/asha-dev') { json(200, { public_repos: 12, followers: 8, created_at: '2021-03-04T10:00:00Z' }); return; }
  if (url.pathname === '/gh/users/asha-dev/repos') {
    json(200, [{ fork: false, language: 'TypeScript', stargazers_count: 5 }, { fork: false, language: 'TypeScript', stargazers_count: 2 },
      { fork: false, language: 'Python', stargazers_count: 1 }, { fork: true, language: 'C', stargazers_count: 900 }]);
    return;
  }
  json(404, { message: 'Not Found' });
});

let mongo: MongoMemoryServer;
beforeAll(async () => {
  await new Promise<void>(resolve => fake.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${(fake.address() as AddressInfo).port}`;
  Object.assign(process.env, { LEETCODE_GRAPHQL_URL: `${base}/graphql`, CODEFORCES_API_URL: `${base}/cf`, GITHUB_API_URL: `${base}/gh` });
  mongo = await MongoMemoryServer.create(); await mongoose.connect(mongo.getUri());
}, 120_000);
afterAll(async () => { await mongoose.disconnect(); await mongo?.stop(); fake.close(); });
beforeEach(async () => { seen.length = 0; leetcodeDown = false; busyCalls = 0; await CodingProfile.deleteMany({}); });

let n = 0;
async function register() {
  const agent = request.agent(app);
  const email = `profiles-${++n}-${Date.now()}@example.test`;
  await agent.post('/api/auth/register').send({ name: 'Profile Tester', email, password: 'profile-test-password' }).expect(201);
  return { agent, email };
}

describe('usernames and profile links', () => {
  it('accepts a username or a link to the profile on the right site only', () => {
    expect(parseHandle('leetcode', ' asha_codes ')).toBe('asha_codes');
    expect(parseHandle('leetcode', 'https://leetcode.com/u/asha_codes/')).toBe('asha_codes');
    expect(parseHandle('leetcode', 'leetcode.com/asha_codes')).toBe('asha_codes');
    expect(parseHandle('codeforces', 'https://codeforces.com/profile/asha.cf')).toBe('asha.cf');
    expect(parseHandle('github', '@asha-dev')).toBe('asha-dev');
    expect(parseHandle('github', 'https://github.com/asha-dev?tab=repositories')).toBe('asha-dev');
    expect(parseHandle('github', '')).toBe('');
    expect(parseHandle('github', 'https://evil.example/asha-dev')).toBeNull();
    expect(parseHandle('leetcode', 'https://github.com/asha')).toBeNull();
    expect(parseHandle('codeforces', 'https://codeforces.com/contest/1')).toBeNull();
    expect(parseHandle('github', 'bad--name-')).toBeNull();
    expect(parseHandle('leetcode', 'a b')).toBeNull();
  });
  it('names Codeforces ranks and counts streaks by UTC day', () => {
    expect([codeforcesRank(800), codeforcesRank(1520), codeforcesRank(2400), codeforcesRank(3100)]).toEqual(['newbie', 'specialist', 'grandmaster', 'legendary grandmaster']);
    const now = new Date('2026-12-23T12:00:00Z');
    expect(streaks({ '2026-12-22': 1, '2026-12-21': 4, '2026-12-19': 1, '2026-12-18': 1, '2026-12-17': 1 }, now)).toEqual({ current: 2, longest: 3 });
    expect(streaks({ '2026-12-23': 1, '2026-12-22': 1 }, now).current).toBe(2);
    expect(streaks({ '2026-12-20': 1 }, now).current).toBe(0);
  });
});

describe('coding profile tracker', () => {
  it('links usernames, reads each site with only the username and combines the stats', async () => {
    const { agent, email } = await register();
    expect((await agent.get('/api/coding-profiles').expect(200)).body).toMatchObject({ summary: null, platforms: { leetcode: null, codeforces: null, github: null } });
    const view = (await agent.put('/api/coding-profiles').send({ leetcode: 'https://leetcode.com/u/asha_codes/', codeforces: 'asha.cf', github: 'asha-dev' }).expect(200)).body;
    expect(view.platforms.leetcode).toMatchObject({ handle: 'asha_codes', status: 'ok', url: 'https://leetcode.com/u/asha_codes/',
      stats: { solved: { all: 150, easy: 70, medium: 65, hard: 15 }, totals: { easy: 850, medium: 1780, hard: 770 }, ranking: 120345, contest: { rating: 1612, attended: 9, topPercentage: 24.5 } } });
    expect(view.platforms.codeforces).toMatchObject({ handle: 'asha.cf', status: 'ok',
      stats: { rating: 1520, maxRating: 1650, rank: 'specialist', maxRank: 'expert', contests: 3, solved: 3, capped: false } });
    expect(view.platforms.codeforces.stats.topTags).toEqual([{ tag: 'dp', count: 1 }, { tag: 'graphs', count: 1 }, { tag: 'greedy', count: 1 }, { tag: 'math', count: 1 }]);
    expect(view.platforms.github).toMatchObject({ handle: 'asha-dev', status: 'ok', stats: { publicRepos: 12, followers: 8, stars: 8, joined: '2021-03-04',
      topLanguages: [{ language: 'TypeScript', repos: 2 }, { language: 'Python', repos: 1 }] } });
    // Per-site calendars stay on the server; the combined one only covers the last year.
    expect(view.platforms.leetcode.stats.calendar).toBeUndefined();
    expect(view.summary).toMatchObject({ problemsSolved: 153, solvedOn: ['leetcode', 'codeforces'], activeDays: 3, streak: { current: 2, longest: 2 } });
    const today = new Date().toISOString().slice(0, 10);
    expect(view.summary.calendar[today]).toBe(5);
    expect(Object.values(view.summary.calendar).reduce((a: number, b) => a + (b as number), 0)).toBe(9);
    expect(view.stale).toBe(false);
    // Nothing about the account goes to the other sites.
    const sent = JSON.stringify(seen);
    expect(sent).not.toContain(email);
    expect(sent).not.toContain('Profile Tester');
    expect(seen.every(s => !s.headers.cookie && !s.headers.authorization)).toBe(true);
    expect((await agent.get('/api/coding-profiles').expect(200)).body.summary.problemsSolved).toBe(153);
  });

  it('reports a missing account, keeps old stats when a site does not answer, and retries a busy Codeforces once', async () => {
    const { agent } = await register();
    let view = (await agent.put('/api/coding-profiles').send({ leetcode: 'asha_codes', codeforces: 'nobody', github: 'missing-user' }).expect(200)).body;
    expect(view.platforms.codeforces).toMatchObject({ status: 'not_found', stats: null });
    expect(view.platforms.github).toMatchObject({ status: 'not_found', stats: null });
    leetcodeDown = true;
    await CodingProfile.updateOne({}, { $set: { refreshedAt: new Date(Date.now() - 11 * 60_000) } });
    view = (await agent.post('/api/coding-profiles/refresh').expect(200)).body;
    expect(view.platforms.leetcode).toMatchObject({ status: 'unavailable', stats: { solved: { all: 150 } } });
    expect(view.summary.problemsSolved).toBe(150);
    view = (await agent.put('/api/coding-profiles').send({ codeforces: 'busy' }).expect(200)).body;
    expect(view.platforms.codeforces).toMatchObject({ status: 'ok', handle: 'busy', stats: { solved: 3 } });
  }, 20_000);

  it('limits refreshes, rejects bad input and removes the record with the last username', async () => {
    const { agent } = await register();
    await agent.post('/api/coding-profiles/refresh').expect(404);
    await agent.put('/api/coding-profiles').send({ github: 'https://gitlab.com/asha' }).expect(400).expect(r => expect(r.body).toMatchObject({ platform: 'github' }));
    await agent.put('/api/coding-profiles').send({ hackerrank: 'asha' }).expect(400);
    expect((await agent.put('/api/coding-profiles').send({ github: 'asha-dev' }).expect(200)).body.nextRefreshAt).toBeTruthy();
    // Saving a username just read that site, so an immediate refresh waits; ten minutes later it runs.
    await agent.post('/api/coding-profiles/refresh').expect(429);
    await CodingProfile.updateOne({}, { $set: { refreshedAt: new Date(Date.now() - 11 * 60_000) } });
    const first = await agent.post('/api/coding-profiles/refresh').expect(200);
    expect(first.body.nextRefreshAt).toBeTruthy();
    const again = await agent.post('/api/coding-profiles/refresh').expect(429);
    expect(again.body.code).toBe('REFRESH_COOLDOWN');
    expect(Number(again.headers['retry-after'])).toBeGreaterThan(0);
    // An unchanged username is not read again.
    seen.length = 0;
    await agent.put('/api/coding-profiles').send({ github: 'asha-dev' }).expect(200);
    expect(seen).toHaveLength(0);
    expect((await agent.put('/api/coding-profiles').send({ github: '' }).expect(200)).body.summary).toBeNull();
    expect(await CodingProfile.countDocuments()).toBe(0);
  });

  it('keeps each person\'s profiles private, includes them in the export and needs sign-in', async () => {
    const a = await register(), b = await register();
    await a.agent.put('/api/coding-profiles').send({ github: 'asha-dev' }).expect(200);
    expect((await b.agent.get('/api/coding-profiles').expect(200)).body.platforms.github).toBeNull();
    const exported = (await a.agent.get('/api/account/export').expect(200)).body;
    expect(exported.codingProfiles).toMatchObject({ github: { handle: 'asha-dev', status: 'ok' } });
    expect(exported.organisations).toEqual([]);
    expect((await b.agent.get('/api/account/export').expect(200)).body.codingProfiles).toBeNull();
    await request(app).get('/api/coding-profiles').expect(401);
  });
});
