// Light and dark themes. The choice is kept in this browser; public/theme-init.js applies it before the first paint.
export type Theme = 'light' | 'dark';
export const THEME_KEY = 'interviewiq-theme';
export const currentTheme = (): Theme => (document.documentElement.dataset.theme === 'light' ? 'light' : 'dark');
export function applyTheme(theme: Theme, remember = true) {
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'light' ? '#f4f5f8' : '#000000');
  if (remember) { try { localStorage.setItem(THEME_KEY, theme); } catch { /* the choice lasts for this visit */ } }
}
