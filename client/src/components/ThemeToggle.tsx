import { useEffect, useState } from 'react';
import { Moon, Sun } from 'lucide-react';
import { applyTheme, currentTheme, THEME_KEY, type Theme } from '../lib/theme';

// Switches between light and dark; other open tabs follow.
export function ThemeToggle() {
  const [theme, setTheme] = useState<Theme>(currentTheme);
  useEffect(() => {
    const sync = (e: StorageEvent) => { if (e.key === THEME_KEY) { const t: Theme = e.newValue === 'light' ? 'light' : 'dark'; applyTheme(t, false); setTheme(t); } };
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, []);
  const next: Theme = theme === 'light' ? 'dark' : 'light';
  return <button type="button" className="theme-toggle" aria-label={`Switch to ${next} mode`} title={`Switch to ${next} mode`}
    onClick={() => { applyTheme(next); setTheme(next); }}>{theme === 'light' ? <Moon size={16}/> : <Sun size={16}/>}</button>;
}
