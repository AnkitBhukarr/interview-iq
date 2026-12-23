// Test-only host: isolated MongoDB, loopback binding, no production credentials.
import express from 'express';
import { User } from '../src/models/User.js';
import { issueAccountToken } from '../src/services/account.js';
import { fileURLToPath } from 'node:url';
import cookieParser from 'cookie-parser';
import { requireAuth, type AuthRequest } from '../src/middleware/auth.js';
import { consumeQuota, quotaLimit } from '../src/services/quotas.js';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { Interview } from '../src/models/Interview.js';
import { startInterviewWorker } from '../src/services/interviewJobs.js';
import { rubricFor } from '../src/services/rubrics.js';
import { verifyEvidence, summarizeEvidence } from '../src/services/evidence.js';
import { createServer } from 'node:http';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AddressInfo } from 'node:net';
import { generateSigningKey } from '../src/passport/crypto.js';
process.env.JWT_SECRET = 'browser-test-only-secret-longer-than-thirty-two-characters';
process.env.CLIENT_ORIGIN = 'http://127.0.0.1:5101';
process.env.NODE_ENV = 'test';
process.env.SERVE_CLIENT = 'true';
process.env.AI_PROVIDER = 'practice';
// Every browser test registers from 127.0.0.1, so the per-IP auth limit needs headroom here only.
process.env.AUTH_REQUESTS_PER_15_MIN = '200';
// The skill passport signs with a throwaway key generated for this run only.
process.env.PASSPORT_ISSUER_HOST = '127.0.0.1:5101';
process.env.PASSPORT_SIGNING_KEY = generateSigningKey();
delete process.env.BILLING_ENFORCEMENT;
process.env.MONGOMS_VERSION = '8.2.6';
process.env.MONGOMS_DOWNLOAD_DIR = fileURLToPath(new URL('../node_modules/.cache/mongodb-memory-server', import.meta.url));
delete process.env.OPENAI_API_KEY;
// Test-only stand-in for the code runner: runs JavaScript and TypeScript with Node on loopback, without a sandbox.
const fakeRunner = createServer(async (req, res) => {
  let body = ''; for await (const chunk of req) body += chunk;
  res.setHeader('content-type', 'application/json');
  if (req.url === '/health') { res.end(JSON.stringify({ ok: true, languages: { javascript: 'node', typescript: 'node', python: null, java: null, cpp: null } })); return; }
  const input = JSON.parse(body);
  const dir = mkdtempSync(join(tmpdir(), 'iq-e2e-runner-'));
  try {
    const file = join(dir, input.language === 'typescript' ? 'main.ts' : 'main.js');
    writeFileSync(file, input.source);
    const started = Date.now();
    const result = spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', file], { input: input.stdin, encoding: 'utf8', timeout: input.timeLimitMs });
    res.end(JSON.stringify({ status: result.error ? 'timeout' : result.status === 0 ? 'ok' : 'runtime_error', runner: { version: 'e2e' },
      run: { ms: Date.now() - started, exitCode: result.status, signal: result.signal, stdout: result.stdout ?? '', stdoutTruncated: false, stderr: result.stderr ?? '', stderrTruncated: false } }));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
await new Promise<void>(resolve => fakeRunner.listen(0, '127.0.0.1', resolve));
process.env.RUNNER_URL = `http://127.0.0.1:${(fakeRunner.address() as AddressInfo).port}`;
process.env.RUNNER_AUTH = 'none';
// Test-only stand-ins for LeetCode, Codeforces and GitHub (coding profile tracker): one known user on each site.
// Stand-ins for the coding sites, with a year of believable activity.
const fakeProfiles = createServer(async (req, res) => {
  let body = ''; for await (const chunk of req) body += chunk;
  const url = new URL(req.url!, 'http://profiles');
  const json = (status: number, value: unknown) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(value)); };
  const html = (value: string) => { res.writeHead(200, { 'content-type': 'text/html' }); res.end(value); };
  const DAY = 86_400_000;
  const daysAgo = (n: number) => Math.floor((Date.now() - n * DAY) / DAY) * 86_400;
  const dateAgo = (n: number) => new Date(Date.now() - n * DAY).toISOString().slice(0, 10);
  // Repeatable "random" activity: about one day in `every` has some, more in recent months.
  const busy = (seed: number, every: number) => Array.from({ length: 365 }, (_, d) => d).filter(d => ((d * 37 + seed * 11) % 97) % every === 0 || (d < 60 && (d + seed) % 3 === 0));
  const contests = (n: number, start: number, step: number) => Array.from({ length: n }, (_, i) => ({ when: daysAgo(330 - i * Math.floor(320 / n)), rating: start + Math.round(step * i + 60 * Math.sin(i * 1.7)) }));
  const path = url.pathname;
  if (path === '/graphql') {
    if (JSON.parse(body).variables.username !== 'asha_codes') { json(200, { errors: [{ message: 'That user does not exist.' }], data: { matchedUser: null } }); return; }
    const calendar: Record<number, number> = {};
    for (const d of busy(1, 3)) calendar[daysAgo(d)] = 1 + (d * 7) % 9;
    json(200, { data: { matchedUser: { profile: { ranking: 120345 }, submissionCalendar: JSON.stringify(calendar), badges: [{ displayName: '100 Days Badge 2026' }, { displayName: '50 Days Badge 2026' }],
      submitStats: { totalSubmissionNum: [{ difficulty: 'All', submissions: 1431 }] },
      submitStatsGlobal: { acSubmissionNum: [{ difficulty: 'All', count: 212 }, { difficulty: 'Easy', count: 98 }, { difficulty: 'Medium', count: 92 }, { difficulty: 'Hard', count: 22 }] },
      tagProblemCounts: { fundamental: [{ tagName: 'Array', problemsSolved: 120 }, { tagName: 'String', problemsSolved: 54 }, { tagName: 'Sorting', problemsSolved: 31 }],
        intermediate: [{ tagName: 'Hash Table', problemsSolved: 48 }, { tagName: 'Dynamic Programming', problemsSolved: 33 }, { tagName: 'Binary Search', problemsSolved: 21 }, { tagName: 'Tree', problemsSolved: 19 }],
        advanced: [{ tagName: 'Backtracking', problemsSolved: 9 }] } },
      userContestRanking: { rating: 1688.2, attendedContestsCount: 14, topPercentage: 18.4 },
      userContestRankingHistory: contests(14, 1480, 15).map((c, i) => ({ attended: true, rating: c.rating, ranking: 9000 - i * 400, contest: { title: `Weekly Contest ${470 + i}`, startTime: c.when } })),
      allQuestionsCount: [{ difficulty: 'All', count: 3400 }, { difficulty: 'Easy', count: 850 }, { difficulty: 'Medium', count: 1780 }, { difficulty: 'Hard', count: 770 }] } });
    return;
  }
  if (path.startsWith('/cf/')) {
    if (url.searchParams.get('handle') !== 'asha.cf') { json(400, { status: 'FAILED', comment: 'handle: User not found' }); return; }
    if (path === '/cf/user.rating') { json(200, { status: 'OK', result: contests(9, 1150, 45).map((c, i) => ({ newRating: c.rating, contestName: `Codeforces Round ${980 + i} (Div. 2)`, rank: 4200 - i * 300, ratingUpdateTimeSeconds: c.when })) }); return; }
    const now = Math.floor(Date.now() / 1000);
    json(200, { status: 'OK', result: [['greedy', 'math'], ['dp'], ['graphs', 'dfs and similar'], ['greedy'], ['binary search']].map((tags, i) =>
      ({ creationTimeSeconds: now - i * 2 * 86_400, verdict: 'OK', problem: { contestId: 1900 + i, index: 'B', tags } })) });
    return;
  }
  if (path === '/cc/users/asha_chef') {
    const ratings = contests(6, 1420, 40).map((c, i) => ({ rating: String(c.rating), name: `Starters ${150 + i}`, end_date: `${new Date(c.when * 1000).toISOString().slice(0, 10)} 22:00:00`, rank: String(900 - i * 90) }));
    const daily = busy(2, 6).map(d => ({ date: dateAgo(d).split('-').map(Number).join('-'), value: 1 + d % 4 }));
    html(`<html><script>var userDailySubmissionsStats = ${JSON.stringify(daily)}; var all_rating = ${JSON.stringify(ratings)};</script><h3>Total Problems Solved: 64</h3></html>`);
    return;
  }
  if (path.startsWith('/cc/users/')) { res.writeHead(302, { location: '/' }); res.end(); return; }
  if (path === '/ac/users/asha_ac/history/json') { json(200, contests(5, 380, 70).map((c, i) => ({ IsRated: true, NewRating: c.rating, ContestName: `AtCoder Beginner Contest ${400 + i}`, EndTime: new Date(c.when * 1000).toISOString(), Place: 3000 - i * 200 }))); return; }
  if (path.startsWith('/ac/users/') && path.endsWith('/history/json')) { json(200, []); return; }
  if (path.startsWith('/ac/users/')) { res.writeHead(404); res.end(); return; }
  if (path === '/kenkoooo/v3/user/submission_count') { json(200, { count: 90 }); return; }
  if (path === '/kenkoooo/v3/user/ac_rank') { if (url.searchParams.get('user') === 'asha_ac') json(200, { count: 38, rank: 40000 }); else json(404, {}); return; }
  if (path === '/kenkoooo/v3/user/submissions') { json(200, url.searchParams.get('user') === 'asha_ac' ? busy(3, 14).map(d => ({ epoch_second: daysAgo(d) + 3600 })) : []); return; }
  if (path === '/gfg/api-get/user-profile-info/') {
    if (url.searchParams.get('handle') !== 'asha_gfg') { json(400, { message: 'User not found!' }); return; }
    json(200, { data: { created_date: `${new Date().getUTCFullYear() - 1}-01-05 10:00:00`, total_problems_solved: 143, score: 512, monthly_score: 40, institute_rank: 12, pod_solved_current_streak: 3, pod_solved_longest_streak: 21 } });
    return;
  }
  if (path === '/gfgp/api/v1/user/problems/submissions/') {
    const { handle, requestType, year } = JSON.parse(body);
    if (handle === 'asha_gfg' && requestType === '') {
      const some = (n: number, from: number) => Object.fromEntries(Array.from({ length: n }, (_, i) => [String(from + i), { slug: 'x' }]));
      json(200, { status: 'success', count: 143, result: { Basic: some(13, 0), Easy: some(60, 100), Medium: some(55, 200), Hard: some(15, 300) } });
      return;
    }
    json(200, { status: 'success', result: handle === 'asha_gfg' ? Object.fromEntries(busy(4, 5).map(d => [dateAgo(d), 1 + d % 3]).filter(([day]) => String(day).startsWith(year))) : {} });
    return;
  }
  if (path === '/hr/rest/contests/master/hackers/asha_hr/profile') { json(200, { model: {} }); return; }
  if (path.startsWith('/hr/rest/contests/master/hackers/')) { json(404, {}); return; }
  if (path === '/hr/rest/hackers/asha_hr/badges') { json(200, { models: [{ badge_name: 'Problem Solving', stars: 4, total_stars: 6, solved: 46 }, { badge_name: 'SQL', stars: 3, total_stars: 5, solved: 20 }] }); return; }
  if (path === '/hr/rest/hackers/asha_hr/submission_histories') { json(200, Object.fromEntries(busy(5, 20).map(d => [dateAgo(d), 2]))); return; }
  if (path === '/gh/users/asha-dev') { json(200, { public_repos: 14, followers: 9, created_at: '2021-03-04T10:00:00Z' }); return; }
  if (path === '/gh/users/asha-dev/repos') { json(200, [{ language: 'TypeScript', stargazers_count: 6 }, { language: 'TypeScript', stargazers_count: 1 }, { language: 'Python', stargazers_count: 2 }]); return; }
  if (path === '/ghweb/users/asha-dev/contributions') {
    const days = busy(6, 4);
    html(days.map((d, i) => `<td data-date="${dateAgo(d)}" id="day-${i}" class="ContributionCalendar-day"></td><tool-tip for="day-${i}">${1 + d % 6} contributions on a day.</tool-tip>`).join(''));
    return;
  }
  // Code360 addresses profiles by a long id, which tests that long names stay inside their rows.
  if (path === '/c360/profile/user_details') {
    if (url.searchParams.get('uuid') !== '5e1f0c2a-77b4-4c1d-9a0e-3f6b2d8c9e14') { json(404, { data: null, message: 'Not found' }); return; }
    json(200, { data: { user_level_name: 'Specialist', dsa_domain_data: { problem_count_data: { total_count: 30,
      difficulty_data: [{ level: 'Easy', count: 12 }, { level: 'Moderate', count: 10 }, { level: 'Hard', count: 6 }, { level: 'Ninja', count: 2 }] } } } });
    return;
  }
  if (path === '/c360/streaks/fetch_curr_and_long_streak') { json(200, { data: { current_streak: 0, longest_streak: 15 } }); return; }
  if (path === '/c360/profile/contributions') {
    json(200, { data: { contribution_map: Object.fromEntries(busy(7, 9).map(d => [dateAgo(d), { total: 1 + d % 3 }])), type_count_map: { 0: 30, 1: 4, 2: 8 }, total_submission_count: 42 } });
    return;
  }
  json(404, { message: 'Not Found' });
});
await new Promise<void>(resolve => fakeProfiles.listen(0, '127.0.0.1', resolve));
{
  const base = `http://127.0.0.1:${(fakeProfiles.address() as AddressInfo).port}`;
  Object.assign(process.env, { LEETCODE_GRAPHQL_URL: `${base}/graphql`, CODEFORCES_API_URL: `${base}/cf`, CODECHEF_URL: `${base}/cc`, ATCODER_URL: `${base}/ac`,
    ATCODER_PROBLEMS_API_URL: `${base}/kenkoooo`, GFG_API_URL: `${base}/gfg`, GFG_PRACTICE_API_URL: `${base}/gfgp`, HACKERRANK_URL: `${base}/hr`,
    GITHUB_API_URL: `${base}/gh`, GITHUB_WEB_URL: `${base}/ghweb`, CODE360_API_URL: `${base}/c360` });
}
const { app } = await import('../src/app.js');
const mongo = await MongoMemoryServer.create();
await mongoose.connect(mongo.getUri());
let stopWorker: (() => Promise<void>) | undefined = startInterviewWorker();
const host = express();
host.use(cookieParser());
// Tokens are exposed only by this loopback test host, never by production app routes.
host.post('/__test/enable-ai', requireAuth, (_req,res)=>{process.env.AI_PROVIDER='openai';process.env.OPENAI_API_KEY='test-only-not-real';res.sendStatus(204);});
host.post('/__test/disable-ai', (_req,res)=>{process.env.AI_PROVIDER='practice';delete process.env.OPENAI_API_KEY;res.sendStatus(204);});
// Loopback OpenAI-compatible stand-in. Transcriptions return a fixed sentence; new questions are
// numbered, and tailored ones cite the first line of the first document; STAR checks of the seeded behavioral
// answer find three parts and miss the result; for the seeded evidence answer, rewrites restate both seeded sentences plus one bracketed
// prompt and second reviews rate the seeded quote 5.
let failNextCodingReview = false;
host.post('/__test/fail-next-coding-review', requireAuth, (_req, res) => { failNextCodingReview = true; res.sendStatus(204); });
const gateway = createServer(async (req, res) => {
  let body = ''; for await (const chunk of req) body += chunk;
  res.setHeader('content-type', 'application/json');
  if (req.url?.endsWith('/audio/transcriptions')) { res.end(JSON.stringify({ text: 'Arrays give constant-time indexed access.' })); return; }
  const input = JSON.parse(JSON.parse(body).messages[1].content);
  if (input.candidateExplanation && failNextCodingReview) {
    failNextCodingReview = false; res.writeHead(503); res.end(JSON.stringify({ error: 'Test provider unavailable' })); return;
  }
  const value = input.modelAnswerFor ? { answer: 'Arrays keep elements next to each other, so the address of any index is computed directly and a read is O(1). A linked list must follow pointers from the head, so reaching an index is O(n).' }
    : input.constraint ? { question: `${input.constraint} How does \`${input.design.components[0]?.label ?? 'your design'}\` cope?` }
    : input.candidateText ? { summary: 'A sensible first design; failure handling needs more detail.', criteria: ['requirements', 'architecture', 'data', 'scale', 'reliability', 'tradeoffs'].map((criterionId, i) =>
      ({ criterionId, score: i < 4 ? 4 : null, quote: i < 4 ? input.candidateText.split('\n')[0] : null, rationale: i < 4 ? 'Shown in the design.' : '', improvement: i < 4 ? 'Explain the failure path.' : null })) }
    : input.target ? { question: `Why does ${input.target.name} in ${input.target.path} work this way? (question ${input.questionNumber})`, topic: 'Project' }
    : input.resume ? { claims: [{ quote: 'Built a real-time chat app with Socket.IO', keywords: ['socket.io', 'broadcast'] }, { quote: 'Deployed it on Kubernetes', keywords: ['kubernetes'] }] }
    : input.candidateExplanation ? { summary: 'A hash map gives a one-pass solution; the complexity claim is right.', criteria: [
      { criterionId: 'approach', score: 5, quote: 'new Map()', rationale: 'A hash map suits the lookups.', improvement: null },
      { criterionId: 'complexity', score: 4, quote: 'O(n) time', rationale: 'The time complexity is stated correctly.', improvement: 'Also state the O(n) space.' },
      { criterionId: 'quality', score: 4, quote: 'seen.set(nums[i], i);', rationale: 'Short and readable.', improvement: 'Name the complement variable.' },
      { criterionId: 'explanation', score: null, quote: null, rationale: '', improvement: null }] }
    : input.testResults ? { question: 'Your solution passed. What are its time and space complexity, and why?' }
    : input.starParts ? { parts: [
      { part: 'situation', quote: 'our demo server crashed a day before the review', tip: null },
      { part: 'task', quote: 'I had to restore it before the panel met', tip: null },
      { part: 'action', quote: 'I rebuilt it from backups', tip: null },
      { part: 'result', quote: null, tip: 'Add how the review went, if you know it.' }] }
    : input.ratings !== undefined
    ? { summary: 'Leads with the contrast between the two structures.', parts: [
      { kind: 'answer', text: 'Arrays give direct indexed access.', quote: 'Arrays allow indexed access.' },
      { kind: 'answer', text: 'Linked lists must be walked to reach an element.', quote: 'Linked lists require traversal.' },
      { kind: 'addition', text: '[Add the time complexity of each operation]', quote: null }] }
    : input.documents ? { question: `Tell me about the project behind this line, question ${input.questionNumber}.`, topic: 'Projects',
      source: { document: input.documents[0].kind, quote: input.documents[0].text.split(/\r?\n/)[0] } }
    : input.questionNumber !== undefined ? { question: `Explain indexed access, question ${input.questionNumber}.`, topic: 'DSA' }
      : { score: 5, quote: 'Arrays allow indexed access.', rationale: 'The answer names indexed access explicitly.', improvement: null };
  res.end(JSON.stringify({ id: 'chatcmpl_fixture', object: 'chat.completion', created: 1, model: 'fixture-judge',
    choices: [{ index: 0, message: { role: 'assistant', content: JSON.stringify(value), refusal: null }, finish_reason: 'stop' }],
    usage: { prompt_tokens: 10, completion_tokens: 10, total_tokens: 20 } }));
});
await new Promise<void>(resolve => gateway.listen(0, '127.0.0.1', resolve));
host.post('/__test/enable-gateway', requireAuth, (_req, res) => {
  Object.assign(process.env, { AI_PROVIDER: 'compatible', LLM_BASE_URL: `http://127.0.0.1:${(gateway.address() as AddressInfo).port}/v1`,
    INTERVIEWER_MODEL: 'fixture-interviewer', JUDGE_MODEL: 'fixture-judge', TRANSCRIPTION_MODEL: 'fixture-transcriber' });
  res.sendStatus(204);
});
host.post('/__test/account-links', requireAuth, async (req, res) => {
  const user = (await User.findById((req as AuthRequest).userId))!;
  res.json({ reset: await issueAccountToken(user, 'reset'), verify: await issueAccountToken(user, 'verify') });
});
host.post('/__test/seed-evidence', requireAuth, async (req, res) => {
  const turns = [0, 1].map(i => ({ question: `Explain indexed access ${i + 1}.`,
    answer: '🙂 Arrays allow indexed access. <script>alert("untrusted")</script> Linked lists require traversal.',
    topic: 'DSA', answeredAt: new Date(), questionIndex: i, submissionId: `fixture-${i}`,
    ...(i === 0 ? { modelAnswer: 'Arrays give O(1) indexed reads because each address is computed from the index.' } : {}) }));
  const rubric = rubricFor('Technical');
  const overall = { summary: 'You named indexed access but did not compare the two structures fully.', improvements: ['Compare insertion and lookup costs.'],
    nextSteps: ['Explain arrays versus linked lists aloud in two minutes.'], strengths: [{ text: 'Names indexed access', quote: 'Arrays allow indexed access.' }] };
  const answers = verifyEvidence({ overall, answers: turns.map((_, questionIndex) => ({ questionIndex,
    verdict: questionIndex === 0 ? 'partly_correct' as const : 'not_answered' as const,
    verdictReason: questionIndex === 0 ? 'It names indexed access but not the cost of insertion.' : 'The answer does not address this question.',
    keyPoints: ['Arrays give O(1) indexed reads', 'Linked lists need O(n) traversal', 'Insertion costs differ'], tip: 'Compare both structures with a concrete example.',
    criteria: rubric.criteria.map((c, i) => ({ criterionId: c.id, score: 4,
      quote: i === 0 ? 'Arrays allow indexed access.' : null,
      rationale: 'You explain indexed reads.', improvement: 'Compare the cost of insertion.' })) })) }, turns, 'Technical');
  const doc = await Interview.create({ userId: (req as AuthRequest).userId, role: 'Evidence test',
    type: 'Technical', difficulty: 'Intermediate', topic: 'DSA', totalQuestions: 2,
    currentQuestion: 'Explain indexed access.', currentTopic: 'DSA', turns, mode: 'ai', status: 'completed',
    completedAt: new Date(), feedback: { source: 'ai', ...summarizeEvidence(answers, overall, turns), rubric, answers,
      generation: { provider: 'test', model: 'deterministic-fixture', promptVersion: 'evidence-judge.v2',
        inputHash: '0'.repeat(64), inputTokens: 10, outputTokens: 20, latencyMs: 1 } } });
  res.json({ id: doc.id });
});
// A completed AI behavioral interview with delivery counts from three voice recordings.
host.post('/__test/seed-behavioral', requireAuth, async (req, res) => {
  const answer = 'In my final-year project our demo server crashed a day before the review. I had to restore it before the panel met. I rebuilt it from backups and wrote a recovery script.';
  const turns = [0, 1].map(i => ({ question: `Tell me about a setback ${i + 1}.`, answer, topic: 'Behavioral', answeredAt: new Date(), questionIndex: i, submissionId: `behavioral-${i}` }));
  const rubric = rubricFor('Behavioral');
  const answers = verifyEvidence({ answers: turns.map((_, questionIndex) => ({ questionIndex,
    criteria: rubric.criteria.map(c => ({ criterionId: c.id, score: 3, quote: 'I rebuilt it from backups', rationale: 'You describe your action.', improvement: 'Add the result.' })) })) }, turns, 'Behavioral');
  const clip = (questionIndex: number, seconds: number, words: number, fillers: { term: string; count: number }[]) => ({ questionIndex, seconds, words, fillers, version: 'delivery.v1' });
  const doc = await Interview.create({ userId: (req as AuthRequest).userId, role: 'Behavioral test', type: 'Behavioral', difficulty: 'Intermediate',
    topic: 'Behavioral', totalQuestions: 2, currentQuestion: 'Tell me about a setback.', currentTopic: 'Behavioral', turns, mode: 'ai', status: 'completed',
    completedAt: new Date(), feedback: { source: 'ai', ...summarizeEvidence(answers), rubric, answers },
    deliveryClips: [clip(0, 30, 60, [{ term: 'basically', count: 2 }, { term: 'um', count: 1 }]), clip(0, 15, 30, [{ term: 'you know', count: 1 }]), clip(1, 20, 40, [])] });
  res.json({ id: doc.id });
});
host.post('/__test/seed-history', requireAuth, async (req, res) => {
  await Interview.insertMany(Array.from({ length: 45 }, (_, i) => ({ userId: (req as AuthRequest).userId,
    role: `History sample ${i}`, type: 'Technical', difficulty: 'Intermediate', topic: 'React', totalQuestions: 2,
    currentQuestion: 'Explain React.', currentTopic: 'React', createdAt: new Date('2026-01-01T00:00:00Z') })));
  res.sendStatus(204);
});
host.post('/__test/exhaust-starts', requireAuth, async (req, res) => {
  const limit = quotaLimit('INTERVIEWS_PER_DAY', 20);
  for (let i = 0; i < limit; i++) {
    try { await consumeQuota((req as AuthRequest).userId, 'daily interview starts', limit, 86400_000); } catch { break; }
  }
  res.sendStatus(204);
});
host.post('/__test/pause', async (_req, res) => { await stopWorker?.(); stopWorker = undefined; res.sendStatus(204); });
host.post('/__test/resume', (_req, res) => { stopWorker ??= startInterviewWorker(); res.sendStatus(204); });
host.post('/__test/fail', async (_req, res) => {
  await Interview.updateMany({ processingState: 'queued' }, { $set: { processingState: 'failed' } });
  res.sendStatus(204);
});
// Moves the caller's current question clock back, so time-up states can be tested without waiting.
host.post('/__test/age-question', requireAuth, async (req, res) => {
  const seconds = Number(req.query.seconds ?? 0);
  await Interview.updateMany({ userId: (req as AuthRequest).userId, status: 'in_progress' },
    { $set: { questionStartedAt: new Date(Date.now() - seconds * 1000) } });
  res.sendStatus(204);
});
host.use(app);
const server = host.listen(5101, '127.0.0.1');
let closing = false;
const close = async () => {
  if (closing) return;
  closing = true;
  server.close();
  gateway.close();
  fakeRunner.close();
  fakeProfiles.close();
  await stopWorker?.();
  await mongoose.disconnect();
  await mongo.stop();
};
process.on('SIGTERM', close);
process.on('SIGINT', close);
