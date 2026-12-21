import { useState } from 'react';

const storageKey = 'sistema-integrado-theme';
function savedDarkMode() {
  try { return localStorage.getItem(storageKey) === 'dark'; }
  catch { return false; }
}

document.documentElement.dataset.theme = savedDarkMode() ? 'dark' : 'light';

export function ThemeToggle() {
  const [dark, setDark] = useState(savedDarkMode);

  function toggle() {
    const next = !dark;
    const theme = next ? 'dark' : 'light';
    document.documentElement.dataset.theme = theme;
    setDark(next);
    try { localStorage.setItem(storageKey, theme); }
    catch { /* The theme still applies when storage is unavailable. */ }
  }

  return <button type="button" className="theme-toggle" onClick={toggle}>
    <span aria-hidden="true">{dark ? '☀' : '☾'}</span> {dark ? 'Modo claro' : 'Modo escuro'}
  </button>;
}
