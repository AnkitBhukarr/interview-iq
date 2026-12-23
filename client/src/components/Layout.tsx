import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { Activity, ArrowUpRight, Building2, Code2, FileText, GraduationCap, History, LogOut, PlusCircle, Sparkles, UserRound } from 'lucide-react';
import { useAuth } from './AuthProvider';
import { Wordmark } from './Brand';
import { ThemeToggle } from './ThemeToggle';
import { api, type OrgOverview } from '../lib/api';
// The overview has no menu entry: the InterviewIQ logo opens it.
const nav: { to: string; label: string; short?: string; Icon: typeof Activity }[] = [
  { to: '/learn', label: 'Learn', Icon: GraduationCap },
  { to: '/coding', label: 'Labs', Icon: Code2 },
  { to: '/profiles', label: 'Coding profiles', short: 'Profiles', Icon: Activity },
  { to: '/interview/new', label: 'New interview', short: 'New', Icon: PlusCircle },
  { to: '/documents', label: 'Resume & code', short: 'Resume', Icon: FileText },
  { to: '/campus', label: 'Campus', Icon: Building2 },
  { to: '/account', label: 'Account', Icon: UserRound },
  { to: '/history', label: 'My interviews', short: 'History', Icon: History },
];
export function Layout() {
  const { user, logout } = useAuth(); const navigate = useNavigate();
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
      <Link className="brand" to="/dashboard" aria-label="InterviewIQ overview"><Wordmark tagline/></Link>
      <div className="sidebar-section">WORKSPACE</div>
      <nav className="navlist">{nav.map(({to,label,Icon})=><NavLink key={to} to={to} className={({isActive})=>`navitem ${isActive ? 'active':''}`}><Icon size={18}/><span>{label}</span></NavLink>)}</nav>
      <div className="sidebar-spacer"/>
      {logoutError && <div className="alert error" role="alert">{logoutError}</div>}
      <div className="tip-card"><span className="tip-icon"><Sparkles size={19}/></span><b>Practice with purpose</b><p>A little progress in every session adds up to real confidence.</p><Link to="/interview/new">Start a session <ArrowUpRight size={15}/></Link></div>
      <div className="side-user"><div className="avatar">{user?.name?.charAt(0)?.toUpperCase() || <UserRound size={18}/>}</div><div className="user-meta"><b>{user?.name}</b><span>{user?.email}</span></div><button className="icon-button" onClick={onLogout} title="Sign out" aria-label="Sign out"><LogOut size={17}/></button></div>
    </aside>
    <main className="workspace"><header className="topbar"><Link className="mobile-brand" to="/dashboard" aria-label="InterviewIQ overview"><Wordmark/></Link><span className="topbar-message">Your preparation space <span className="dot"/></span><div className="topbar-right"><ThemeToggle/><Link className="avatar small avatar-link" to="/account" aria-label="Your account" title="Your account">{user?.name?.charAt(0)?.toUpperCase() || <UserRound size={16}/>}</Link></div></header><div className="content"><Outlet/></div></main>
    <nav className="mobile-nav">{nav.filter(n => n.to !== '/campus' || hasCampus).map(({to,label,short,Icon})=><NavLink key={to} to={to} className={({isActive})=>`mobile-navitem ${isActive?'active':''}`}><Icon size={19}/><span>{short ?? label}</span></NavLink>)}</nav>
  </div>;
}
export function LoadingScreen(){return <div className="screen-loading"><span className="loader"/> Loading InterviewIQ...</div>}
