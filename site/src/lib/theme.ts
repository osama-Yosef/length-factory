/**
 * Light / dark mode. The visitor's choice is kept in localStorage; without one the
 * device setting decides (and is followed live). `THEME_BOOT` runs inline in <head>
 * before the first paint, so there is no flash of the wrong colours; the CSP build step
 * hashes it like every other inline script.
 */
export type Theme = 'light' | 'dark';

export const THEME_KEY = 'lf:theme';

export const THEME_BOOT = `(()=>{try{var t=localStorage.getItem('${THEME_KEY}');if(t!=='light'&&t!=='dark')t=matchMedia('(prefers-color-scheme: light)').matches?'light':'dark';document.documentElement.dataset.theme=t}catch(e){document.documentElement.dataset.theme='dark'}})()`;

export function storedTheme(): Theme | null {
  try {
    const t = localStorage.getItem(THEME_KEY);
    return t === 'light' || t === 'dark' ? t : null;
  } catch {
    return null;
  }
}

export function systemTheme(): Theme {
  return typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: light)').matches
    ? 'light'
    : 'dark';
}

export function currentTheme(): Theme {
  return document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
}

/** Applies a theme with a short cross-fade; `remember` stores it as the visitor's choice. */
export function applyTheme(theme: Theme, remember: boolean) {
  const root = document.documentElement;
  root.classList.add('theme-switching');
  root.dataset.theme = theme;
  window.setTimeout(() => root.classList.remove('theme-switching'), 300);
  if (!remember) return;
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    /* private mode: the choice lasts for this page only */
  }
}
