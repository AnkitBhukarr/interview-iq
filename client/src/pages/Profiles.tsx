import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Activity, Award, CircleAlert, CircleCheck, ExternalLink, Link2, LoaderCircle, Plus, RefreshCw, Settings2, Trash2, X } from 'lucide-react';
import { api, ApiError, type AtCoderStats, type Code360Stats, type CodeChefStats, type CodeforcesStats, type CodingProfiles, type GfgStats, type GitHubStats, type LeetCodeStats, type ProfileAccount, type ProfilePlatform, type ProfileSite, type RatingPoint } from '../lib/api';
import { LoadingScreen } from '../components/Layout';

// Coding profiles: accounts on coding sites, their public stats and a combined picture of a learner's practice.
const GROUPS = [{ id: 'problem_solving', label: 'Problem solving' }, { id: 'development', label: 'Development' }, { id: 'machine_learning', label: 'Machine learning' }] as const;
const MARK: Record<ProfilePlatform, string> = { github: 'GH', kaggle: 'K', tensortonic: 'TT', leetcode: 'LC', code360: 'C3', gfg: 'GfG', interviewbit: 'IB', codechef: 'CC', codeforces: 'CF', hackerrank: 'HR', hackerearth: 'HE', atcoder: 'AC' };
const number = (n: number) => n.toLocaleString('en-IN');
const capitalise = (s: string) => s.replace(/\b\w/g, c => c.toUpperCase());
const day = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
function ago(iso: string) {
  const minutes = Math.round((Date.now() - new Date(iso).getTime()) / 60_000);
  const rtf = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });
  if (minutes < 1) return 'just now';
  if (minutes < 60) return rtf.format(-minutes, 'minute');
  if (minutes < 48 * 60) return rtf.format(-Math.round(minutes / 60), 'hour');
  return rtf.format(-Math.round(minutes / 1440), 'day');
}
const refreshProfiles = () => api<CodingProfiles>('/coding-profiles/refresh', { method: 'POST', timeoutMs: 90_000 });
export function SiteMark({ platform }: { platform: ProfilePlatform }) { return <span className={`site-mark ${platform}`} aria-hidden="true">{MARK[platform]}</span>; }

export function ProfilesPage() {
  const [data, setData] = useState<CodingProfiles | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [managing, setManaging] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  useEffect(() => {
    let live = true;
    api<CodingProfiles>('/coding-profiles').then(d => {
      if (!live) return;
      setData(d);
      // Stats older than about half a day are read again in the background.
      if (d.stale && !d.nextRefreshAt) {
        setRefreshing(true);
        refreshProfiles().then(r => { if (live) setData(r); }).catch(() => {}).finally(() => { if (live) setRefreshing(false); });
      }
    }).catch(e => { if (live) setError(e.message); });
    return () => { live = false; };
  }, []);
  async function onRefresh() {
    setRefreshing(true); setError(''); setNotice('');
    try { setData(await refreshProfiles()); }
    catch (e) {
      if (e instanceof ApiError && e.status === 429) setNotice('Your profiles were refreshed a few minutes ago. Try again in a little while.');
      else setError(e instanceof Error ? e.message : 'Refresh failed.');
    } finally { setRefreshing(false); }
  }
  if (!data) return error ? <div className="alert error" role="alert">{error}</div> : <LoadingScreen/>;
  const label = (p: ProfilePlatform) => data.sites.find(s => s.id === p)?.label ?? p;
  const s = data.summary;
  const readable = data.accounts.some(a => data.sites.find(x => x.id === a.platform)?.stats);
  return <div className="page-enter cp-page">
    <div className="page-heading"><div><span className="eyebrow"><Activity size={14}/> CODING PROFILES</span><h1>Coding profiles</h1>
      <p>Your practice on LeetCode, Codeforces, CodeChef, GitHub and more, in one place.</p></div>
      {data.accounts.length > 0 && <div className="profile-actions">
        <button type="button" className="button secondary" onClick={() => setManaging(true)}><Settings2 size={15}/> Manage platforms</button>
        {readable && <button type="button" className="button primary" onClick={onRefresh} disabled={refreshing}><RefreshCw size={15} className={refreshing ? 'spin' : ''}/> {refreshing ? 'Refreshing…' : 'Refresh'}</button>}
      </div>}
    </div>
    {error && <div className="alert error" role="alert">{error}</div>}
    {notice && <div className="alert warning" role="status">{notice}</div>}
    {!data.accounts.length ? <section className="card cp-empty">
      <h2>Bring your coding profiles together</h2>
      <p>Add the sites you practise on. InterviewIQ reads each one's public profile and shows your problems solved, contest ratings, topics and streaks here, next to your interview practice.</p>
      {/* After the first account the dashboard appears, with this list in a dialog so more can be added straight away. */}
      <PlatformManager data={data} onChange={d => { setData(d); if (d.accounts.length) setManaging(true); }}/>
    </section> : <div className="cp-layout">
      <aside className="cp-side"><AccountsPanel data={data} label={label} onManage={() => setManaging(true)}/></aside>
      <div className="cp-main">
        {s && <div className="cp-metrics">
          <Figure label="Questions solved" value={s.problemsSolved === null ? '—' : number(s.problemsSolved)} note={s.solvedOn.length ? s.solvedOn.map(label).join(' · ') : 'Add a problem-solving site'}/>
          <Figure label="Total submissions" value={s.allTime.submissions === null ? '—' : `${number(s.allTime.submissions)}${s.allTime.capped ? '+' : ''}`}
            note={[s.allTime.sites.length ? `All time: ${s.allTime.sites.map(x => `${label(x.platform)} ${number(x.submissions)}`).join(' · ')}` : 'No submissions to count yet',
              s.allTime.without.length ? `${s.allTime.without.map(label).join(' and ')} not included: total not available` : ''].filter(Boolean).join('. ')}/>
          <Figure label="Active days" value={number(s.activeDays)} note={s.calendarSites.length ? `In the last year, across ${s.calendarSites.length} ${s.calendarSites.length === 1 ? 'site' : 'sites'}` : 'No daily activity yet'}/>
          <Figure label="Contests attended" value={number(s.contestsAttended)} note={s.contests.length ? s.contests.map(c => `${label(c.platform)} ${c.contests}`).join(' · ') : 'No rated contests yet'}/>
        </div>}
        {s && s.calendarSites.length > 0 && <Heatmap summary={s} label={label}/>}
        <RatingChart accounts={data.accounts} label={label}/>
        {s && s.topics.length > 0 && <Topics topics={s.topics}/>}
        {s && s.awards.length > 0 && <section className="card cp-card" aria-label="Badges and awards">
          <div className="cp-card-head"><h3>Badges and awards</h3><span>{s.awards.length}</span></div>
          <div className="cp-awards">{s.awards.map((a, i) => <span key={i}><Award size={15}/> {a.name}<small>{label(a.platform)}</small></span>)}</div>
        </section>}
      </div>
      <div className="cp-right">
        {s && <Distribution summary={s} label={label}/>}
        {s && s.contests.length > 0 && <ContestRatings data={data} label={label}/>}
        <AccountDetails accounts={data.accounts} label={label}/>
      </div>
    </div>}
    <p className="profile-footnote">Numbers come from each site's public profile and are refreshed about twice a day. Codeforces and GitHub have official APIs; LeetCode,
      CodeChef, AtCoder, GeeksforGeeks, Code360 and HackerRank are read the way their own websites load them, so a site may stop updating if it changes. Link-only sites have no public
      stats. Only your usernames are sent to these sites.</p>
    {managing && <ManageDialog data={data} onChange={setData} onClose={() => setManaging(false)}/>}
  </div>;
}

function Figure({ label, value, note }: { label: string; value: string; note: string }) {
  return <div className="card cp-figure"><span>{label}</span><b>{value}</b><small>{note}</small></div>;
}

function StatusIcon({ account, siteLabel }: { account: ProfileAccount; siteLabel: string }) {
  const [Icon, tone, text] = account.status === 'ok' ? [CircleCheck, 'ok', 'Up to date']
    : account.status === 'linked' ? [Link2, 'linked', `Link only: ${siteLabel} has no public stats`]
    : account.status === 'not_found' ? [CircleAlert, 'bad', `${siteLabel} has no account with this name`]
    : account.status === 'unavailable' ? [CircleAlert, 'warn', `${siteLabel} did not answer; showing the last numbers`]
    : [LoaderCircle, 'pending', 'Reading…'];
  return <span className={`cp-status ${tone}`} role="img" aria-label={text} title={text}><Icon size={16}/></span>;
}

function AccountsPanel({ data, label, onManage }: { data: CodingProfiles; label: (p: ProfilePlatform) => string; onManage: () => void }) {
  const latest = data.accounts.map(a => a.fetchedAt).filter((x): x is string => !!x).sort().at(-1);
  return <section className="card cp-accounts" aria-label="Your accounts">
    {GROUPS.map(g => {
      const accounts = data.accounts.filter(a => data.sites.find(s => s.id === a.platform)?.group === g.id);
      if (!accounts.length) return null;
      return <div key={g.id} className="cp-accounts-group"><h3>{g.label}</h3>
        <ul>{accounts.map(a => <li key={a.id}>
          <SiteMark platform={a.platform}/>
          <div><b>{label(a.platform)}</b><span>{a.handle}</span></div>
          <StatusIcon account={a} siteLabel={label(a.platform)}/>
          <a href={a.url} target="_blank" rel="noreferrer noopener" className="icon-button" aria-label={`Open ${label(a.platform)} profile ${a.handle}`}><ExternalLink size={15}/></a>
        </li>)}</ul>
      </div>;
    })}
    <button type="button" className="button secondary full" onClick={onManage}><Plus size={15}/> Add platform</button>
    {latest && <p className="cp-updated">Updated {ago(latest)}</p>}
    {data.accounts.some(a => a.status === 'not_found') && <p className="cp-problem"><CircleAlert size={14}/> A username was not found. Check it under Manage platforms.</p>}
  </section>;
}

// A year of activity per day, one block per month (a column per week, Sunday at the top), for every site or one.
// Months are as wide as their weeks, so the squares grow or shrink to show all twelve at once.
const level = (n: number) => (n === 0 ? 0 : n <= 2 ? 1 : n <= 5 ? 2 : n <= 9 ? 3 : 4);
function months(today: string) {
  const [y, m] = today.split('-').map(Number);
  return Array.from({ length: 12 }, (_, i) => {
    const first = new Date(Date.UTC(y, m - 12 + i, 1));
    const lead = first.getUTCDay();
    const days: string[] = [];
    for (const d = new Date(first); d.getUTCMonth() === first.getUTCMonth() && d.toISOString().slice(0, 10) <= today; d.setUTCDate(d.getUTCDate() + 1)) days.push(d.toISOString().slice(0, 10));
    return { key: first.toISOString().slice(0, 7), label: first.toLocaleString('en', { month: 'short', timeZone: 'UTC' }), year: first.getUTCFullYear(), lead, days };
  });
}
function Heatmap({ summary, label }: { summary: NonNullable<CodingProfiles['summary']>; label: (p: ProfilePlatform) => string }) {
  const [site, setSite] = useState<'all' | ProfilePlatform>('all');
  const scroller = useRef<HTMLDivElement>(null);
  const one = site === 'all' ? null : summary.activity.find(a => a.platform === site) ?? null;
  const github = summary.calendarSites.includes('github');
  // GitHub counts contributions, so they colour the squares but stay out of the number of submissions.
  const contributionsOnly = site === 'github' || (site === 'all' && github && summary.calendarSites.length === 1);
  const chosen = one ?? { calendar: summary.calendar, total: contributionsOnly ? summary.contributions : summary.submissions, streak: summary.streak, activeDays: summary.activeDays };
  const blocks = useMemo(() => months(new Date().toISOString().slice(0, 10)), []);
  useEffect(() => { const el = scroller.current; if (el) el.scrollLeft = el.scrollWidth; }, [blocks]);
  const what = contributionsOnly ? 'contributions' : site === 'all' && github ? 'submissions and contributions' : 'submissions';
  return <section className="card heatmap-card" aria-label="Activity in the last year">
    <div className="heatmap-head">
      <div className="heatmap-facts">
        <span>{contributionsOnly ? 'Contributions' : 'Submissions'} in the last year <b>{number(chosen.total)}</b></span>
        <span>Active days <b>{number(chosen.activeDays)}</b></span>
        <span>Max streak <b>{chosen.streak.longest}</b></span>
        <span>Current streak <b>{chosen.streak.current}</b></span>
      </div>
      {summary.activity.length > 1 && <select className="cp-select" aria-label="Show activity from" value={site} onChange={e => setSite(e.target.value as 'all' | ProfilePlatform)}>
        <option value="all">All platforms</option>
        {summary.activity.map(a => <option key={a.platform} value={a.platform}>{label(a.platform)}</option>)}
      </select>}
    </div>
    <div className="heatmap-scroll" ref={scroller}>
      <div className="hm-months" aria-hidden="true">{blocks.map(b => <div className="hm-month" key={b.key} style={{ flex: `${Math.ceil((b.lead + b.days.length) / 7)} 1 0` }}>
        <div className="hm-days">{Array.from({ length: b.lead }, (_, i) => <span key={`x${i}`} className="hm blank"/>)}
          {b.days.map(d => { const n = chosen.calendar[d] ?? 0; return <span key={d} className={`hm l${level(n)}`} title={`${n} ${n === 1 ? what.replace(/s\b/g, '') : what} on ${day(d)}`}/>; })}</div>
        <span className="hm-label">{b.label}{b.key.endsWith('-01') ? ` ${String(b.year).slice(2)}` : ''}</span>
      </div>)}</div>
    </div>
    <div className="heatmap-foot"><span>From {site === 'all' ? summary.calendarSites.map(p => (p === 'github' && !contributionsOnly ? `${label(p)} (${number(summary.contributions)} contributions, not submissions)` : label(p))).join(', ') : label(site)}</span>
      <span className="heatmap-legend" aria-hidden="true">Less {[0, 1, 2, 3, 4].map(l => <span key={l} className={`hm l${l}`}/>)} More</span></div>
  </section>;
}

const historyOf = (a: ProfileAccount): RatingPoint[] => ((a.stats as { history?: RatingPoint[] } | null)?.history ?? []);
function RatingChart({ accounts, label }: { accounts: ProfileAccount[]; label: (p: ProfilePlatform) => string }) {
  const rated = accounts.filter(a => historyOf(a).length > 0);
  const [selected, setSelected] = useState<string | null>(null);
  const [hover, setHover] = useState<number | null>(null);
  const account = rated.find(a => a.id === selected) ?? rated[0];
  if (!account) return null;
  const history = historyOf(account);
  const point = history[hover ?? history.length - 1];
  const max = Math.max(...history.map(h => h.rating));
  const W = 640, H = 230, L = 46, R = 14, T = 14, B = 28;
  const times = history.map(h => Date.parse(h.date));
  const t0 = Math.min(...times), t1 = Math.max(...times);
  const lo = Math.floor((Math.min(...history.map(h => h.rating)) - 25) / 50) * 50;
  const hi = Math.max(lo + 100, Math.ceil((max + 25) / 50) * 50);
  const x = (t: number) => (t1 === t0 ? L + (W - L - R) / 2 : L + ((t - t0) / (t1 - t0)) * (W - L - R));
  const y = (r: number) => T + ((hi - r) / (hi - lo)) * (H - T - B);
  const pts = history.map((h, i) => [x(times[i]), y(h.rating)] as const);
  const line = pts.map(([px, py], i) => `${i ? 'L' : 'M'}${px.toFixed(1)} ${py.toFixed(1)}`).join(' ');
  const area = `${line} L${pts[pts.length - 1][0].toFixed(1)} ${H - B} L${pts[0][0].toFixed(1)} ${H - B} Z`;
  const ticks = [0, 1, 2, 3].map(i => lo + ((hi - lo) * i) / 3);
  const many = rated.filter(a => a.platform === account.platform).length > 1;
  return <section className="card cp-card cp-rating" aria-label="Contest rating">
    <div className="cp-card-head"><h3>Contest rating</h3>
      {rated.length > 1 && <div className="cp-chips" role="group" aria-label="Choose an account">{rated.map(a => <button key={a.id} type="button" aria-pressed={a.id === account.id}
        className={a.id === account.id ? 'active' : ''} onClick={() => { setSelected(a.id); setHover(null); }}>{label(a.platform)}{rated.filter(b => b.platform === a.platform).length > 1 ? ` · ${a.handle}` : ''}</button>)}</div>}
    </div>
    <div className="cp-rating-facts">
      <div><b>{number(point.rating)}</b><span>{hover === null ? 'Current rating' : 'Rating after this contest'}{many ? ` · ${account.handle}` : ''}</span><small>Highest {number(max)}</small></div>
      <div><b className="cp-contest-name">{point.contest || 'Contest'}</b><span>{day(point.date)}{point.rank ? ` · rank ${number(point.rank)}` : ''}</span></div>
    </div>
    <svg className="cp-chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${label(account.platform)} rating over ${history.length} contests, now ${history[history.length - 1].rating}, highest ${max}`} onMouseLeave={() => setHover(null)}>
      <defs><linearGradient id="cp-area" x1="0" y1="0" x2="0" y2="1"><stop offset="0" className="cp-area-top"/><stop offset="1" className="cp-area-bottom"/></linearGradient></defs>
      {ticks.map(t => <g key={t}><line className="cp-grid" x1={L} x2={W - R} y1={y(t)} y2={y(t)}/><text className="cp-axis" x={L - 8} y={y(t) + 4} textAnchor="end">{Math.round(t)}</text></g>)}
      <path d={area} fill="url(#cp-area)"/>
      <path d={line} className="cp-line"/>
      {pts.map(([px, py], i) => <circle key={i} cx={px} cy={py} r={hover === i ? 5 : history.length > 60 ? 0 : 3} className="cp-dot"/>)}
      {pts.map(([px], i) => <rect key={`h${i}`} x={px - (W - L - R) / Math.max(2, history.length) / 2} y={T} width={(W - L - R) / Math.max(2, history.length)} height={H - T - B} className="cp-hit" onMouseEnter={() => setHover(i)}/>)}
      <text className="cp-axis" x={L} y={H - 8}>{day(history[0].date)}</text>
      {history.length > 1 && <text className="cp-axis" x={W - R} y={H - 8} textAnchor="end">{day(history[history.length - 1].date)}</text>}
    </svg>
  </section>;
}

function Topics({ topics }: { topics: { tag: string; count: number }[] }) {
  const top = topics[0]?.count || 1;
  return <section className="card cp-card" aria-label="Topic analysis">
    <div className="cp-card-head"><h3>Topic analysis</h3><span>Problems solved by topic</span></div>
    <ul className="cp-topics">{topics.map(t => <li key={t.tag}><span>{t.tag}</span><div className="cp-bar"><i style={{ width: `${Math.max(4, (t.count / top) * 100)}%` }}/></div><b>{number(t.count)}</b></li>)}</ul>
    <p className="cp-source">From LeetCode topic counts and Codeforces problem tags.</p>
  </section>;
}

type Part = { key: string; label: string; value: number; tone: string };
function Donut({ title, note, parts }: { title: string; note: string; parts: Part[] }) {
  const total = parts.reduce((a, p) => a + p.value, 0);
  const R = 40, C = 2 * Math.PI * R;
  let offset = 0;
  return <div className="cp-donut">
    <h4>{title}</h4><span className="cp-donut-note">{note}</span>
    <div className="cp-donut-body">
      <svg viewBox="0 0 100 100" role="img" aria-label={`${title}: ${parts.map(p => `${p.label} ${p.value}`).join(', ')}`}>
        <circle className="donut-track" cx="50" cy="50" r={R}/>
        {parts.map(p => {
          const len = total ? (p.value / total) * C : 0;
          const seg = <circle key={p.key} className={`donut-seg ${p.tone}`} cx="50" cy="50" r={R} strokeDasharray={`${Math.max(0, len - (parts.length > 1 ? 1.5 : 0))} ${C}`} strokeDashoffset={-offset} transform="rotate(-90 50 50)"/>;
          offset += len;
          return seg;
        })}
        <text x="50" y="56" textAnchor="middle" className="donut-total">{number(total)}</text>
      </svg>
      <ul>{parts.map(p => <li key={p.key}><i className={p.tone}/>{p.label}<b>{number(p.value)}</b></li>)}</ul>
    </div>
  </div>;
}
function Distribution({ summary, label }: { summary: NonNullable<CodingProfiles['summary']>; label: (p: ProfilePlatform) => string }) {
  const { difficulty, difficultyFrom, competitive, practice } = summary.distribution;
  if (!difficulty && !competitive.length && !practice.length) return null;
  const sites = (rows: { platform: ProfilePlatform; solved: number }[]) => rows.map(r => ({ key: r.platform, label: label(r.platform), value: r.solved, tone: `p-${r.platform}` }));
  return <section className="card cp-card" aria-label="Question distribution">
    <div className="cp-card-head"><h3>Question distribution</h3></div>
    {difficulty && <Donut title="DSA by difficulty" note={(difficultyFrom ?? ['leetcode']).map(label).join(' + ') + ((difficultyFrom ?? []).includes('code360') ? ' (Code360 MCQs as Basic, Moderate as Medium)' : '')}
      parts={[...(difficulty.basic ? [{ key: 'basic', label: 'Basic', value: difficulty.basic, tone: 'basic' }] : []), { key: 'easy', label: 'Easy', value: difficulty.easy, tone: 'easy' }, { key: 'medium', label: 'Medium', value: difficulty.medium, tone: 'medium' }, { key: 'hard', label: 'Hard', value: difficulty.hard, tone: 'hard' }]}/>}
    {competitive.length > 0 && <Donut title="Competitive programming" note="Problems solved by site" parts={sites(competitive)}/>}
    {practice.length > 0 && <Donut title="Practice sites" note="Problems and challenges solved" parts={sites(practice)}/>}
  </section>;
}

function rankText(platform: ProfilePlatform, account?: ProfileAccount) {
  const s = account?.stats;
  if (!s) return '';
  if (platform === 'codeforces') return (s as CodeforcesStats).rank ? capitalise((s as CodeforcesStats).rank!) : '';
  if (platform === 'codechef') return (s as CodeChefStats).stars ? `${(s as CodeChefStats).stars}★` : '';
  if (platform === 'atcoder') return (s as AtCoderStats).colour ? `${capitalise((s as AtCoderStats).colour!)}` : '';
  if (platform === 'leetcode') { const c = (s as LeetCodeStats).contest; return c?.topPercentage != null ? `Top ${c.topPercentage}%` : ''; }
  return '';
}
function ContestRatings({ data, label }: { data: CodingProfiles; label: (p: ProfilePlatform) => string }) {
  return <section className="card cp-card" aria-label="Contest ratings">
    <div className="cp-card-head"><h3>Contest ratings</h3></div>
    <ul className="cp-ratings">{data.summary!.contests.map(c => {
      const account = data.accounts.find(a => a.id === c.accountId);
      const tone = c.platform === 'codeforces' ? `cf-${((account?.stats as CodeforcesStats | null)?.rank ?? '').replace(/ /g, '-')}` : c.platform === 'atcoder' ? `ac-${(account?.stats as AtCoderStats | null)?.colour ?? ''}` : '';
      return <li key={c.accountId}><SiteMark platform={c.platform}/><div><b>{label(c.platform)}</b><span>{c.handle} · {c.contests} {c.contests === 1 ? 'contest' : 'contests'}</span></div>
        <div className="cp-rating-value"><b className={tone}>{c.rating === null ? '—' : number(c.rating)}</b><span>{[rankText(c.platform, account), c.maxRating !== null ? `max ${number(c.maxRating)}` : ''].filter(Boolean).join(' · ')}</span></div></li>;
    })}</ul>
  </section>;
}

// Figures that only one site has: GitHub repositories, GeeksforGeeks score, LeetCode site ranking.
const made = (a: ProfileAccount) => (a.submissions === null ? [] : [`${number(a.submissions)} ${a.submissions === 1 ? 'submission' : 'submissions'}`]);
function AccountDetails({ accounts, label }: { accounts: ProfileAccount[]; label: (p: ProfilePlatform) => string }) {
  const rows = accounts.flatMap(a => {
    if (!a.stats) return [];
    if (a.platform === 'github') { const s = a.stats as GitHubStats; return [{ a, facts: [`${number(s.publicRepos)} public repositories`, `${number(s.stars)} stars`, `${number(s.followers)} followers`], chips: s.topLanguages.map(l => l.language) }]; }
    if (a.platform === 'gfg') { const s = a.stats as GfgStats; return [{ a, facts: [`${number(s.solved)} solved`, ...made(a), `Score ${number(s.score)}`, `Problem of the day streak ${s.longestStreak} (longest)`], chips: [] }]; }
    if (a.platform === 'code360') { const s = a.stats as Code360Stats; return [{ a, facts: [`${number(s.coding ?? s.solved)} coding`, ...(s.mcq ? [`${number(s.mcq)} MCQ`] : []), ...made(a), ...(s.level ? [`Level ${s.level}`] : []), `Longest streak ${s.longestStreak}`], chips: [] }]; }
    if (a.platform === 'leetcode') { const s = a.stats as LeetCodeStats; return [{ a, facts: [`${number(s.solved.all)} solved`, ...made(a), ...(s.ranking ? [`Site ranking #${number(s.ranking)}`] : [])], chips: [] }]; }
    if (a.platform === 'codeforces') { const s = a.stats as CodeforcesStats; return [{ a, facts: [`${number(s.solved)} solved`, ...(s.capped ? [`from the latest ${number(s.submissionsRead)} submissions`] : made(a))], chips: [] }]; }
    return [];
  });
  if (!rows.length) return null;
  return <section className="card cp-card" aria-label="Account details">
    <div className="cp-card-head"><h3>Account details</h3></div>
    <ul className="cp-details">{rows.map(({ a, facts, chips }) => <li key={a.id}><div className="cp-details-head"><SiteMark platform={a.platform}/><b>{label(a.platform)}</b><span>{a.handle}</span></div>
      <p>{facts.join(' · ')}</p>{chips.length > 0 && <div className="profile-chips">{chips.map(c => <em key={c}>{c}</em>)}</div>}</li>)}</ul>
  </section>;
}

function ManageDialog({ data, onChange, onClose }: { data: CodingProfiles; onChange: (d: CodingProfiles) => void; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const closed = useRef(onClose);
  useEffect(() => { closed.current = onClose; });
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (!dialog.open) dialog.showModal();
    const handler = () => closed.current();
    dialog.addEventListener('close', handler);
    return () => dialog.removeEventListener('close', handler);
  }, []);
  return <dialog ref={ref} className="cp-dialog" aria-labelledby="cp-manage-title">
    <div className="cp-dialog-head"><h2 id="cp-manage-title">Manage platforms</h2><button type="button" className="icon-button" onClick={() => ref.current?.close()} aria-label="Close"><X size={18}/></button></div>
    <PlatformManager data={data} onChange={onChange}/>
  </dialog>;
}

function PlatformManager({ data, onChange }: { data: CodingProfiles; onChange: (d: CodingProfiles) => void }) {
  return <div className="cp-manager">
    <p className="cp-manager-note">Type a username or paste your profile link. Link-only sites have no public stats, so only the link is kept. Up to {data.limits.perSite} accounts per site, {data.limits.total} in all.</p>
    {GROUPS.map(g => <section key={g.id} className="cp-group" aria-label={g.label}><h3>{g.label}</h3>
      {data.sites.filter(s => s.group === g.id).map(site => <SiteRow key={site.id} site={site} accounts={data.accounts.filter(a => a.platform === site.id)} perSite={data.limits.perSite} onChange={onChange}/>)}
    </section>)}
  </div>;
}

function SiteRow({ site, accounts, perSite, onChange }: { site: ProfileSite; accounts: ProfileAccount[]; perSite: number; onChange: (d: CodingProfiles) => void }) {
  const [value, setValue] = useState('');
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function add(e: FormEvent) {
    e.preventDefault();
    if (!value.trim()) return;
    setBusy(true); setError('');
    try { onChange(await api<CodingProfiles>('/coding-profiles/accounts', { method: 'POST', body: JSON.stringify({ platform: site.id, handle: value }), timeoutMs: 60_000 })); setValue(''); setAdding(false); }
    catch (err) { setError(err instanceof Error ? err.message : 'Adding failed.'); }
    finally { setBusy(false); }
  }
  async function remove(account: ProfileAccount) {
    setBusy(true); setError('');
    try { onChange(await api<CodingProfiles>(`/coding-profiles/accounts/${account.id}`, { method: 'DELETE' })); }
    catch (err) { setError(err instanceof Error ? err.message : 'Removing failed.'); }
    finally { setBusy(false); }
  }
  const showInput = accounts.length === 0 || adding;
  return <div className="cp-site-row" role="group" aria-label={site.label}>
    <div className="cp-site-name"><SiteMark platform={site.id}/><b>{site.label}</b>{!site.stats && <span className="cp-tag">Link only</span>}</div>
    <div className="cp-site-accounts">
      {accounts.map(a => <div className="cp-account-line" key={a.id}>
        <span className="cp-prefixed"><span className="cp-prefix">{site.prefix}</span><b>{a.handle}</b></span>
        <StatusIcon account={a} siteLabel={site.label}/>
        <button type="button" className="icon-button cp-remove" aria-label={`Remove ${site.label} account ${a.handle}`} onClick={() => remove(a)} disabled={busy}><Trash2 size={16}/></button>
      </div>)}
      {showInput ? <form className="cp-account-line" onSubmit={add}>
        <label className="cp-prefixed cp-input"><span className="cp-prefix">{site.prefix}</span>
          <input aria-label={`${site.label} username`} value={value} onChange={e => setValue(e.target.value)} placeholder="username" maxLength={200} autoComplete="off" autoCapitalize="none" spellCheck={false}/></label>
        <button className="button secondary cp-add" disabled={busy || !value.trim()}>{busy ? 'Adding…' : 'Add'}</button>
        {adding && <button type="button" className="icon-button" aria-label="Cancel" onClick={() => { setAdding(false); setValue(''); setError(''); }}><X size={16}/></button>}
      </form> : accounts.length < perSite && <button type="button" className="cp-add-another" onClick={() => setAdding(true)}><Plus size={14}/> Add another {site.label} account</button>}
      {error && <p className="cp-row-error" role="alert">{error}</p>}
    </div>
  </div>;
}
