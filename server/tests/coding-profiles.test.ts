import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createServer, type IncomingMessage } from 'node:http';
import type { AddressInfo } from 'node:net';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { CodingProfile } from '../src/models/CodingProfile.js';
import { atcoderColour, codechefStars, codeforcesRank, parseHandle, streaks } from '../src/services/codingProfiles.js';

process.env.JWT_SECRET = 'coding-profiles-test-secret-longer-than-thirty-two-characters';
const { app } = await import('../src/app.js');

// Stand-ins for every site the tracker reads.
const DAY = 86_400_000;
const midnight = (daysAgo: number) => Math.floor((Date.now() - daysAgo * DAY) / DAY) * DAY / 1000;
const dayOf = (daysAgo: number) => new Date(Date.now() - daysAgo * DAY).toISOString().slice(0, 10);
const unpadded = (daysAgo: number) => dayOf(daysAgo).split('-').map(Number).join('-');
const seen: { url: string; body: string; headers: IncomingMessage['headers'] }[] = [];
let leetcodeDown = false;
let busyCalls = 0;
const fake = createServer(async (req, res) => {
  let body = '';
  for await (const chunk of req) body += chunk;
  seen.push({ url: req.url!, body, headers: req.headers });
  const url = new URL(req.url!, 'http://fake');
  const json = (status: number, value: unknown) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(value)); };
  const path = url.pathname;
  if (path === '/graphql') {
    if (leetcodeDown) { res.writeHead(403, { 'Content-Type': 'text/html' }); res.end('<html>blocked</html>'); return; }
    const username = JSON.parse(body).variables.username;
    if (!['asha_codes', 'asha_alt'].includes(username)) { json(200, { errors: [{ message: 'That user does not exist.' }], data: { matchedUser: null, userContestRanking: null, allQuestionsCount: [] } }); return; }
    const alt = username === 'asha_alt';
    json(200, { data: {
      matchedUser: { profile: { ranking: 120345 }, badges: alt ? [] : [{ displayName: '100 Days Badge' }],
        submitStats: { totalSubmissionNum: [{ difficulty: 'All', submissions: alt ? 15 : 260 }, { difficulty: 'Easy', submissions: 90 }] },
        submitStatsGlobal: { acSubmissionNum: alt ? [{ difficulty: 'All', count: 10 }, { difficulty: 'Easy', count: 10 }, { difficulty: 'Medium', count: 0 }, { difficulty: 'Hard', count: 0 }]
          : [{ difficulty: 'All', count: 150 }, { difficulty: 'Easy', count: 70 }, { difficulty: 'Medium', count: 65 }, { difficulty: 'Hard', count: 15 }] },
        tagProblemCounts: { fundamental: [{ tagName: 'Array', problemsSolved: alt ? 4 : 90 }, { tagName: 'String', problemsSolved: alt ? 0 : 30 }], intermediate: [{ tagName: 'Dynamic Programming', problemsSolved: alt ? 0 : 20 }], advanced: [] },
        submissionCalendar: JSON.stringify(alt ? { [midnight(5)]: 1 } : { [midnight(0)]: 3, [midnight(1)]: 2, [midnight(500)]: 9 }) },
      userContestRanking: alt ? null : { rating: 1612.4, attendedContestsCount: 1, topPercentage: 24.5 }, // lower than the history, as LeetCode sometimes reports
      userContestRankingHistory: alt ? [] : [{ attended: false, rating: 1500, ranking: 0, contest: { title: 'Weekly Contest 1', startTime: midnight(40) } },
        { attended: true, rating: 1550.2, ranking: 4100, contest: { title: 'Weekly Contest 2', startTime: midnight(30) } },
        { attended: true, rating: 1612.4, ranking: 2100, contest: { title: 'Weekly Contest 3', startTime: midnight(20) } }],
      allQuestionsCount: [{ difficulty: 'All', count: 3400 }, { difficulty: 'Easy', count: 850 }, { difficulty: 'Medium', count: 1780 }, { difficulty: 'Hard', count: 770 }],
    } });
    return;
  }
  if (path.startsWith('/cf/')) {
    const handle = url.searchParams.get('handle');
    if (handle === 'busy' && busyCalls++ === 0) { json(503, { status: 'FAILED', comment: 'Call limit exceeded' }); return; }
    if (handle !== 'asha.cf' && handle !== 'busy') { json(400, { status: 'FAILED', comment: `handle: User with handle ${handle} not found` }); return; }
    if (path === '/cf/user.rating') {
      json(200, { status: 'OK', result: [1350, 1650, 1520].map((r, i) => ({ newRating: r, contestName: `Round ${i + 1}`, rank: 900 - i * 100, ratingUpdateTimeSeconds: midnight(90 - i * 30) })) });
      return;
    }
    const now = Math.floor(Date.now() / 1000);
    const sub = (contestId: number, index: string, verdict: string, daysAgo: number, tags: string[]) => ({ creationTimeSeconds: now - daysAgo * 86400, verdict, problem: { contestId, index, tags } });
    json(200, { status: 'OK', result: [
      sub(1, 'A', 'OK', 0, ['greedy', 'math']), sub(1, 'A', 'OK', 0, ['greedy', 'math']), sub(1, 'B', 'WRONG_ANSWER', 3, ['dp']),
      sub(2, 'C', 'OK', 3, ['dp', '*special']), sub(3, 'D', 'OK', 800, ['graphs']),
    ] });
    return;
  }
  if (path === '/cc/users/asha_chef') {
    res.writeHead(200, { 'Content-Type': 'text/html' });
    res.end(`<html><script>var userDailySubmissionsStats = [{"date":"${unpadded(0)}","value":2}, {"date":"2019-1-1","value":50}, {"date":"bad","value":3}];
      var all_rating = [{"rating":"1450","name":"Starters 1","end_date":"2026-10-01 22:00:00","rank":"300"},{"rating":"1720","name":"Starters 2","end_date":"2026-11-05 22:00:00","rank":"120"},{"rating":"1688","name":"Starters 3","end_date":"2026-12-03 22:00:00","rank":"250"}];</script>
      <h5>Total Problems Solved: 87</h5></html>`);
    return;
  }
  if (path.startsWith('/cc/users/')) { res.writeHead(302, { Location: '/' }); res.end(); return; }
  if (path === '/ac/users/asha_ac/history/json') {
    json(200, [{ IsRated: true, NewRating: 820, ContestName: 'ABC 300', EndTime: '2026-11-01T22:40:00+09:00', Place: 2000 },
      { IsRated: false, NewRating: 820, ContestName: 'Unrated', EndTime: '2026-11-08T22:40:00+09:00', Place: 1 },
      { IsRated: true, NewRating: 1004, ContestName: 'ABC 301', EndTime: '2026-11-15T22:40:00+09:00', Place: 1200 }]);
    return;
  }
  if (path.startsWith('/ac/users/') && path.endsWith('/history/json')) { json(200, []); return; }
  if (path.startsWith('/ac/users/')) { res.writeHead(404); res.end('not found'); return; }
  if (path === '/kenkoooo/v3/user/submissions') {
    json(200, url.searchParams.get('user') === 'asha_ac' ? [{ epoch_second: Math.floor(Date.now() / 1000) - 86400, problem_id: 'abc300_a', result: 'AC' }] : []);
    return;
  }
  if (path === '/kenkoooo/v3/user/submission_count') { json(200, { count: url.searchParams.get('user') === 'asha_ac' ? 140 : 0 }); return; }
  if (path === '/kenkoooo/v3/user/ac_rank') { if (url.searchParams.get('user') === 'asha_ac') json(200, { count: 64, rank: 9000 }); else json(404, { error: 'not found' }); return; }
  if (path === '/gfg/api-get/user-profile-info/') {
    if (url.searchParams.get('handle') !== 'asha_gfg') { json(400, { message: 'User not found!' }); return; }
    json(200, { message: 'data retrieved successfully', data: { created_date: `${Number(dayOf(0).slice(0, 4)) - 3}-02-11 09:00:00`, total_problems_solved: 120, score: 410, monthly_score: 22, institute_rank: '', pod_solved_current_streak: 4, pod_solved_longest_streak: 31 } });
    return;
  }
  if (path === '/gfgp/api/v1/user/problems/submissions/') {
    const { handle, requestType, year } = JSON.parse(body);
    if (handle === 'asha_gfg' && requestType === '') {
      const some = (n: number, from: number) => Object.fromEntries(Array.from({ length: n }, (_, i) => [String(from + i), { slug: 'x' }]));
      json(200, { status: 'success', count: 120, result: { School: some(2, 0), Basic: some(8, 10), Easy: some(50, 100), Medium: some(45, 200), Hard: some(15, 300) } });
      return;
    }
    json(200, { status: 'success', result: handle === 'asha_gfg' && requestType === 'getYearwiseUserSubmissions' && year === dayOf(0).slice(0, 4) ? { [dayOf(0)]: 4 }
      : handle === 'asha_gfg' && year === String(Number(dayOf(0).slice(0, 4)) - 3) ? { [`${year}-03-01`]: 30, [`${year}-03-02`]: 20 } : {} });
    return;
  }
  if (path === '/hr/rest/hackers/asha_hr/submission_histories') { json(200, { [dayOf(0)]: 1, '2015-01-19': 3 }); return; }
  if (path === '/hr/rest/contests/master/hackers/asha_hr/profile') { json(200, { model: { username: 'asha_hr' } }); return; }
  if (path === '/hr/rest/hackers/asha_hr/badges') {
    json(200, { status: true, models: [{ badge_name: 'Problem Solving', stars: 3, total_stars: 6, solved: 25 }, { badge_name: 'Python', stars: 2, total_stars: 5, solved: 8 }, { badge_name: 'C++', stars: 0, total_stars: 5 }] });
    return;
  }
  if (path === '/ghweb/users/asha-dev/contributions') {
    res.writeHead(200, { 'Content-Type': 'text/html' });
    res.end(`<table><tr><td tabindex="0" data-ix="0" aria-selected="false" style="width: 10px" data-date="${dayOf(2)}" id="contribution-day-component-0-0" data-level="2" role="gridcell" class="ContributionCalendar-day"></td>
      <td data-date="${dayOf(1)}" id="contribution-day-component-1-0" data-level="0" role="gridcell"></td><td data-date="${dayOf(0)}" id="contribution-day-component-2-0" data-level="1"></td></tr></table>
      <tool-tip id="tooltip-a" for="contribution-day-component-0-0" popover="manual" class="sr-only">2 contributions on a day.</tool-tip>
      <tool-tip id="tooltip-b" for="contribution-day-component-1-0" popover="manual" class="sr-only">No contributions on a day.</tool-tip>
      <tool-tip id="tooltip-c" for="contribution-day-component-2-0" popover="manual" class="sr-only">1 contribution on a day.</tool-tip>`);
    return;
  }
  if (path === '/c360/profile/user_details') {
    if (url.searchParams.get('uuid') !== 'aaaaaaaa-1111-2222-3333-444444444444') { json(404, { data: null, message: 'Not found', status: 404 }); return; }
    json(200, { data: { name: 'Asha Rao', college: 'Example College', image: 'https://example.test/a.png', user_level_name: 'Expert',
      dsa_domain_data: { problem_count_data: { total_count: 30, difficulty_data: [{ level: 'Easy', count: 10 }, { level: 'Moderate', count: 12 }, { level: 'Hard', count: 6 }, { level: 'Ninja', count: 2 }] } } } });
    return;
  }
  if (path === '/c360/streaks/fetch_curr_and_long_streak') { json(200, { data: { current_streak: 1, longest_streak: 9 } }); return; }
  if (path === '/c360/profile/contributions') { json(200, { data: { contribution_map: { [dayOf(0)]: { total: 2, easy: 2 }, [dayOf(400)]: { total: 5 } }, type_count_map: { 0: 30, 1: 2, 2: 3 }, total_submission_count: 36 } }); return; }
  if (path === '/gh/users/asha-dev') { json(200, { public_repos: 12, followers: 8, created_at: '2021-03-04T10:00:00Z' }); return; }
  if (path === '/gh/users/asha-dev/repos') {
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
  Object.assign(process.env, { LEETCODE_GRAPHQL_URL: `${base}/graphql`, CODEFORCES_API_URL: `${base}/cf`, CODECHEF_URL: `${base}/cc`, ATCODER_URL: `${base}/ac`,
    ATCODER_PROBLEMS_API_URL: `${base}/kenkoooo`, GFG_API_URL: `${base}/gfg`, GFG_PRACTICE_API_URL: `${base}/gfgp`, HACKERRANK_URL: `${base}/hr`, GITHUB_API_URL: `${base}/gh`,
    GITHUB_WEB_URL: `${base}/ghweb`, CODE360_API_URL: `${base}/c360` });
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
const add = (agent: ReturnType<typeof request.agent>, platform: string, handle: string, status = 201) => agent.post('/api/coding-profiles/accounts').send({ platform, handle }).expect(status);

describe('usernames and profile links', () => {
  it('accepts a username or a link to the profile on the right site only', () => {
    expect(parseHandle('leetcode', ' asha_codes ')).toBe('asha_codes');
    expect(parseHandle('leetcode', 'https://leetcode.com/u/asha_codes/')).toBe('asha_codes');
    expect(parseHandle('leetcode', 'leetcode.com/asha_codes')).toBe('asha_codes');
    expect(parseHandle('codeforces', 'https://codeforces.com/profile/asha.cf')).toBe('asha.cf');
    expect(parseHandle('codechef', 'https://www.codechef.com/users/asha_chef')).toBe('asha_chef');
    expect(parseHandle('atcoder', 'atcoder.jp/users/asha_ac')).toBe('asha_ac');
    expect(parseHandle('gfg', 'https://www.geeksforgeeks.org/user/asha_gfg/')).toBe('asha_gfg');
    expect(parseHandle('gfg', 'https://auth.geeksforgeeks.org/user/asha_gfg')).toBe('asha_gfg');
    expect(parseHandle('hackerrank', 'https://www.hackerrank.com/profile/asha_hr')).toBe('asha_hr');
    expect(parseHandle('hackerearth', 'https://www.hackerearth.com/@asha.he/')).toBe('asha.he');
    expect(parseHandle('code360', 'https://www.naukri.com/code360/profile/19108013-5994-43a8-bb56-af0590000000')).toBe('19108013-5994-43a8-bb56-af0590000000');
    expect(parseHandle('kaggle', 'kaggle.com/ashaml')).toBe('ashaml');
    expect(parseHandle('github', '@asha-dev')).toBe('asha-dev');
    expect(parseHandle('github', 'https://github.com/asha-dev?tab=repositories')).toBe('asha-dev');
    expect(parseHandle('github', '')).toBe('');
    expect(parseHandle('github', 'https://evil.example/asha-dev')).toBeNull();
    expect(parseHandle('leetcode', 'https://github.com/asha')).toBeNull();
    expect(parseHandle('codeforces', 'https://codeforces.com/contest/1')).toBeNull();
    expect(parseHandle('hackerearth', 'https://www.hackerearth.com/problems')).toBeNull();
    expect(parseHandle('github', 'bad--name-')).toBeNull();
    expect(parseHandle('atcoder', 'ab')).toBeNull();
  });
  it('names ranks and counts streaks by UTC day', () => {
    expect([codeforcesRank(800), codeforcesRank(1520), codeforcesRank(2400), codeforcesRank(3100)]).toEqual(['newbie', 'specialist', 'grandmaster', 'legendary grandmaster']);
    expect([codechefStars(1300), codechefStars(1688), codechefStars(2600)]).toEqual([1, 3, 7]);
    expect([atcoderColour(100), atcoderColour(1004), atcoderColour(2900)]).toEqual(['grey', 'green', 'red']);
    const now = new Date('2026-12-23T12:00:00Z');
    expect(streaks({ '2026-12-22': 1, '2026-12-21': 4, '2026-12-19': 1, '2026-12-18': 1, '2026-12-17': 1 }, now)).toEqual({ current: 2, longest: 3 });
    expect(streaks({ '2026-12-23': 1, '2026-12-22': 1 }, now).current).toBe(2);
    expect(streaks({ '2026-12-20': 1 }, now).current).toBe(0);
  });
});

describe('coding profile tracker', () => {
  it('reads every site with only the username and combines the stats', async () => {
    const { agent, email } = await register();
    const empty = (await agent.get('/api/coding-profiles').expect(200)).body;
    expect(empty).toMatchObject({ accounts: [], summary: null, limits: { perSite: 5, total: 25 } });
    expect(empty.sites.map((s: any) => s.id)).toEqual(['github', 'kaggle', 'tensortonic', 'leetcode', 'code360', 'gfg', 'interviewbit', 'codechef', 'codeforces', 'hackerrank', 'hackerearth', 'atcoder']);
    expect(empty.sites.find((s: any) => s.id === 'kaggle')).toMatchObject({ group: 'machine_learning', stats: false, prefix: 'https://www.kaggle.com/' });
    await add(agent, 'leetcode', 'https://leetcode.com/u/asha_codes/');
    await add(agent, 'codeforces', 'asha.cf');
    await add(agent, 'codechef', 'asha_chef');
    await add(agent, 'atcoder', 'asha_ac');
    await add(agent, 'gfg', 'asha_gfg');
    await add(agent, 'hackerrank', 'asha_hr');
    await add(agent, 'github', 'asha-dev');
    await add(agent, 'code360', 'https://www.naukri.com/code360/profile/aaaaaaaa-1111-2222-3333-444444444444');
    const view = (await add(agent, 'kaggle', 'ashaml')).body;
    const by = (p: string) => view.accounts.find((a: any) => a.platform === p);
    expect(by('leetcode')).toMatchObject({ handle: 'asha_codes', status: 'ok', url: 'https://leetcode.com/u/asha_codes/', solved: 150,
      stats: { solved: { all: 150, easy: 70, medium: 65, hard: 15 }, totals: { easy: 850, medium: 1780, hard: 770 }, ranking: 120345, contest: { rating: 1612, attended: 2, topPercentage: 24.5 },
        badges: ['100 Days Badge'], topics: [{ tag: 'Array', count: 90 }, { tag: 'String', count: 30 }, { tag: 'Dynamic Programming', count: 20 }] } });
    expect(by('leetcode').stats.history).toEqual([expect.objectContaining({ contest: 'Weekly Contest 2', rating: 1550, rank: 4100 }), expect.objectContaining({ contest: 'Weekly Contest 3', rating: 1612 })]);
    expect(by('leetcode').stats.calendar).toBeUndefined();
    expect(by('codeforces')).toMatchObject({ status: 'ok', solved: 3, stats: { rating: 1520, maxRating: 1650, rank: 'specialist', maxRank: 'expert', contests: 3, capped: false } });
    expect(by('codeforces').stats.history.map((h: any) => h.rating)).toEqual([1350, 1650, 1520]);
    expect(by('codechef')).toMatchObject({ status: 'ok', solved: 87, stats: { rating: 1688, maxRating: 1720, stars: 3, contests: 3 } });
    expect(by('codechef').stats.history[2]).toEqual({ date: '2026-12-03', rating: 1688, contest: 'Starters 3', rank: 250 });
    expect(by('atcoder')).toMatchObject({ status: 'ok', solved: 64, stats: { rating: 1004, maxRating: 1004, colour: 'green', contests: 2 } });
    expect(by('gfg')).toMatchObject({ status: 'ok', solved: 120, stats: { score: 410, monthlyScore: 22, instituteRank: null, currentStreak: 4, longestStreak: 31 } });
    expect(by('hackerrank')).toMatchObject({ status: 'ok', solved: 33, stats: { badges: [{ name: 'Problem Solving', stars: 3, maxStars: 6 }, { name: 'Python', stars: 2, maxStars: 5 }] } });
    expect(by('github')).toMatchObject({ status: 'ok', solved: null, stats: { publicRepos: 12, followers: 8, stars: 8, joined: '2021-03-04', topLanguages: [{ language: 'TypeScript', repos: 2 }, { language: 'Python', repos: 1 }] } });
    expect(by('kaggle')).toMatchObject({ status: 'linked', stats: null, url: 'https://www.kaggle.com/ashaml' });
    expect(by('code360')).toMatchObject({ status: 'ok', solved: 35, stats: { coding: 30, mcq: 5, easy: 10, moderate: 12, hard: 6, ninja: 2, currentStreak: 1, longestStreak: 9, level: 'Expert' } });
    expect(JSON.stringify(by('code360'))).not.toMatch(/Asha Rao|Example College|a\.png/); // only counts are kept
    // Activity: LeetCode, Codeforces, CodeChef, AtCoder, GeeksforGeeks, HackerRank and GitHub in one calendar.
    expect(view.summary).toMatchObject({ problemsSolved: 150 + 3 + 87 + 64 + 120 + 33 + 35, activeDays: 4, streak: { current: 4, longest: 4 },
      // The last year without GitHub, whose 3 contributions are counted apart.
      submissions: 19, contributions: 3,
      // Everything since the accounts were made. CodeChef lists recent days only, so it is left out and named.
      allTime: { submissions: 260 + 140 + 54 + 36 + 5 + 4, capped: false, without: ['codechef'],
        sites: [{ platform: 'leetcode', submissions: 260 }, { platform: 'atcoder', submissions: 140 }, { platform: 'gfg', submissions: 54 }, { platform: 'code360', submissions: 36 },
          { platform: 'codeforces', submissions: 5 }, { platform: 'hackerrank', submissions: 4 }] },
      calendarSites: ['leetcode', 'codeforces', 'codechef', 'atcoder', 'gfg', 'hackerrank', 'github', 'code360'],
      contestsAttended: 2 + 3 + 3 + 2,
      // One set of DSA questions: LeetCode + GeeksforGeeks (School as basic) + Code360 (MCQs as basic, Moderate as medium, Ninja as hard).
      // HackerRank gives no difficulty.
      distribution: { dsa: { basic: 10 + 5, easy: 70 + 50 + 10, medium: 65 + 45 + 12, hard: 15 + 15 + 6 + 2, other: 33,
        sites: [{ platform: 'leetcode', solved: 150 }, { platform: 'gfg', solved: 120 }, { platform: 'code360', solved: 35 }, { platform: 'hackerrank', solved: 33 }] },
        competitive: [{ platform: 'codeforces', solved: 3 }, { platform: 'codechef', solved: 87 }, { platform: 'atcoder', solved: 64 }] } });
    expect(view.summary.contests.map((c: any) => [c.platform, c.rating, c.maxRating])).toEqual([['leetcode', 1612, 1612], ['codeforces', 1520, 1650], ['codechef', 1688, 1720], ['atcoder', 1004, 1004]]);
    expect(view.summary.topics.slice(0, 3)).toEqual([{ tag: 'Arrays', count: 90 }, { tag: 'Strings', count: 30 }, { tag: 'Dynamic Programming', count: 21 }]);
    expect(view.summary.awards).toEqual([{ platform: 'leetcode', name: '100 Days Badge' }, { platform: 'hackerrank', name: 'Problem Solving ★★★' }, { platform: 'hackerrank', name: 'Python ★★' }]);
    expect(view.summary.calendar).toEqual({ [dayOf(0)]: 3 + 2 + 2 + 4 + 1 + 1 + 2, [dayOf(1)]: 2 + 1, [dayOf(2)]: 2, [dayOf(3)]: 2 });
    expect(view.summary.activity.map((a: any) => [a.platform, a.total, a.activeDays])).toEqual([['leetcode', 5, 2], ['codeforces', 4, 2], ['codechef', 2, 1], ['atcoder', 1, 1],
      ['gfg', 4, 1], ['hackerrank', 1, 1], ['github', 3, 2], ['code360', 2, 1]]);
    expect(view.summary.activity.find((a: any) => a.platform === 'github')).toMatchObject({ calendar: { [dayOf(0)]: 1, [dayOf(2)]: 2 }, streak: { current: 1, longest: 1 } });
    // Nothing about the account goes to the other sites, and the link-only site is never contacted.
    const sent = JSON.stringify(seen);
    expect(sent).not.toContain(email);
    expect(sent).not.toContain('Profile Tester');
    expect(sent).not.toContain('ashaml');
    expect(seen.every(s => !s.headers.cookie && !s.headers.authorization)).toBe(true);
  });

  it('keeps several accounts on one site and adds them up, within the limits', async () => {
    const { agent } = await register();
    await add(agent, 'leetcode', 'asha_codes');
    const view = (await add(agent, 'leetcode', 'leetcode.com/u/asha_alt')).body;
    expect(view.accounts.map((a: any) => a.handle)).toEqual(['asha_codes', 'asha_alt']);
    expect(view.summary).toMatchObject({ problemsSolved: 160, distribution: { dsa: { easy: 80, medium: 65, hard: 15, other: 0, sites: [{ platform: 'leetcode', solved: 160 }] } } });
    expect(view.summary.topics[0]).toEqual({ tag: 'Arrays', count: 94 });
    expect(view.summary.activeDays).toBe(3); // today and yesterday on one account, five days ago on the other
    await add(agent, 'leetcode', 'ASHA_CODES', 409).then(r => expect(r.body.error).toContain('already added'));
    for (const h of ['a1x', 'a2x', 'a3x']) await add(agent, 'kaggle', h);
    await add(agent, 'leetcode', 'one_more');
    await add(agent, 'leetcode', 'two_more');
    await add(agent, 'leetcode', 'three_more');
    await add(agent, 'leetcode', 'too_many', 409).then(r => expect(r.body.error).toBe('You can add up to 5 LeetCode accounts.'));
    await add(agent, 'github', 'https://gitlab.com/asha', 400).then(r => expect(r.body).toMatchObject({ platform: 'github', error: 'That is not a valid GitHub username or profile link.' }));
    await add(agent, 'myspace', 'x', 400);
    // Removing accounts, down to none, removes the record.
    let current = (await agent.get('/api/coding-profiles').expect(200)).body;
    for (const a of current.accounts) current = (await agent.delete(`/api/coding-profiles/accounts/${a.id}`).expect(200)).body;
    expect(current).toMatchObject({ accounts: [], summary: null });
    expect(await CodingProfile.countDocuments()).toBe(0);
    await agent.delete(`/api/coding-profiles/accounts/${new mongoose.Types.ObjectId()}`).expect(404);
  }, 20_000);

  it('reports a missing account, keeps old stats when a site does not answer, and retries a busy Codeforces once', async () => {
    const { agent } = await register();
    await add(agent, 'leetcode', 'asha_codes');
    for (const [p, h] of [['codeforces', 'nobody'], ['codechef', 'nobody_chef'], ['atcoder', 'nobody_ac'], ['gfg', 'nobody_gfg'], ['hackerrank', 'nobody_hr'], ['github', 'missing-user'],
      ['code360', '00000000-0000-0000-0000-000000000000']]) {
      const view = (await add(agent, p, h)).body;
      expect(view.accounts.find((a: any) => a.platform === p)).toMatchObject({ status: 'not_found', stats: null });
    }
    leetcodeDown = true;
    let view = (await agent.post('/api/coding-profiles/refresh').expect(200)).body;
    expect(view.accounts[0]).toMatchObject({ status: 'unavailable', stats: { solved: { all: 150 } } });
    expect(view.summary.problemsSolved).toBe(150);
    await agent.post('/api/coding-profiles/refresh').expect(429).then(r => { expect(r.body.code).toBe('REFRESH_COOLDOWN'); expect(Number(r.headers['retry-after'])).toBeGreaterThan(0); });
    view = (await add(agent, 'codeforces', 'busy')).body;
    expect(view.accounts.find((a: any) => a.handle === 'busy')).toMatchObject({ status: 'ok', stats: { solved: 3 } });
  }, 20_000);

  it('moves usernames saved by the first release into accounts', async () => {
    const { agent } = await register();
    await add(agent, 'kaggle', 'temp');
    const doc = await CodingProfile.findOne().lean();
    await CodingProfile.collection.updateOne({ _id: doc!._id }, { $set: { accounts: [], github: { handle: 'asha-dev', status: 'ok', stats: { publicRepos: 3 }, checkedAt: new Date() } } });
    const view = (await agent.get('/api/coding-profiles').expect(200)).body;
    expect(view.accounts).toEqual([expect.objectContaining({ platform: 'github', handle: 'asha-dev', status: 'ok' })]);
    expect((await CodingProfile.collection.findOne({ _id: doc!._id }))!.github).toBeUndefined();
    await CodingProfile.updateOne({ _id: doc!._id }, { $push: { accounts: { platform: 'code360', handle: 'aaaaaaaa-1111-2222-3333-444444444444', status: 'linked', stats: null, addedAt: new Date(), checkedAt: new Date() } } });
    expect((await agent.get('/api/coding-profiles').expect(200)).body.stale).toBe(true);
    const read = (await agent.post('/api/coding-profiles/refresh').expect(200)).body;
    expect(read.accounts.find((a: any) => a.platform === 'code360')).toMatchObject({ status: 'ok', solved: 35, submissions: 36 });
    expect(read.stale).toBe(false);
    // Stats read before all-time submissions were added are read again.
    await CodingProfile.updateOne({ _id: doc!._id, 'accounts.platform': 'code360' }, { $unset: { 'accounts.$.stats.submissions': 1 } });
    expect((await agent.get('/api/coding-profiles').expect(200)).body.stale).toBe(true);
  });

  it('keeps each person\'s profiles private, includes them in the export and needs sign-in', async () => {
    const a = await register(), b = await register();
    await add(a.agent, 'github', 'asha-dev');
    expect((await b.agent.get('/api/coding-profiles').expect(200)).body.accounts).toEqual([]);
    const exported = (await a.agent.get('/api/account/export').expect(200)).body;
    expect(exported.codingProfiles.accounts).toEqual([expect.objectContaining({ platform: 'github', handle: 'asha-dev', status: 'ok' })]);
    expect(exported.organisations).toEqual([]);
    expect((await b.agent.get('/api/account/export').expect(200)).body.codingProfiles).toBeNull();
    const id = exported.codingProfiles.accounts[0]._id;
    await b.agent.delete(`/api/coding-profiles/accounts/${id}`).expect(404);
    await request(app).get('/api/coding-profiles').expect(401);
  });
});
