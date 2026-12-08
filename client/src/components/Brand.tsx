// Shared brand pieces: the four-point sparkle mark and the blue light-streak artwork (drawn as SVG, no image files).

export function Sparkle({ className }: { className?: string }) {
  return <svg className={className} viewBox="0 0 40 40" aria-hidden="true" focusable="false"><path d="M20 0 C21.6 13.5 26.5 18.4 40 20 C26.5 21.6 21.6 26.5 20 40 C18.4 26.5 13.5 21.6 0 20 C13.5 18.4 18.4 13.5 20 0 Z" fill="currentColor"/></svg>;
}

// Wordmark used in the landing page, sign-in page and app sidebar.
export function Wordmark({ tagline = false }: { tagline?: boolean }) {
  return <span className="wordmark"><Sparkle className="wordmark-mark"/><span className="wordmark-text">interview<b>IQ</b>{tagline && <small>AI INTERVIEW COACH</small>}</span></span>;
}

// A bundle of curves (viewBox 1440 x 900) that enters at the top, pinches, then fans out across the right edge.
// Widths and brightness vary per line; every fourth line carries a white highlight.
const STREAKS = Array.from({ length: 46 }, (_, i) => {
  const t = i / 45 - 0.5;
  const wave = Math.abs(Math.sin(i * 2.399));
  return {
    d: `M ${470 + t * 260} -60 C ${600 + t * 80} ${120 + t * 20}, ${700 + t * 40} ${210 + t * 30}, ${860 + t * 120} ${330 + t * 140} S ${1200 + t * 200} ${560 + t * 520}, 1520 ${600 + t * 760}`,
    width: 0.8 + wave * 3.2,
    opacity: 0.45 + (1 - Math.abs(t) * 1.4) * 0.5,
    highlight: i % 4 === 1,
  };
});

// `id` keeps gradient and filter ids unique when the artwork appears more than once on a page.
export function LightStreaks({ id = 'streak', className = 'light-streaks' }: { id?: string; className?: string }) {
  const ref = (name: string) => `url(#${id}-${name})`;
  return <svg className={className} viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">
    <defs>
      <linearGradient id={`${id}-blue`} gradientUnits="userSpaceOnUse" x1="400" y1="-60" x2="1500" y2="900">
        <stop offset="0" stopColor="#0b2bd6" stopOpacity="0"/>
        <stop offset=".14" stopColor="#1638ff" stopOpacity=".9"/>
        <stop offset=".34" stopColor="#3f74ff"/>
        <stop offset=".5" stopColor="#8fb6ff"/>
        <stop offset=".64" stopColor="#2f5cff"/>
        <stop offset=".82" stopColor="#1531d8"/>
        <stop offset="1" stopColor="#0a1a8a" stopOpacity=".5"/>
      </linearGradient>
      <linearGradient id={`${id}-white`} gradientUnits="userSpaceOnUse" x1="400" y1="-60" x2="1500" y2="900">
        <stop offset="0" stopColor="#ffffff" stopOpacity="0"/>
        <stop offset=".3" stopColor="#bcd3ff"/>
        <stop offset=".46" stopColor="#ffffff"/>
        <stop offset=".58" stopColor="#dce8ff"/>
        <stop offset=".78" stopColor="#6f9bff"/>
        <stop offset="1" stopColor="#2045ff" stopOpacity=".4"/>
      </linearGradient>
      <radialGradient id={`${id}-halo`}><stop offset="0" stopColor="#3a6bff" stopOpacity=".45"/><stop offset="1" stopColor="#3a6bff" stopOpacity="0"/></radialGradient>
      <filter id={`${id}-glow`} x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="14"/></filter>
    </defs>
    <ellipse cx="760" cy="260" rx="260" ry="170" fill={ref('halo')}/>
    <g className="light-streaks-glow" filter={ref('glow')} stroke={ref('blue')} fill="none">
      {STREAKS.filter((_, i) => i % 3 === 0).map((s, i) => <path key={i} d={s.d} strokeWidth={s.width * 6} opacity={s.opacity * 0.4}/>)}
    </g>
    <g className="light-streaks-lines" fill="none" strokeLinecap="round">
      {STREAKS.map((s, i) => <path key={i} d={s.d} stroke={s.highlight ? ref('white') : ref('blue')} strokeWidth={s.highlight ? Math.max(0.8, s.width * 0.6) : s.width} opacity={s.opacity}/>)}
    </g>
  </svg>;
}
