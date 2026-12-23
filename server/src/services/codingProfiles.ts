import type { Calendar, CodeforcesStats, GitHubStats, ICodingProfile, LeetCodeStats, Platform, PlatformEntry, PlatformStats } from '../models/CodingProfile.js';
import { PLATFORMS } from '../models/CodingProfile.js';
import { operationalEvent } from './monitoring.js';

// Reads public profile stats. Codeforces and GitHub have official public APIs; LeetCode only has the GraphQL endpoint
// its own website uses, which is unofficial and may change or block server requests. Only the username is sent.
const TIMEOUT_MS = 8000;
const DAY_MS = 86_400_000;
export const CALENDAR_DAYS = 371; // 53 weeks
const MAX_CODEFORCES_SUBMISSIONS = 10_000;
const USER_AGENT = 'InterviewIQ-coding-profiles';
const endpoints = () => ({
  leetcode: process.env.LEETCODE_GRAPHQL_URL || 'https://leetcode.com/graphql',
  codeforces: (process.env.CODEFORCES_API_URL || 'https://codeforces.com/api').replace(/\/+$/, ''),
  github: (process.env.GITHUB_API_URL || 'https://api.github.com').replace(/\/+$/, ''),
});
export const PLATFORM_LABEL: Record<Platform, string> = { leetcode: 'LeetCode', codeforces: 'Codeforces', github: 'GitHub' };

const PATTERNS: Record<Platform, RegExp> = {
  leetcode: /^[A-Za-z0-9_-]{1,40}$/,
  codeforces: /^[A-Za-z0-9_.-]{1,24}$/,
  github: /^[A-Za-z0-9](?:[A-Za-z0-9]|-(?=[A-Za-z0-9])){0,38}$/,
};
const HOSTS: Record<Platform, RegExp> = {
  leetcode: /^(?:www\.)?leetcode\.com$/,
  codeforces: /^(?:www\.|m[1-3]\.)?codeforces\.com$/,
  github: /^(?:www\.)?github\.com$/,
};
// A username or a link to the profile. Returns '' for "remove", null when it is not a valid username for that site.
export function parseHandle(platform: Platform, input: string): string | null {
  let value = input.trim().replace(/^@/, '');
  if (!value) return '';
  if (/[/:]/.test(value)) {
    let url: URL;
    try { url = new URL(/^https?:\/\//i.test(value) ? value : `https://${value}`); } catch { return null; }
    if (!HOSTS[platform].test(url.hostname.toLowerCase())) return null;
    const parts = url.pathname.split('/').filter(Boolean);
    value = platform === 'leetcode' ? (parts[0] === 'u' ? parts[1] : parts[0]) ?? ''
      : platform === 'codeforces' ? (parts[0] === 'profile' ? parts[1] : '') ?? ''
      : parts[0] ?? '';
    try { value = decodeURIComponent(value); } catch { return null; }
  }
  return PATTERNS[platform].test(value) ? value : null;
}
export const profileUrl = (platform: Platform, handle: string) => platform === 'leetcode' ? `https://leetcode.com/u/${encodeURIComponent(handle)}/`
  : platform === 'codeforces' ? `https://codeforces.com/profile/${encodeURIComponent(handle)}` : `https://github.com/${encodeURIComponent(handle)}`;

export type FetchResult = { status: 'ok'; stats: PlatformStats } | { status: 'not_found' | 'unavailable' };
class Unavailable extends Error { constructor(readonly httpStatus?: number) { super('unavailable'); } }
class NotFound extends Error {}

async function getJson(url: string, init: { method?: string; headers?: Record<string, string>; body?: string } = {}) {
  const res = await fetch(url, { ...init, redirect: 'error', signal: AbortSignal.timeout(TIMEOUT_MS),
    headers: { 'User-Agent': USER_AGENT, Accept: 'application/json', ...init.headers } });
  const text = await res.text();
  let body: any = null;
  try { body = JSON.parse(text); } catch { /* not JSON */ }
  return { status: res.status, body };
}
const dayKey = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const since = (now: Date) => dayKey(now.getTime() - (CALENDAR_DAYS - 1) * DAY_MS);
const count = (n: unknown) => (typeof n === 'number' && Number.isFinite(n) && n >= 0 ? Math.round(n) : 0);

const LEETCODE_QUERY = `query profile($username: String!) {
  matchedUser(username: $username) { profile { ranking } submitStatsGlobal { acSubmissionNum { difficulty count } } submissionCalendar }
  userContestRanking(username: $username) { rating attendedContestsCount topPercentage }
  allQuestionsCount { difficulty count }
}`;
async function leetcode(handle: string, now: Date): Promise<LeetCodeStats> {
  const { status, body } = await getJson(endpoints().leetcode, { method: 'POST', body: JSON.stringify({ query: LEETCODE_QUERY, variables: { username: handle } }),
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
  return {
    solved: { all: ac.all ?? 0, easy: ac.easy ?? 0, medium: ac.medium ?? 0, hard: ac.hard ?? 0 },
    totals: all.easy ? { easy: all.easy, medium: all.medium ?? 0, hard: all.hard ?? 0 } : null,
    ranking: typeof user.profile?.ranking === 'number' ? user.profile.ranking : null,
    contest: contest && typeof contest.rating === 'number'
      ? { rating: Math.round(contest.rating), attended: count(contest.attendedContestsCount), topPercentage: typeof contest.topPercentage === 'number' ? contest.topPercentage : null } : null,
    calendar,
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
    const { status, body } = await getJson(`${endpoints().codeforces}/${path}`);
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
    contests: contests.length, solved: solved.size, calendar,
    topTags: [...tags].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 6).map(([tag, n]) => ({ tag, count: n })),
    submissionsRead: submissions.length, capped: submissions.length >= MAX_CODEFORCES_SUBMISSIONS,
  };
}

async function github(handle: string): Promise<GitHubStats> {
  const headers: Record<string, string> = { Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28',
    ...(process.env.GITHUB_TOKEN ? { Authorization: `Bearer ${process.env.GITHUB_TOKEN}` } : {}) };
  const base = `${endpoints().github}/users/${encodeURIComponent(handle)}`;
  const user = await getJson(base, { headers });
  if (user.status === 404) throw new NotFound();
  if (user.status !== 200 || !user.body) throw new Unavailable(user.status);
  const repos = await getJson(`${base}/repos?per_page=100&sort=pushed&type=owner`, { headers });
  if (repos.status !== 200 || !Array.isArray(repos.body)) throw new Unavailable(repos.status);
  const own = repos.body.filter((r: any) => r && !r.fork);
  const languages = new Map<string, number>();
  for (const r of own) if (typeof r.language === 'string') languages.set(r.language, (languages.get(r.language) ?? 0) + 1);
  return {
    publicRepos: count(user.body.public_repos), followers: count(user.body.followers),
    stars: own.reduce((sum: number, r: any) => sum + count(r.stargazers_count), 0),
    topLanguages: [...languages].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 5).map(([language, n]) => ({ language, repos: n })),
    joined: typeof user.body.created_at === 'string' ? user.body.created_at.slice(0, 10) : '',
  };
}

export async function fetchPlatform(platform: Platform, handle: string, now = new Date()): Promise<FetchResult> {
  try {
    const stats = platform === 'leetcode' ? await leetcode(handle, now) : platform === 'codeforces' ? await codeforces(handle, now) : await github(handle);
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

// The stored entry after a fetch: a missing account drops old stats; a site that did not answer keeps them.
export function applyResult(entry: PlatformEntry, result: FetchResult, now: Date): PlatformEntry {
  if (result.status === 'ok') return { handle: entry.handle, status: 'ok', stats: result.stats, fetchedAt: now, checkedAt: now };
  if (result.status === 'not_found') return { handle: entry.handle, status: 'not_found', stats: null, checkedAt: now };
  return { handle: entry.handle, status: 'unavailable', stats: entry.stats ?? null, fetchedAt: entry.fetchedAt, checkedAt: now };
}

export const STALE_MS = 12 * 3600_000;
export const REFRESH_COOLDOWN_MS = 10 * 60_000;
const withoutCalendar = (stats: PlatformStats | null | undefined) => {
  if (!stats) return null;
  const { calendar: _calendar, ...rest } = stats as PlatformStats & { calendar?: Calendar };
  return rest;
};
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
export function profileView(doc: Pick<ICodingProfile, Platform | 'refreshedAt'> | null, now = new Date()) {
  const platforms = Object.fromEntries(PLATFORMS.map(p => {
    const e = doc?.[p];
    return [p, e ? { handle: e.handle, status: e.status, url: profileUrl(p, e.handle), stats: withoutCalendar(e.stats), fetchedAt: e.fetchedAt ?? null, checkedAt: e.checkedAt ?? null } : null];
  })) as Record<Platform, null | { handle: string; status: string; url: string; stats: Record<string, unknown> | null; fetchedAt: Date | null; checkedAt: Date | null }>;
  const entries = PLATFORMS.map(p => doc?.[p]).filter((e): e is PlatformEntry => !!e);
  if (!entries.length) return { platforms, summary: null, stale: false, nextRefreshAt: null };
  const first = since(now);
  const calendar: Calendar = {};
  for (const e of entries) {
    for (const [day, n] of Object.entries((e.stats as { calendar?: Calendar } | null)?.calendar ?? {})) if (day >= first) calendar[day] = (calendar[day] ?? 0) + n;
  }
  const lc = doc?.leetcode?.stats as LeetCodeStats | null | undefined;
  const cf = doc?.codeforces?.stats as CodeforcesStats | null | undefined;
  const counted = [lc ? 'leetcode' : null, cf ? 'codeforces' : null].filter(Boolean) as Platform[];
  const stale = entries.some(e => e.status === 'pending' || !e.checkedAt || now.getTime() - new Date(e.checkedAt).getTime() > STALE_MS);
  const nextRefreshAt = doc?.refreshedAt && now.getTime() - new Date(doc.refreshedAt).getTime() < REFRESH_COOLDOWN_MS
    ? new Date(new Date(doc.refreshedAt).getTime() + REFRESH_COOLDOWN_MS) : null;
  return {
    platforms,
    summary: {
      problemsSolved: counted.length ? (lc?.solved.all ?? 0) + (cf?.solved ?? 0) : null, solvedOn: counted,
      activeDays: Object.keys(calendar).length, streak: streaks(calendar, now), calendar, calendarStart: first,
    },
    stale, nextRefreshAt,
  };
}
