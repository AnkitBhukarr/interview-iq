import { useEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent, type ReactNode } from 'react';
import { Activity, CalendarDays, CircleAlert, Code2, ExternalLink, Flame, FolderGit2, Pencil, RefreshCw, Target, Trophy } from 'lucide-react';
import { api, ApiError, type CodeforcesStats, type CodingProfiles, type GitHubStats, type LeetCodeStats, type ProfileEntry, type ProfilePlatform } from '../lib/api';
import { LoadingScreen } from '../components/Layout';
import { LabTabs } from './Design';

// Coding profile tracker: public stats from LeetCode, Codeforces and GitHub next to InterviewIQ practice.
const PLATFORMS: ProfilePlatform[] = ['leetcode', 'codeforces', 'github'];
export const PLATFORM_LABEL: Record<ProfilePlatform, string> = { leetcode: 'LeetCode', codeforces: 'Codeforces', github: 'GitHub' };
const PLACEHOLDER: Record<ProfilePlatform, string> = { leetcode: 'Username or leetcode.com/u/… link', codeforces: 'Handle or codeforces.com/profile/… link', github: 'Username or github.com/… link' };
const ICON: Record<ProfilePlatform, ReactNode> = { leetcode: <Code2 size={18}/>, codeforces: <Trophy size={18}/>, github: <FolderGit2 size={18}/> };
const number = (n: number) => n.toLocaleString('en-IN');
const capitalise = (s: string) => s.replace(/\b\w/g, c => c.toUpperCase());
function ago(iso: string) {
  const minutes = Math.round((Date.now() - new Date(iso).getTime()) / 60_000);
  const rtf = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });
  if (minutes < 1) return 'just now';
  if (minutes < 60) return rtf.format(-minutes, 'minute');
  if (minutes < 48 * 60) return rtf.format(-Math.round(minutes / 60), 'hour');
  return rtf.format(-Math.round(minutes / 1440), 'day');
}
const refresh = () => api<CodingProfiles>('/coding-profiles/refresh', { method: 'POST', timeoutMs: 60_000 });

export function ProfilesPage() {
  const [data, setData] = useState<CodingProfiles | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [editing, setEditing] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  useEffect(() => {
    let live = true;
    api<CodingProfiles>('/coding-profiles').then(d => {
      if (!live) return;
      setData(d);
      // Stats older than about half a day are read again in the background.
      if (d.stale && !d.nextRefreshAt) {
        setRefreshing(true);
        refresh().then(r => { if (live) setData(r); }).catch(() => {}).finally(() => { if (live) setRefreshing(false); });
      }
    }).catch(e => { if (live) setError(e.message); });
    return () => { live = false; };
  }, []);
  async function onRefresh() {
    setRefreshing(true); setError(''); setNotice('');
    try { setData(await refresh()); }
    catch (e) {
      if (e instanceof ApiError && e.status === 429) setNotice('Your profiles were refreshed a few minutes ago. Try again in a little while.');
      else setError(e instanceof Error ? e.message : 'Refresh failed.');
    } finally { setRefreshing(false); }
  }
  if (!data) return error ? <div className="alert error" role="alert">{error}</div> : <LoadingScreen/>;
  const linked = PLATFORMS.filter(p => data.platforms[p]);
  const s = data.summary;
  return <div className="page-enter profiles-page">
    <LabTabs current="profiles"/>
    <div className="page-heading"><div><span className="eyebrow"><Activity size={14}/> CODING PROFILES</span><h1>Coding profiles</h1>
      <p>Your LeetCode, Codeforces and GitHub progress in one place, read from each site's public profile.</p></div>
      {linked.length > 0 && <div className="profile-actions">
        <button type="button" className="button secondary" onClick={() => setEditing(e => !e)} aria-expanded={editing}><Pencil size={15}/> Edit usernames</button>
        <button type="button" className="button primary" onClick={onRefresh} disabled={refreshing}><RefreshCw size={15} className={refreshing ? 'spin' : ''}/> {refreshing ? 'Refreshing…' : 'Refresh'}</button>
      </div>}
    </div>
    {error && <div className="alert error" role="alert">{error}</div>}
    {notice && <div className="alert warning" role="status">{notice}</div>}
    {(editing || !linked.length) && <UsernameForm data={data} onSaved={d => { setData(d); setEditing(false); setNotice(''); }} onCancel={linked.length ? () => setEditing(false) : undefined}/>}
    {s && <>
      <div className="metrics profile-metrics">
        <Metric icon={<Target size={20}/>} label="Problems solved" value={s.problemsSolved === null ? '—' : number(s.problemsSolved)}
          note={s.solvedOn.length ? s.solvedOn.map(p => PLATFORM_LABEL[p]).join(' + ') : 'Add LeetCode or Codeforces'}/>
        <Metric icon={<CalendarDays size={20}/>} label="Active days" value={number(s.activeDays)} note="Days with a submission, last year"/>
        <Metric icon={<Flame size={20}/>} label="Current streak" value={`${s.streak.current} ${s.streak.current === 1 ? 'day' : 'days'}`} note="Days in a row, counted in UTC"/>
        <Metric icon={<Trophy size={20}/>} label="Longest streak" value={`${s.streak.longest} ${s.streak.longest === 1 ? 'day' : 'days'}`} note="In the last year"/>
      </div>
      {s.solvedOn.length > 0 && <Heatmap calendar={s.calendar} start={s.calendarStart} sites={s.solvedOn}/>}
    </>}
    {linked.length > 0 && <div className="profile-grid">{linked.map(p => <PlatformCard key={p} platform={p} entry={data.platforms[p]!}/>)}</div>}
    <p className="profile-footnote">Numbers come from each site's public profile and are refreshed about twice a day. Codeforces and GitHub have official APIs.
      LeetCode does not, so its numbers may stop updating if LeetCode changes its website. Only your usernames are sent to these sites.</p>
  </div>;
}

function UsernameForm({ data, onSaved, onCancel }: { data: CodingProfiles; onSaved: (d: CodingProfiles) => void; onCancel?: () => void }) {
  const [values, setValues] = useState<Record<ProfilePlatform, string>>(() => ({ leetcode: data.platforms.leetcode?.handle ?? '', codeforces: data.platforms.codeforces?.handle ?? '', github: data.platforms.github?.handle ?? '' }));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  async function submit(e: FormEvent) {
    e.preventDefault(); setSaving(true); setError('');
    try { onSaved(await api<CodingProfiles>('/coding-profiles', { method: 'PUT', body: JSON.stringify(values), timeoutMs: 60_000 })); }
    catch (err) { setError(err instanceof Error ? err.message : 'Saving failed.'); }
    finally { setSaving(false); }
  }
  return <form className="card profile-form" onSubmit={submit}>
    <h3>Your usernames</h3>
    <p>Type a username or paste your profile link. Leave a box empty to remove that site.</p>
    <div className="profile-fields">{PLATFORMS.map(p => <label className="field" key={p}>
      <span className="profile-field-label">{ICON[p]} {PLATFORM_LABEL[p]}</span>
      <input value={values[p]} onChange={e => setValues(v => ({ ...v, [p]: e.target.value }))} placeholder={PLACEHOLDER[p]} maxLength={200} autoComplete="off" autoCapitalize="none" spellCheck={false}/>
    </label>)}</div>
    {error && <div className="alert error" role="alert">{error}</div>}
    <div className="profile-form-actions">
      <button className="button primary" disabled={saving}>{saving ? 'Saving and reading profiles…' : 'Save'}</button>
      {onCancel && <button type="button" className="button secondary" onClick={onCancel} disabled={saving}>Cancel</button>}
    </div>
  </form>;
}

function Metric({ icon, label, value, note }: { icon: ReactNode; label: string; value: string; note: string }) {
  return <div className="metric card"><div className="metric-icon">{icon}</div><span className="metric-label">{label}</span><div className="metric-value">{value}</div><span className="metric-note">{note}</span></div>;
}

// A year of submissions per day, one column per week (Sunday first), newest on the right.
const level = (n: number) => (n === 0 ? 0 : n <= 2 ? 1 : n <= 5 ? 2 : n <= 9 ? 3 : 4);
function Heatmap({ calendar, start, sites }: { calendar: Record<string, number>; start: string; sites: ProfilePlatform[] }) {
  const scroller = useRef<HTMLDivElement>(null);
  const { weeks, months, total } = useMemo(() => {
    const day = new Date(`${start}T00:00:00Z`);
    day.setUTCDate(day.getUTCDate() - day.getUTCDay());
    const today = new Date().toISOString().slice(0, 10);
    const weeks: { key: string; n: number; inRange: boolean }[][] = [];
    const months: { column: number; label: string }[] = [];
    while (day.toISOString().slice(0, 10) <= today) {
      const week = [];
      for (let i = 0; i < 7; i++) {
        const key = day.toISOString().slice(0, 10);
        if (day.getUTCDate() === 1 && key <= today) months.push({ column: weeks.length, label: day.toLocaleString('en', { month: 'short', timeZone: 'UTC' }) });
        week.push({ key, n: calendar[key] ?? 0, inRange: key >= start && key <= today });
        day.setUTCDate(day.getUTCDate() + 1);
      }
      weeks.push(week);
    }
    return { weeks, months, total: Object.values(calendar).reduce((a, b) => a + b, 0) };
  }, [calendar, start]);
  useEffect(() => { const el = scroller.current; if (el) el.scrollLeft = el.scrollWidth; }, [weeks]);
  // Squares stretch to fill the card; narrow screens scroll sideways instead of shrinking them below about 10px.
  const columns = { gridTemplateColumns: `repeat(${weeks.length}, minmax(0, 1fr))` };
  return <section className="card heatmap-card" aria-label="Submissions in the last year">
    <div className="heatmap-head"><h3>Submissions in the last year</h3><span>{number(total)} on {sites.map(p => PLATFORM_LABEL[p]).join(' and ')}</span></div>
    <div className="heatmap-scroll" ref={scroller}>
      <div className="heatmap" aria-hidden="true" style={{ '--weeks': weeks.length } as CSSProperties}>
        <div className="heatmap-months" style={columns}>{months.map(m => <span key={`${m.column}-${m.label}`} style={{ gridColumn: m.column + 1 }}>{m.label}</span>)}</div>
        <div className="heatmap-grid" style={columns}>{weeks.flat().map(c => <span key={c.key} className={c.inRange ? `hm l${level(c.n)}` : 'hm out'} title={c.inRange ? `${c.n} ${c.n === 1 ? 'submission' : 'submissions'} on ${c.key}` : undefined}/>)}</div>
      </div>
    </div>
    <div className="heatmap-legend" aria-hidden="true">Less {[0, 1, 2, 3, 4].map(l => <span key={l} className={`hm l${l}`}/>)} More</div>
  </section>;
}

function PlatformCard({ platform, entry }: { platform: ProfilePlatform; entry: ProfileEntry<unknown> }) {
  const label = PLATFORM_LABEL[platform];
  return <section className="card profile-card" aria-label={label}>
    <header className="profile-card-head">
      <span className={`profile-icon ${platform}`}>{ICON[platform]}</span>
      <div><h3>{label}</h3><a href={entry.url} target="_blank" rel="noreferrer noopener">{entry.handle} <ExternalLink size={12}/></a></div>
      {entry.status === 'not_found' ? <span className="status-chip warn">Not found</span> : entry.status === 'unavailable' ? <span className="status-chip">Not updated</span>
        : entry.status === 'pending' ? <span className="status-chip">Reading…</span> : null}
    </header>
    {entry.status === 'not_found' && <p className="profile-problem"><CircleAlert size={15}/> {label} has no account named “{entry.handle}”. Check the spelling under Edit usernames.</p>}
    {entry.status === 'unavailable' && <p className="profile-problem"><CircleAlert size={15}/> {label} did not answer{entry.stats && entry.fetchedAt ? `, so these numbers are from ${ago(entry.fetchedAt)}` : '. Try Refresh later'}.</p>}
    {entry.status === 'pending' && <p className="profile-muted">Reading this profile…</p>}
    {entry.stats ? platform === 'leetcode' ? <LeetCodeView s={entry.stats as LeetCodeStats}/> : platform === 'codeforces' ? <CodeforcesView s={entry.stats as CodeforcesStats}/> : <GitHubView s={entry.stats as GitHubStats}/> : null}
    {entry.fetchedAt && entry.status === 'ok' && <p className="profile-updated">Updated {ago(entry.fetchedAt)}</p>}
  </section>;
}

function Stat({ label, value }: { label: string; value: ReactNode }) { return <div className="profile-stat"><span>{label}</span><b>{value}</b></div>; }

function LeetCodeView({ s }: { s: LeetCodeStats }) {
  const rows = [['Easy', s.solved.easy, s.totals?.easy, 'easy'], ['Medium', s.solved.medium, s.totals?.medium, 'medium'], ['Hard', s.solved.hard, s.totals?.hard, 'hard']] as const;
  return <>
    <div className="profile-big"><b>{number(s.solved.all)}</b><span>problems solved</span></div>
    <div className="difficulty-bars">{rows.map(([name, solved, total, tone]) => <div key={name} className="difficulty-row">
      <span>{name}</span>
      <div className="bar" role="img" aria-label={`${name}: ${solved}${total ? ` of ${total}` : ''}`}><i className={tone} style={{ width: `${total ? Math.min(100, (solved / total) * 100) : 0}%` }}/></div>
      <b>{number(solved)}{total ? <small> / {number(total)}</small> : null}</b>
    </div>)}</div>
    <div className="profile-stats">
      {s.contest ? <><Stat label="Contest rating" value={number(s.contest.rating)}/><Stat label="Contests" value={s.contest.attended}/>
        {s.contest.topPercentage !== null && <Stat label="Contest standing" value={`Top ${s.contest.topPercentage}%`}/>}</> : <Stat label="Contest rating" value="No contests yet"/>}
      {s.ranking !== null && <Stat label="Site ranking" value={`#${number(s.ranking)}`}/>}
    </div>
  </>;
}

const rankTone = (rank: string | null) => !rank ? '' : rank.replace(/ /g, '-');
function CodeforcesView({ s }: { s: CodeforcesStats }) {
  return <>
    <div className="profile-big"><b className={`cf-${rankTone(s.rank)}`}>{s.rating === null ? 'Unrated' : number(s.rating)}</b><span>{s.rank ? capitalise(s.rank) : 'No rated contests yet'}</span></div>
    <div className="profile-stats">
      {s.maxRating !== null && <Stat label="Highest rating" value={<span className={`cf-${rankTone(s.maxRank)}`}>{number(s.maxRating)} ({capitalise(s.maxRank ?? '')})</span>}/>}
      <Stat label="Rated contests" value={s.contests}/>
      <Stat label="Problems solved" value={number(s.solved)}/>
    </div>
    {s.capped && <p className="profile-muted">Counted from your latest {number(s.submissionsRead)} submissions.</p>}
    {s.topTags.length > 0 && <div className="profile-chips"><span>Most solved topics</span>{s.topTags.map(t => <em key={t.tag}>{t.tag} · {t.count}</em>)}</div>}
  </>;
}

function GitHubView({ s }: { s: GitHubStats }) {
  return <>
    <div className="profile-big"><b>{number(s.publicRepos)}</b><span>public repositories</span></div>
    <div className="profile-stats">
      <Stat label="Stars on own repositories" value={number(s.stars)}/>
      <Stat label="Followers" value={number(s.followers)}/>
      {s.joined && <Stat label="Joined" value={new Date(`${s.joined}T00:00:00Z`).toLocaleDateString('en', { month: 'short', year: 'numeric', timeZone: 'UTC' })}/>}
    </div>
    {s.topLanguages.length > 0 && <div className="profile-chips"><span>Main languages</span>{s.topLanguages.map(l => <em key={l.language}>{l.language} · {l.repos}</em>)}</div>}
  </>;
}
