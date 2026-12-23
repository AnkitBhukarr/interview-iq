import type { Account, AtCoderStats, Calendar, Code360Stats, RatingPoint, CodeChefStats, CodeforcesStats, GfgStats, GitHubStats, HackerRankStats, ICodingProfile, LeetCodeStats, Platform, PlatformStats } from '../models/CodingProfile.js';
import { operationalEvent } from './monitoring.js';

// Reads public profile stats. Codeforces and GitHub have official public APIs. LeetCode and GeeksforGeeks are read
// from the JSON endpoints their own websites use, AtCoder from its contest-history JSON plus the community AtCoder
// Problems API, CodeChef from its public profile page and HackerRank from its website's REST endpoints. Those are unofficial and may change or block server
// requests; a site that stops answering keeps its last numbers. Only the username is sent to each site.
const TIMEOUT_MS = 8000;
const DAY_MS = 86_400_000;
export const CALENDAR_DAYS = 371; // 53 weeks
const MAX_CODEFORCES_SUBMISSIONS = 10_000;
const USER_AGENT = 'InterviewIQ-coding-profiles';
const trim = (url: string) => url.replace(/\/+$/, '');
const endpoints = () => ({
  leetcode: process.env.LEETCODE_GRAPHQL_URL || 'https://leetcode.com/graphql',
  codeforces: trim(process.env.CODEFORCES_API_URL || 'https://codeforces.com/api'),
  codechef: trim(process.env.CODECHEF_URL || 'https://www.codechef.com'),
  atcoder: trim(process.env.ATCODER_URL || 'https://atcoder.jp'),
  atcoderProblems: trim(process.env.ATCODER_PROBLEMS_API_URL || 'https://kenkoooo.com/atcoder/atcoder-api'),
  gfg: trim(process.env.GFG_API_URL || 'https://authapi.geeksforgeeks.org'),
  gfgPractice: trim(process.env.GFG_PRACTICE_API_URL || 'https://practiceapi.geeksforgeeks.org'),
  hackerrank: trim(process.env.HACKERRANK_URL || 'https://www.hackerrank.com'),
  github: trim(process.env.GITHUB_API_URL || 'https://api.github.com'),
  githubWeb: trim(process.env.GITHUB_WEB_URL || 'https://github.com'),
  code360: trim(process.env.CODE360_API_URL || 'https://www.naukri.com/code360/api/v3/public_section'),
});
export type SiteGroup = 'development' | 'machine_learning' | 'problem_solving';
type Site = { label: string; group: SiteGroup; prefix: string; suffix?: string; stats: boolean; host: RegExp; pattern: RegExp; fromPath: (parts: string[]) => string | undefined };
const after = (segment: string) => (parts: string[]) => (parts[0] === segment ? parts[1] : undefined);
// Every site a person can add, in the order the page lists them. `stats: false` sites keep only the link: they have no
// public data InterviewIQ can read.
export const SITES: Record<Platform, Site> = {
  github: { label: 'GitHub', group: 'development', prefix: 'https://github.com/', stats: true, host: /^(?:www\.)?github\.com$/,
    pattern: /^[A-Za-z0-9](?:[A-Za-z0-9]|-(?=[A-Za-z0-9])){0,38}$/, fromPath: p => p[0] },
  kaggle: { label: 'Kaggle', group: 'machine_learning', prefix: 'https://www.kaggle.com/', stats: false, host: /^(?:www\.)?kaggle\.com$/,
    pattern: /^[A-Za-z0-9_-]{1,40}$/, fromPath: p => p[0] },
  tensortonic: { label: 'TensorTonic', group: 'machine_learning', prefix: 'https://www.tensortonic.com/profile/', stats: false, host: /^(?:www\.)?tensortonic\.com$/,
    pattern: /^[A-Za-z0-9_.-]{1,40}$/, fromPath: after('profile') },
  leetcode: { label: 'LeetCode', group: 'problem_solving', prefix: 'https://leetcode.com/u/', suffix: '/', stats: true, host: /^(?:www\.)?leetcode\.com$/,
    pattern: /^[A-Za-z0-9_-]{1,40}$/, fromPath: p => (p[0] === 'u' ? p[1] : p[0]) },
  code360: { label: 'Code360', group: 'problem_solving', prefix: 'https://www.naukri.com/code360/profile/', stats: true, host: /^(?:www\.)?naukri\.com$/,
    pattern: /^[A-Za-z0-9_-]{1,64}$/, fromPath: p => (p[0] === 'code360' && p[1] === 'profile' ? p[2] : undefined) },
  gfg: { label: 'GeeksforGeeks', group: 'problem_solving', prefix: 'https://www.geeksforgeeks.org/user/', suffix: '/', stats: true, host: /^(?:www\.|auth\.)?geeksforgeeks\.org$/,
    pattern: /^[A-Za-z0-9_.-]{1,40}$/, fromPath: p => (p[0] === 'user' || p[0] === 'profile' ? p[1] : undefined) },
  interviewbit: { label: 'InterviewBit', group: 'problem_solving', prefix: 'https://www.interviewbit.com/profile/', stats: false, host: /^(?:www\.)?interviewbit\.com$/,
    pattern: /^[A-Za-z0-9_.-]{1,40}$/, fromPath: after('profile') },
  codechef: { label: 'CodeChef', group: 'problem_solving', prefix: 'https://www.codechef.com/users/', stats: true, host: /^(?:www\.)?codechef\.com$/,
    pattern: /^[A-Za-z0-9_]{1,40}$/, fromPath: after('users') },
  codeforces: { label: 'Codeforces', group: 'problem_solving', prefix: 'https://codeforces.com/profile/', stats: true, host: /^(?:www\.|m[1-3]\.)?codeforces\.com$/,
    pattern: /^[A-Za-z0-9_.-]{1,24}$/, fromPath: after('profile') },
  hackerrank: { label: 'HackerRank', group: 'problem_solving', prefix: 'https://www.hackerrank.com/profile/', stats: true, host: /^(?:www\.)?hackerrank\.com$/,
    pattern: /^[A-Za-z0-9_.-]{1,40}$/, fromPath: p => (p[0] === 'profile' ? p[1] : p[0]) },
  hackerearth: { label: 'HackerEarth', group: 'problem_solving', prefix: 'https://www.hackerearth.com/@', stats: false, host: /^(?:www\.)?hackerearth\.com$/,
    pattern: /^[A-Za-z0-9_.-]{1,40}$/, fromPath: p => (p[0]?.startsWith('@') ? p[0].slice(1) : undefined) },
  atcoder: { label: 'AtCoder', group: 'problem_solving', prefix: 'https://atcoder.jp/users/', stats: true, host: /^(?:www\.)?atcoder\.jp$/,
    pattern: /^[A-Za-z0-9_]{3,16}$/, fromPath: after('users') },
};
export const PLATFORM_LABEL = Object.fromEntries(Object.entries(SITES).map(([id, site]) => [id, site.label])) as Record<Platform, string>;
// For the page: what to show for each site.
export const siteList = () => (Object.entries(SITES) as [Platform, Site][]).map(([id, s]) => ({ id, label: s.label, group: s.group, prefix: s.prefix, stats: s.stats }));

// A username or a link to the profile. Returns '' for nothing, null when it is not a valid username for that site.
export function parseHandle(platform: Platform, input: string): string | null {
  const site = SITES[platform];
  let value = input.trim().replace(/^@/, '');
  if (!value) return '';
  if (/[/:]/.test(value)) {
    let url: URL;
    try { url = new URL(/^https?:\/\//i.test(value) ? value : `https://${value}`); } catch { return null; }
    if (!site.host.test(url.hostname.toLowerCase())) return null;
    value = site.fromPath(url.pathname.split('/').filter(Boolean)) ?? '';
    try { value = decodeURIComponent(value); } catch { return null; }
  }
  return site.pattern.test(value) ? value : null;
}
export const profileUrl = (platform: Platform, handle: string) => `${SITES[platform].prefix}${encodeURIComponent(handle)}${SITES[platform].suffix ?? ''}`;

export type FetchResult = { status: 'ok'; stats: PlatformStats } | { status: 'not_found' | 'unavailable' };
class Unavailable extends Error { constructor(readonly httpStatus?: number) { super('unavailable'); } }
class NotFound extends Error {}

async function get(url: string, init: { method?: string; headers?: Record<string, string>; body?: string; redirect?: 'error' | 'manual' } = {}) {
  const res = await fetch(url, { method: init.method, body: init.body, redirect: init.redirect ?? 'error', signal: AbortSignal.timeout(TIMEOUT_MS),
    headers: { 'User-Agent': USER_AGENT, Accept: 'application/json', ...init.headers } });
  const text = await res.text();
  let body: any = null;
  try { body = JSON.parse(text); } catch { /* not JSON */ }
  return { status: res.status, body, text };
}
const dayKey = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const since = (now: Date) => dayKey(now.getTime() - (CALENDAR_DAYS - 1) * DAY_MS);
const count = (n: unknown) => { const v = Number(n); return Number.isFinite(v) && v >= 0 ? Math.round(v) : 0; };
const maybe = (n: unknown) => { const v = Number(n); return n !== null && n !== '' && Number.isFinite(v) ? Math.round(v) : null; };
const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
// Day counts for the last year from [date, count] pairs; dates may lack leading zeros ("2026-1-7"). Anything else is skipped.
function calendarFrom(entries: [unknown, unknown][], now: Date): Calendar {
  const first = since(now), last = dayKey(now.getTime());
  const calendar: Calendar = {};
  for (const [date, n] of entries) {
    const m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(String(date ?? '').trim());
    if (!m || count(n) <= 0) continue;
    const day = `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
    if (day >= first && day <= last) calendar[day] = (calendar[day] ?? 0) + count(n);
  }
  return calendar;
}
// Calendars and submission totals are extra: when only they fail, the other numbers are still shown.
async function optional<T = Calendar>(read: () => Promise<T | undefined>): Promise<T | undefined> {
  try { return await read(); } catch { return undefined; }
}
const HISTORY_POINTS = 200;
// Rated contests, oldest first, at most the latest 200.
function ratingHistory(rows: { when: unknown; rating: unknown; contest: unknown; rank: unknown }[]): RatingPoint[] {
  const points: RatingPoint[] = [];
  for (const r of rows) {
    const rating = maybe(r.rating);
    const ms = typeof r.when === 'number' ? r.when : Date.parse(String(r.when));
    if (rating === null || !Number.isFinite(ms)) continue;
    points.push({ date: dayKey(ms), rating, contest: String(r.contest ?? '').slice(0, 80), rank: maybe(r.rank) });
  }
  return points.sort((a, b) => a.date.localeCompare(b.date)).slice(-HISTORY_POINTS);
}
const topList = (counts: Map<string, number>, n: number) => [...counts].filter(([, c]) => c > 0).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, n).map(([tag, c]) => ({ tag, count: c }));

const LEETCODE_QUERY = `query profile($username: String!) {
  matchedUser(username: $username) {
    profile { ranking } submitStatsGlobal { acSubmissionNum { difficulty count } } submitStats { totalSubmissionNum { difficulty submissions } } submissionCalendar badges { displayName }
    tagProblemCounts { advanced { tagName problemsSolved } intermediate { tagName problemsSolved } fundamental { tagName problemsSolved } }
  }
  userContestRanking(username: $username) { rating attendedContestsCount topPercentage }
  userContestRankingHistory(username: $username) { attended rating ranking contest { title startTime } }
  allQuestionsCount { difficulty count }
}`;
async function leetcode(handle: string, now: Date): Promise<LeetCodeStats> {
  const { status, body } = await get(endpoints().leetcode, { method: 'POST', body: JSON.stringify({ query: LEETCODE_QUERY, variables: { username: handle } }),
    headers: { 'Content-Type': 'application/json', Referer: 'https://leetcode.com' } });
  if (status !== 200 || !body?.data) throw new Unavailable(status);
  const user = body.data.matchedUser;
  if (!user) {
    if (Array.isArray(body.errors) && body.errors.some((e: any) => /does not exist/i.test(String(e?.message)))) throw new NotFound();
    throw new Unavailable(status);
  }
  const ac = Object.fromEntries((user.submitStatsGlobal?.acSubmissionNum ?? []).map((r: any) => [String(r.difficulty).toLowerCase(), count(r.count)]));
  const all = Object.fromEntries((body.data.allQuestionsCount ?? []).map((r: any) => [String(r.difficulty).toLowerCase(), count(r.count)]));
  const calendar: Calendar = {};
  let raw: Record<string, unknown> = {};
  try { raw = JSON.parse(user.submissionCalendar || '{}'); } catch { /* none */ }
  const first = since(now);
  for (const [seconds, n] of Object.entries(raw)) {
    const day = dayKey(Number(seconds) * 1000);
    if (Number.isFinite(Number(seconds)) && day >= first && count(n) > 0) calendar[day] = (calendar[day] ?? 0) + count(n);
  }
  const contest = body.data.userContestRanking;
  const topics = new Map<string, number>();
  for (const level of ['fundamental', 'intermediate', 'advanced']) {
    for (const t of user.tagProblemCounts?.[level] ?? []) if (typeof t?.tagName === 'string') topics.set(t.tagName.slice(0, 40), count(t.problemsSolved));
  }
  // LeetCode's attendedContestsCount can be lower than the contests its own history marks as attended; the higher wins.
  const attendedRows = (Array.isArray(body.data.userContestRankingHistory) ? body.data.userContestRankingHistory : []).filter((c: any) => c?.attended);
  const history = ratingHistory(attendedRows.map((c: any) => ({ when: count(c.contest?.startTime) * 1000, rating: c.rating, contest: c.contest?.title, rank: c.ranking })));
  const lastRating = history.length ? history[history.length - 1].rating : null;
  return {
    submissions: maybe((user.submitStats?.totalSubmissionNum ?? []).find((r: any) => r?.difficulty === 'All')?.submissions ?? null),
    solved: { all: ac.all ?? 0, easy: ac.easy ?? 0, medium: ac.medium ?? 0, hard: ac.hard ?? 0 },
    totals: all.easy ? { easy: all.easy, medium: all.medium ?? 0, hard: all.hard ?? 0 } : null,
    ranking: typeof user.profile?.ranking === 'number' ? user.profile.ranking : null,
    contest: (contest && typeof contest.rating === 'number') || lastRating !== null
      ? { rating: typeof contest?.rating === 'number' ? Math.round(contest.rating) : lastRating!, attended: Math.max(count(contest?.attendedContestsCount), attendedRows.length),
        topPercentage: typeof contest?.topPercentage === 'number' ? contest.topPercentage : null } : null,
    calendar, topics: topList(topics, 20), history,
    badges: (Array.isArray(user.badges) ? user.badges : []).map((b: any) => String(b?.displayName ?? '').slice(0, 60)).filter(Boolean).slice(0, 12),
  };
}

// Codeforces rank titles by rating (codeforces.com/blog/entry/68288).
export function codeforcesRank(rating: number) {
  const ranks: [number, string][] = [[3000, 'legendary grandmaster'], [2600, 'international grandmaster'], [2400, 'grandmaster'], [2300, 'international master'],
    [2100, 'master'], [1900, 'candidate master'], [1600, 'expert'], [1400, 'specialist'], [1200, 'pupil']];
  return ranks.find(([min]) => rating >= min)?.[1] ?? 'newbie';
}
async function codeforcesCall(path: string) {
  // The API allows about one call every two seconds per address; a refused call is retried once.
  for (let attempt = 0; ; attempt++) {
    const { status, body } = await get(`${endpoints().codeforces}/${path}`);
    if (body?.status === 'OK') return body.result;
    const comment = String(body?.comment ?? '');
    if (/not found/i.test(comment)) throw new NotFound();
    if (attempt === 0 && /call limit/i.test(comment)) { await new Promise(r => setTimeout(r, 2100)); continue; }
    throw new Unavailable(status);
  }
}
async function codeforces(handle: string, now: Date): Promise<CodeforcesStats> {
  const h = encodeURIComponent(handle);
  const contests: any[] = await codeforcesCall(`user.rating?handle=${h}`);
  const submissions: any[] = await codeforcesCall(`user.status?handle=${h}&from=1&count=${MAX_CODEFORCES_SUBMISSIONS}`);
  const solved = new Set<string>();
  const tags = new Map<string, number>();
  const calendar: Calendar = {};
  const first = since(now);
  for (const s of submissions) {
    const day = dayKey(count(s?.creationTimeSeconds) * 1000);
    if (day >= first) calendar[day] = (calendar[day] ?? 0) + 1;
    if (s?.verdict !== 'OK' || !s.problem) continue;
    const key = `${s.problem.contestId ?? s.problem.problemsetName ?? ''}/${s.problem.index ?? s.problem.name}`;
    if (solved.has(key)) continue;
    solved.add(key);
    for (const tag of Array.isArray(s.problem.tags) ? s.problem.tags : []) if (typeof tag === 'string' && !tag.startsWith('*')) tags.set(tag, (tags.get(tag) ?? 0) + 1);
  }
  const ratings = contests.map(c => c?.newRating).filter((r): r is number => typeof r === 'number');
  const rating = ratings.length ? ratings[ratings.length - 1] : null;
  const maxRating = ratings.length ? Math.max(...ratings) : null;
  return {
    rating, maxRating, rank: rating === null ? null : codeforcesRank(rating), maxRank: maxRating === null ? null : codeforcesRank(maxRating),
    contests: contests.length, solved: solved.size, calendar, topTags: topList(tags, 20),
    history: ratingHistory(contests.map(c => ({ when: count(c?.ratingUpdateTimeSeconds) * 1000, rating: c?.newRating, contest: c?.contestName, rank: c?.rank }))),
    submissionsRead: submissions.length, capped: submissions.length >= MAX_CODEFORCES_SUBMISSIONS,
  };
}

// CodeChef stars by rating (1★ below 1400 … 7★ from 2500).
export const codechefStars = (rating: number) => [1400, 1600, 1800, 2000, 2200, 2500].filter(min => rating >= min).length + 1;
async function codechef(handle: string, now: Date): Promise<CodeChefStats> {
  // An unknown user is redirected to the home page.
  const { status, text } = await get(`${endpoints().codechef}/users/${encodeURIComponent(handle)}`, { redirect: 'manual', headers: { Accept: 'text/html' } });
  if ((status >= 300 && status < 400) || status === 404) throw new NotFound();
  if (status !== 200) throw new Unavailable(status);
  let history: any[] = [];
  const match = /var all_rating = (\[[\s\S]*?\]);/.exec(text);
  if (match) { try { history = JSON.parse(match[1]); } catch { throw new Unavailable(status); } }
  const solvedMatch = /Total Problems Solved:\s*(\d+)/.exec(text);
  if (!match && !solvedMatch) throw new Unavailable(status); // the page no longer looks like a profile
  const ratings = history.map(c => maybe(c?.rating)).filter((r): r is number => r !== null);
  const rating = ratings.length ? ratings[ratings.length - 1] : null;
  let calendar: Calendar | undefined;
  const daily = /userDailySubmissionsStats\s*=\s*(\[[\s\S]*?\]);/.exec(text);
  if (daily) { try { const rows = JSON.parse(daily[1]); if (Array.isArray(rows)) calendar = calendarFrom(rows.map((r: any) => [r?.date, r?.value]), now); } catch { /* none */ } }
  return { rating, maxRating: ratings.length ? Math.max(...ratings) : null, stars: rating === null ? null : codechefStars(rating), contests: history.length,
    // The page lists only recent days of submissions, so there is no all-time total.
    solved: solvedMatch ? count(solvedMatch[1]) : null, submissions: null, calendar,
    history: ratingHistory(history.map(c => ({ when: `${String(c?.end_date ?? '').slice(0, 10)}T00:00:00Z`, rating: c?.rating, contest: c?.name, rank: c?.rank }))) };
}

// AtCoder colours by rating.
export function atcoderColour(rating: number) {
  const colours: [number, string][] = [[2800, 'red'], [2400, 'orange'], [2000, 'yellow'], [1600, 'blue'], [1200, 'cyan'], [800, 'green'], [400, 'brown']];
  return colours.find(([min]) => rating >= min)?.[1] ?? 'grey';
}
const ATCODER_PAGES = 3; // up to 1,500 submissions in the last year
async function atcoder(handle: string, now: Date): Promise<AtCoderStats> {
  const h = encodeURIComponent(handle);
  const [history, accepted] = await Promise.all([
    get(`${endpoints().atcoder}/users/${h}/history/json`),
    // AtCoder Problems (a community project) counts accepted problems and lists submissions; it asks for a second between calls.
    get(`${endpoints().atcoderProblems}/v3/user/ac_rank?user=${h}`),
  ]);
  if (history.status !== 200 || !Array.isArray(history.body)) throw new Unavailable(history.status);
  if (!history.body.length) {
    // No contests yet, or no such user: the profile page tells them apart.
    const page = await get(`${endpoints().atcoder}/users/${h}`, { headers: { Accept: 'text/html' } });
    if (page.status === 404) throw new NotFound();
    if (page.status !== 200) throw new Unavailable(page.status);
  }
  const rated = history.body.filter((c: any) => c?.IsRated);
  const ratings = rated.map((c: any) => maybe(c?.NewRating)).filter((r: number | null): r is number => r !== null);
  const rating = ratings.length ? ratings[ratings.length - 1] : null;
  const calendar = accepted.status === 404 ? {} : await optional(async () => {
    const days: [string, number][] = [];
    let from = Math.floor(Date.parse(`${since(now)}T00:00:00Z`) / 1000);
    for (let page = 0; page < ATCODER_PAGES; page++) {
      await wait(1000);
      const res = await get(`${endpoints().atcoderProblems}/v3/user/submissions?user=${h}&from_second=${from}`);
      if (res.status !== 200 || !Array.isArray(res.body)) return page ? calendarFrom(days, now) : undefined;
      for (const s of res.body) if (Number.isFinite(Number(s?.epoch_second))) days.push([dayKey(Number(s.epoch_second) * 1000), 1]);
      if (res.body.length < 500) break;
      from = Math.max(...res.body.map((s: any) => Number(s?.epoch_second) || 0)) + 1;
    }
    return calendarFrom(days, now);
  });
  const submissions = accepted.status === 404 ? 0 : await optional(async () => {
    await wait(1000);
    const res = await get(`${endpoints().atcoderProblems}/v3/user/submission_count?user=${h}&from_second=0&to_second=${Math.floor(now.getTime() / 1000)}`);
    return res.status === 200 ? maybe(res.body?.count ?? null) : null;
  }) ?? null;
  return { rating, maxRating: ratings.length ? Math.max(...ratings) : null, colour: rating === null ? null : atcoderColour(rating), contests: rated.length,
    solved: accepted.status === 200 ? maybe(accepted.body?.count) : accepted.status === 404 ? 0 : null, submissions, calendar,
    history: ratingHistory(rated.map((c: any) => ({ when: c?.EndTime, rating: c?.NewRating, contest: c?.ContestName, rank: c?.Place }))) };
}

// GeeksforGeeks lists a year of submissions per call. Only date → count pairs are used; any other shape gives no calendar.
// The all-time total adds up every year since the account was made; if any year cannot be read there is no total.
async function gfgActivity(handle: string, created: unknown, now: Date): Promise<{ calendar?: Calendar; submissions: number | null }> {
  const year = now.getUTCFullYear();
  const read = async (y: number): Promise<[unknown, unknown][]> => {
    const res = await get(`${endpoints().gfgPractice}/api/v1/user/problems/submissions/`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ handle, requestType: 'getYearwiseUserSubmissions', year: String(y), month: '' }) });
    const result = res.body?.result;
    if (res.status !== 200 || !result || typeof result !== 'object' || Array.isArray(result)) throw new Unavailable(res.status);
    return Object.entries(result);
  };
  const recent = await optional(async () => [...await read(year - 1), ...await read(year)]);
  if (!recent) return { submissions: null };
  const firstYear = Number(/^(20\d\d)-/.exec(String(created ?? ''))?.[1]);
  const older = firstYear ? await optional(async () => (await Promise.all(Array.from({ length: Math.max(0, year - 1 - firstYear) }, (_, i) => read(firstYear + i)))).flat()) : undefined;
  return { calendar: calendarFrom(recent, now), submissions: older ? [...older, ...recent].reduce((sum, [, n]) => sum + count(n), 0) : null };
}
// The same endpoint without a year lists every solved question under its difficulty. Only how many there are is kept.
async function gfgLevels(handle: string) {
  const res = await get(`${endpoints().gfgPractice}/api/v1/user/problems/submissions/`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ handle, requestType: '', year: '', month: '' }) });
  const result = res.body?.result;
  if (res.status !== 200 || !result || typeof result !== 'object' || Array.isArray(result)) return undefined;
  const levels = { basic: 0, easy: 0, medium: 0, hard: 0 };
  for (const [name, questions] of Object.entries(result)) {
    const level = name.toLowerCase() === 'school' ? 'basic' : name.toLowerCase();
    if (level in levels && questions && typeof questions === 'object') levels[level as keyof typeof levels] += Object.keys(questions).length;
  }
  return levels;
}
async function gfg(handle: string, now: Date): Promise<GfgStats> {
  const { status, body } = await get(`${endpoints().gfg}/api-get/user-profile-info/?handle=${encodeURIComponent(handle)}`);
  if (status === 400 && /not found/i.test(String(body?.message))) throw new NotFound();
  const d = body?.data;
  if (status !== 200 || !d || typeof d !== 'object') throw new Unavailable(status);
  const [levels, activity] = await Promise.all([optional(() => gfgLevels(handle)), gfgActivity(handle, d.created_date, now)]);
  return { solved: count(d.total_problems_solved), levels: levels ?? null, score: count(d.score), monthlyScore: count(d.monthly_score), instituteRank: maybe(d.institute_rank) || null,
    currentStreak: count(d.pod_solved_current_streak), longestStreak: count(d.pod_solved_longest_streak), ...activity };
}

async function hackerrank(handle: string, now: Date): Promise<HackerRankStats> {
  const h = encodeURIComponent(handle);
  const [profile, badges, days] = await Promise.all([get(`${endpoints().hackerrank}/rest/contests/master/hackers/${h}/profile`), get(`${endpoints().hackerrank}/rest/hackers/${h}/badges`),
    get(`${endpoints().hackerrank}/rest/hackers/${h}/submission_histories`).catch(() => null)]);
  if (profile.status === 404) throw new NotFound();
  if (profile.status !== 200 || badges.status !== 200 || !Array.isArray(badges.body?.models)) throw new Unavailable(profile.status === 200 ? badges.status : profile.status);
  const models: any[] = badges.body.models;
  const solved = models.filter(b => typeof b?.solved === 'number');
  // Date → count for every day since the account was made.
  const daily = days?.status === 200 && days.body && typeof days.body === 'object' && !Array.isArray(days.body) ? Object.entries(days.body) : null;
  return {
    badges: models.filter(b => typeof b?.badge_name === 'string' && count(b.stars) > 0)
      .map(b => ({ name: String(b.badge_name).slice(0, 60), stars: count(b.stars), maxStars: count(b.total_stars) }))
      .sort((a, b) => b.stars - a.stars || a.name.localeCompare(b.name)).slice(0, 8),
    solved: solved.length ? solved.reduce((sum, b) => sum + count(b.solved), 0) : null,
    submissions: daily ? daily.reduce((sum, [, n]) => sum + count(n), 0) : null, calendar: daily ? calendarFrom(daily, now) : undefined,
  };
}

// Code360 (Coding Ninjas): the public endpoints its profile page uses. Profiles are addressed by an id, not a name.
// Only counts are kept; the name, college and photo it also returns are not.
async function code360(handle: string, now: Date): Promise<Code360Stats> {
  const base = endpoints().code360, id = encodeURIComponent(handle), q = 'app_context=publicsection&naukri_request=true';
  const details = await get(`${base}/profile/user_details?uuid=${id}&${q}`);
  if (details.status === 404) throw new NotFound();
  const user = details.body?.data, problems = user?.dsa_domain_data?.problem_count_data;
  if (details.status !== 200 || !problems || typeof problems !== 'object') throw new Unavailable(details.status);
  const levels = Object.fromEntries((Array.isArray(problems.difficulty_data) ? problems.difficulty_data : []).map((d: any) => [String(d?.level).toLowerCase(), count(d?.count)]));
  const first = since(now), today = dayKey(now.getTime());
  const [streak, activity] = await Promise.all([
    get(`${base}/streaks/fetch_curr_and_long_streak?uuid=${id}&${q}`).catch(() => null),
    get(`${base}/profile/contributions?uuid=${id}&start_date=${encodeURIComponent(`${first}T00:00:00+00:00`)}&end_date=${encodeURIComponent(`${today}T23:59:59+00:00`)}&is_stats_required=true&unified=true&${q}`).catch(() => null),
  ]);
  const data = activity?.status === 200 ? activity.body?.data : null;
  // type_count_map counts everything solved by kind: "0" is coding problems, the rest are the MCQs the profile page shows.
  const types = data?.type_count_map && typeof data.type_count_map === 'object' ? data.type_count_map : {};
  const mcq = Object.entries(types).filter(([kind]) => kind !== '0').reduce((sum, [, n]) => sum + count(n), 0);
  const calendar = await optional(async () => {
    const map = data?.contribution_map;
    return map && typeof map === 'object' && !Array.isArray(map) ? calendarFrom(Object.entries(map).map(([day, v]: [string, any]) => [day, v?.total]), now) : undefined;
  });
  const coding = count(problems.total_count);
  return {
    solved: coding + mcq, submissions: maybe(data?.total_submission_count ?? null), coding, mcq, easy: levels.easy ?? 0, moderate: levels.moderate ?? levels.medium ?? 0, hard: levels.hard ?? 0, ninja: levels.ninja ?? 0,
    currentStreak: count(streak?.status === 200 ? streak.body?.data?.current_streak : 0), longestStreak: count(streak?.status === 200 ? streak.body?.data?.longest_streak : 0),
    level: typeof user.user_level_name === 'string' ? user.user_level_name.slice(0, 40) : null, calendar,
  };
}

// GitHub's public contribution graph: each day is a cell with a date, and a tooltip with the count ("3 contributions on …").
async function githubCalendar(handle: string, now: Date) {
  const { status, text } = await get(`${endpoints().githubWeb}/users/${encodeURIComponent(handle)}/contributions`, { headers: { Accept: 'text/html' } });
  if (status !== 200) return undefined;
  const dates = new Map<string, string>();
  for (const [cell] of text.matchAll(/<td\b[^>]*>/g)) {
    const date = /\bdata-date="([^"]+)"/.exec(cell)?.[1], id = /\bid="([^"]+)"/.exec(cell)?.[1];
    if (date && id) dates.set(id, date);
  }
  if (!dates.size) return undefined;
  const entries: [string, number][] = [];
  for (const [, id, label] of text.matchAll(/<tool-tip\b[^>]*\bfor="([^"]+)"[^>]*>([^<]*)<\/tool-tip>/g)) {
    const date = dates.get(id), n = /^\s*(\d[\d,]*)\s+contribution/.exec(label)?.[1];
    if (date && n) entries.push([date, Number(n.replace(/,/g, ''))]);
  }
  return calendarFrom(entries, now);
}
async function github(handle: string, now: Date): Promise<GitHubStats> {
  const headers: Record<string, string> = { Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28',
    ...(process.env.GITHUB_TOKEN ? { Authorization: `Bearer ${process.env.GITHUB_TOKEN}` } : {}) };
  const base = `${endpoints().github}/users/${encodeURIComponent(handle)}`;
  const user = await get(base, { headers });
  if (user.status === 404) throw new NotFound();
  if (user.status !== 200 || !user.body) throw new Unavailable(user.status);
  const [repos, calendar] = await Promise.all([get(`${base}/repos?per_page=100&sort=pushed&type=owner`, { headers }), optional(() => githubCalendar(handle, now))]);
  if (repos.status !== 200 || !Array.isArray(repos.body)) throw new Unavailable(repos.status);
  const own = repos.body.filter((r: any) => r && !r.fork);
  const languages = new Map<string, number>();
  for (const r of own) if (typeof r.language === 'string') languages.set(r.language, (languages.get(r.language) ?? 0) + 1);
  return {
    publicRepos: count(user.body.public_repos), followers: count(user.body.followers),
    stars: own.reduce((sum: number, r: any) => sum + count(r.stargazers_count), 0),
    topLanguages: [...languages].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 5).map(([language, n]) => ({ language, repos: n })),
    joined: typeof user.body.created_at === 'string' ? user.body.created_at.slice(0, 10) : '', calendar,
  };
}

export async function fetchPlatform(platform: Platform, handle: string, now = new Date()): Promise<FetchResult> {
  try {
    const stats = platform === 'leetcode' ? await leetcode(handle, now) : platform === 'codeforces' ? await codeforces(handle, now)
      : platform === 'codechef' ? await codechef(handle, now) : platform === 'atcoder' ? await atcoder(handle, now) : platform === 'gfg' ? await gfg(handle, now)
      : platform === 'hackerrank' ? await hackerrank(handle, now) : platform === 'github' ? await github(handle, now)
      : platform === 'code360' ? await code360(handle, now) : null;
    if (!stats) throw new Error('This site has no readable stats.');
    return { status: 'ok', stats };
  } catch (err) {
    if (err instanceof NotFound) return { status: 'not_found' };
    // The username is personal data, so only the site and the HTTP status are logged.
    console.warn('Coding profile fetch failed:', JSON.stringify({ platform, httpStatus: err instanceof Unavailable ? err.httpStatus ?? null : null,
      error: err instanceof Unavailable ? 'unexpected_response' : err instanceof Error ? err.name : 'unknown' }));
    operationalEvent('coding_profile_unavailable', 'WARNING');
    return { status: 'unavailable' };
  }
}

// Reads several accounts: different sites at once, accounts on the same site one after another, a second apart for
// the sites that ask for gentle use.
const GAP_MS: Partial<Record<Platform, number>> = { codeforces: 1000, atcoder: 1000 };
export async function fetchAccounts(accounts: Pick<Account, 'platform' | 'handle'>[], now = new Date()) {
  const results = new Map<number, FetchResult>();
  const bySite = new Map<Platform, number[]>();
  accounts.forEach((a, i) => bySite.set(a.platform, [...(bySite.get(a.platform) ?? []), i]));
  await Promise.all([...bySite].map(async ([platform, indexes]) => {
    for (const [n, i] of indexes.entries()) {
      if (n > 0 && GAP_MS[platform]) await new Promise(r => setTimeout(r, GAP_MS[platform]));
      results.set(i, await fetchPlatform(platform, accounts[i].handle, now));
    }
  }));
  return accounts.map((_, i) => results.get(i)!);
}

// The stored fields after a fetch: a missing account drops old stats; a site that did not answer keeps them.
export function applyResult(account: Pick<Account, 'stats' | 'fetchedAt'>, result: FetchResult, now: Date): Pick<Account, 'status' | 'stats' | 'fetchedAt' | 'checkedAt'> {
  if (result.status === 'ok') return { status: 'ok', stats: result.stats, fetchedAt: now, checkedAt: now };
  if (result.status === 'not_found') return { status: 'not_found', stats: null, fetchedAt: undefined, checkedAt: now };
  return { status: 'unavailable', stats: account.stats ?? null, fetchedAt: account.fetchedAt, checkedAt: now };
}

// Accounts are read again when the page opens and the numbers are older than this.
export const STALE_MS = 3600_000;
export const REFRESH_COOLDOWN_MS = 10 * 60_000;
const withoutCalendar = (stats: PlatformStats | null | undefined) => {
  if (!stats) return null;
  const { calendar: _calendar, ...rest } = stats as PlatformStats & { calendar?: Calendar };
  return rest;
};
// Problems (HackerRank: challenges) solved as each site counts them; null when the site does not say.
export function solvedCount(platform: Platform, stats: PlatformStats | null | undefined): number | null {
  if (!stats) return null;
  if (platform === 'leetcode') return (stats as LeetCodeStats).solved.all;
  if (platform === 'github') return null;
  return (stats as CodeforcesStats | CodeChefStats | AtCoderStats | GfgStats | HackerRankStats | Code360Stats).solved ?? null;
}
// Every submission ever made, as the site counts them; null when it does not say. GitHub has contributions, not submissions.
export function submissionCount(platform: Platform, stats: PlatformStats | null | undefined): number | null {
  if (!stats || platform === 'github') return null;
  if (platform === 'codeforces') return (stats as CodeforcesStats).submissionsRead ?? null;
  return (stats as LeetCodeStats | Code360Stats).submissions ?? null;
}
// Days in a row with at least one submission, ending today or yesterday (UTC), and the longest run in the window.
export function streaks(calendar: Calendar, now: Date) {
  const today = dayKey(now.getTime());
  let current = 0;
  let day = calendar[today] ? now.getTime() : now.getTime() - DAY_MS;
  while (calendar[dayKey(day)]) { current++; day -= DAY_MS; }
  let longest = 0; let run = 0;
  for (let i = CALENDAR_DAYS - 1; i >= 0; i--) {
    if (calendar[dayKey(now.getTime() - i * DAY_MS)]) longest = Math.max(longest, ++run); else run = 0;
  }
  return { current, longest };
}
// Contests and ratings per account, for the contest and rating panels.
function contestInfo(platform: Platform, stats: PlatformStats | null | undefined) {
  if (!stats) return null;
  if (platform === 'leetcode') {
    const s = stats as LeetCodeStats, history = s.history ?? [];
    return s.contest ? { contests: Math.max(s.contest.attended, history.length), rating: s.contest.rating, maxRating: Math.max(s.contest.rating, ...history.map(h => h.rating)) } : null;
  }
  if (platform === 'codeforces' || platform === 'codechef' || platform === 'atcoder') {
    const s = stats as CodeforcesStats | CodeChefStats | AtCoderStats;
    return s.contests ? { contests: s.contests, rating: s.rating, maxRating: s.maxRating } : null;
  }
  return null;
}
// Topic names differ by site ("Dynamic Programming", "dp"); these merge the common ones.
const TOPIC_NAMES: Record<string, string> = { dp: 'Dynamic Programming', 'dynamic programming': 'Dynamic Programming', greedy: 'Greedy', math: 'Math', array: 'Arrays', arrays: 'Arrays',
  string: 'Strings', strings: 'Strings', graphs: 'Graphs', graph: 'Graphs', 'binary search': 'Binary Search', 'dfs and similar': 'DFS and BFS', 'depth-first search': 'DFS and BFS',
  'breadth-first search': 'DFS and BFS', trees: 'Trees', tree: 'Trees', 'hash table': 'Hashing', hashing: 'Hashing', sorting: 'Sorting', sortings: 'Sorting', 'two pointers': 'Two Pointers',
  'number theory': 'Number Theory', 'data structures': 'Data Structures', implementation: 'Implementation', 'bit manipulation': 'Bit Manipulation', bitmasks: 'Bit Manipulation' };
const topicName = (tag: string) => TOPIC_NAMES[tag.toLowerCase()] ?? tag.replace(/\b\w/g, c => c.toUpperCase());
// Question distribution: competitive sites by site, everything else as one set of DSA questions by difficulty.
const COMPETITIVE: Platform[] = ['codeforces', 'codechef', 'atcoder'];
const DSA: Platform[] = ['leetcode', 'gfg', 'code360', 'hackerrank'];
export function profileView(doc: Pick<ICodingProfile, 'accounts' | 'refreshedAt'> | null, now = new Date()) {
  const list = doc?.accounts ?? [];
  const accounts = list.map(a => ({ id: String(a._id), platform: a.platform, handle: a.handle, status: a.status, url: profileUrl(a.platform, a.handle),
    stats: withoutCalendar(a.stats), solved: solvedCount(a.platform, a.stats), submissions: submissionCount(a.platform, a.stats), fetchedAt: a.fetchedAt ?? null, checkedAt: a.checkedAt ?? null }));
  const nextRefreshAt = doc?.refreshedAt && now.getTime() - new Date(doc.refreshedAt).getTime() < REFRESH_COOLDOWN_MS
    ? new Date(new Date(doc.refreshedAt).getTime() + REFRESH_COOLDOWN_MS) : null;
  if (!list.length) return { accounts, summary: null, stale: false, nextRefreshAt };
  const first = since(now);
  const calendar: Calendar = {};
  const perSite = new Map<Platform, Calendar>();
  for (const a of list) {
    const days = (a.stats as { calendar?: Calendar } | null | undefined)?.calendar;
    if (!days) continue;
    const site = perSite.get(a.platform) ?? {};
    perSite.set(a.platform, site);
    for (const [day, n] of Object.entries(days)) if (day >= first) { calendar[day] = (calendar[day] ?? 0) + n; site[day] = (site[day] ?? 0) + n; }
  }
  const calendarSites = [...perSite.keys()];
  const total = (c: Calendar) => Object.values(c).reduce((sum, n) => sum + n, 0);
  const activity = [...perSite].map(([platform, c]) => ({ platform, calendar: c, total: total(c), activeDays: Object.keys(c).length, streak: streaks(c, now) }));
  const contributions = perSite.has('github') ? total(perSite.get('github')!) : 0;
  // All-time submissions per site, most first. A site is left out, and named, when any of its accounts has no total.
  const submitters = [...new Set(accounts.filter(a => a.stats && a.platform !== 'github').map(a => a.platform))];
  const untold = submitters.filter(p => accounts.some(a => a.platform === p && a.stats && a.submissions === null));
  const submissionSites = submitters.filter(p => !untold.includes(p))
    .map(p => ({ platform: p, submissions: accounts.filter(a => a.platform === p).reduce((sum, a) => sum + (a.submissions ?? 0), 0) })).sort((a, b) => b.submissions - a.submissions);
  const counted = accounts.filter(a => a.solved !== null);
  const bySite = (sites: Platform[]) => sites.flatMap(p => { const n = counted.filter(a => a.platform === p).reduce((sum, a) => sum + (a.solved ?? 0), 0);
    return counted.some(a => a.platform === p) ? [{ platform: p, solved: n }] : []; });
  // other: solved on a site that gives no difficulty for them (HackerRank, or GeeksforGeeks when its list cannot be read).
  const levels = { basic: 0, easy: 0, medium: 0, hard: 0, other: 0 };
  const topics = new Map<string, number>();
  const awards: { platform: Platform; name: string }[] = [];
  const contests: { accountId: string; platform: Platform; handle: string; contests: number; rating: number | null; maxRating: number | null }[] = [];
  for (const a of list) {
    if (a.platform === 'leetcode' && a.stats) {
      const s = a.stats as LeetCodeStats;
      levels.easy += s.solved.easy; levels.medium += s.solved.medium; levels.hard += s.solved.hard;
      for (const t of s.topics ?? []) topics.set(topicName(t.tag), (topics.get(topicName(t.tag)) ?? 0) + t.count);
      for (const name of s.badges ?? []) awards.push({ platform: a.platform, name });
    }
    // Code360's MCQs count as basic, Moderate as medium, and Ninja problems as hard.
    if (a.platform === 'code360' && a.stats) {
      const s = a.stats as Code360Stats;
      levels.basic += s.mcq ?? 0; levels.easy += s.easy; levels.medium += s.moderate; levels.hard += s.hard + s.ninja;
    }
    if (a.platform === 'gfg' && a.stats) {
      const l = (a.stats as GfgStats).levels;
      if (l) { levels.basic += l.basic; levels.easy += l.easy; levels.medium += l.medium; levels.hard += l.hard; }
    }
    if (a.platform === 'codeforces' && a.stats) for (const t of (a.stats as CodeforcesStats).topTags) topics.set(topicName(t.tag), (topics.get(topicName(t.tag)) ?? 0) + t.count);
    if (a.platform === 'hackerrank' && a.stats) for (const b of (a.stats as HackerRankStats).badges) awards.push({ platform: a.platform, name: `${b.name} ${'★'.repeat(Math.min(b.stars, 7))}` });
    const info = contestInfo(a.platform, a.stats);
    if (info) contests.push({ accountId: String(a._id), platform: a.platform, handle: a.handle, ...info });
  }
  const dsaSites = bySite(DSA), dsaTotal = dsaSites.reduce((sum, s) => sum + s.solved, 0);
  levels.other = Math.max(0, dsaTotal - levels.basic - levels.easy - levels.medium - levels.hard);
  // Accounts stored as links on a site that now has stats (Code360 before December 2026) count as stale too, and so do
  // stats read before all-time submissions, or GeeksforGeeks difficulties, were added.
  const outdated = (a: Account) => a.status === 'ok' && !!a.stats && a.platform !== 'github' && a.platform !== 'codeforces'
    && ((a.stats as LeetCodeStats).submissions === undefined || (a.platform === 'gfg' && (a.stats as GfgStats).levels === undefined));
  const stale = list.some(a => SITES[a.platform].stats && (outdated(a) || a.status === 'pending' || a.status === 'linked' || !a.checkedAt || now.getTime() - new Date(a.checkedAt).getTime() > STALE_MS));
  return {
    accounts,
    summary: {
      problemsSolved: counted.length ? counted.reduce((sum, a) => sum + (a.solved ?? 0), 0) : null,
      solvedOn: [...new Set(counted.map(a => a.platform))], calendarSites,
      activeDays: Object.keys(calendar).length, streak: streaks(calendar, now), calendar, calendarStart: first,
      // The last year: submissions without GitHub, whose contributions are counted apart. allTime covers everything since each account was made.
      submissions: total(calendar) - contributions, contributions,
      allTime: { submissions: submissionSites.length ? submissionSites.reduce((sum, s) => sum + s.submissions, 0) : null, sites: submissionSites, without: untold,
        capped: list.some(a => a.platform === 'codeforces' && (a.stats as CodeforcesStats | null | undefined)?.capped) },
      activity,
      contestsAttended: contests.reduce((sum, c) => sum + c.contests, 0), contests,
      distribution: { dsa: dsaTotal ? { ...levels, sites: dsaSites } : null, competitive: bySite(COMPETITIVE) },
      topics: topList(topics, 12), awards: awards.slice(0, 24),
    },
    stale, nextRefreshAt,
  };
}
