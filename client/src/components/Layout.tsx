import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { Activity, ArrowRight, Building2, Code2, FileText, GraduationCap, History, LogOut, PlusCircle, Sparkles, UserRound } from 'lucide-react';
import { useAuth } from './AuthProvider';
import { Wordmark } from './Brand';
import { ThemeToggle } from './ThemeToggle';
import { api, type OrgOverview } from '../lib/api';
// The overview has no menu entry: the InterviewIQ logo opens it.
// `also` lists pages that belong to an entry but live at another address.
const nav: { to: string; label: string; short?: string; also?: string[]; Icon: typeof Activity }[] = [
  { to: '/learn', label: 'Learn', Icon: GraduationCap },
  { to: '/coding', label: 'Labs', also: ['/design'], Icon: Code2 },
  { to: '/profiles', label: 'Coding profiles', short: 'Profiles', Icon: Activity },
  { to: '/interview/new', label: 'New interview', short: 'New', Icon: PlusCircle },
  { to: '/documents', label: 'Resume & code', short: 'Resume', also: ['/projects'], Icon: FileText },
  { to: '/campus', label: 'Campus', also: ['/org'], Icon: Building2 },
  { to: '/account', label: 'Account', also: ['/billing', '/passport'], Icon: UserRound },
  { to: '/history', label: 'My interviews', short: 'History', Icon: History },
];
export function Layout() {
  const { pathname } = useLocation();
  const current = (to: string, also: string[] = []) => [to, ...also].some(p => pathname === p || pathname.startsWith(`${p}/`)) ? 'page' as const : undefined;
  const { user, logout } = useAuth(); const navigate = useNavigate();
  // A long email address may wrap, before the @ first.
  const [local, domain] = (user?.email ?? '').split(/(?=@)/);
  const [logoutError, setLogoutError] = useState('');
  // The mobile bar has little room: Campus appears there only for members or people with an invitation.
  const [hasCampus, setHasCampus] = useState(false);
  useEffect(() => {
    const check = () => { api<OrgOverview>('/orgs').then(d => setHasCampus(d.memberships.length + d.invitations.length > 0)).catch(() => {}); };
    check(); window.addEventListener('orgs-changed', check);
    return () => window.removeEventListener('orgs-changed', check);
  }, []);
  async function onLogout() {
    setLogoutError('');
    try { await logout(); navigate('/login'); }
    catch { setLogoutError('Sign out failed. Please check your connection and try again.'); }
  }
  return <div className="app-shell">
    <aside className="sidebar">
      <NavLink className={({isActive})=>`brand ${isActive ? 'active':''}`} to="/dashboard" aria-label="InterviewIQ overview"><Wordmark tagline/></NavLink>
      <div className="sidebar-section">WORKSPACE</div>
      <nav className="navlist">{nav.map(({to,label,also,Icon})=><Link key={to} to={to} aria-current={current(to,also)} className={`navitem ${current(to,also) ? 'active':''}`}><Icon size={18}/><span>{label}</span></Link>)}</nav>
      <div className="sidebar-spacer"/>
      {logoutError && <div className="alert error" role="alert">{logoutError}</div>}
      <div className="tip-card"><span className="tip-icon"><Sparkles size={19}/></span><b>Practice with purpose</b><p>A little progress in every session adds up to real confidence.</p><Link to="/interview/new" className="button secondary full">Start a session <ArrowRight size={16}/></Link></div>
      <div className="side-user"><div className="avatar">{user?.name?.charAt(0)?.toUpperCase() || <UserRound size={18}/>}</div><div className="user-meta"><b>{user?.name}</b><span>{local}<wbr/>{domain}</span></div><button type="button" className="button quiet sign-out" onClick={onLogout}><LogOut size={15}/> Sign out</button></div>
    </aside>
    <main className="workspace"><header className="topbar"><NavLink className={({isActive})=>`mobile-brand ${isActive ? 'active':''}`} to="/dashboard" aria-label="InterviewIQ overview"><Wordmark/></NavLink><span className="topbar-message">Your preparation space <span className="dot"/></span><div className="topbar-right"><ThemeToggle/><Link className="avatar small avatar-link" to="/account" aria-label="Your account" title="Your account">{user?.name?.charAt(0)?.toUpperCase() || <UserRound size={16}/>}</Link></div></header><div className="content"><Outlet/></div></main>
    <nav className="mobile-nav">{nav.filter(n => n.to !== '/campus' || hasCampus).map(({to,label,short,also,Icon})=><Link key={to} to={to} aria-current={current(to,also)} className={`mobile-navitem ${current(to,also)?'active':''}`}><Icon size={19}/><span>{short ?? label}</span></Link>)}</nav>
  </div>;
}
export function LoadingScreen(){return <div className="screen-loading"><span className="loader"/> Loading InterviewIQ...</div>}
