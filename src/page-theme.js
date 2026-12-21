// page-theme.js — dark or light: what the address asks for, else what was kept, else dark.
//
//   isDark()         which it is
//   setTheme(want)   'dark' or 'light', kept for the next visit
//   theme()          everything that is painted takes the theme's colours

import { request } from './loop.js';

export function createPageTheme({
  page, rootEl, getFluid, getStage, getPageFidelity, getZipView, getUnfView, getDrawView, getDrawUi,
}) {
  const THEME_KEY = 'fn_theme_v1';
  const FRAMED_ELSEWHERE = (() => { try { if (window.parent === window) return false; void window.parent.location.href; return false; } catch { return true; } })();
  const urlTheme = (() => {
    try {
      const sp = new URLSearchParams(location.search || '');
      const hp = new URLSearchParams(String(location.hash || '').replace(/^#/, ''));
      const v = hp.get('theme') || sp.get('theme');
      return v === 'light' || v === 'dark' ? v : '';
    } catch { return ''; }
  })();
  // Default dark everywhere (standalone GitHub Pages and framed Spacesheep; his notes of Fri 4 Dec 20:13,
  // Mon 7 Dec 21:16, and Fri 11 Dec 14:26), honoring explicit ?theme=light/#theme=light or stored 'light'
  // override (setTheme('light')). Shared THEME_KEY keeps yaroslavvb.github.io pages in lockstep.
  if (urlTheme) rootEl.dataset.theme = urlTheme;
  else if (FRAMED_ELSEWHERE) rootEl.dataset.theme = 'dark';
  else {
    let kept = null;
    try { kept = localStorage.getItem(THEME_KEY); if (kept !== 'light' && kept !== null) localStorage.removeItem(THEME_KEY); } catch { /* nothing kept */ }
    rootEl.dataset.theme = kept === 'light' ? 'light' : 'dark';
  }
  const isDark = () => (rootEl.dataset.theme === 'light' ? false : true);
  function setTheme(want) {
    if (want !== 'dark' && want !== 'light') return;
    if (getPageFidelity()) getPageFidelity().fidelity.suppress(450);
    rootEl.dataset.theme = want;
    try { if (want === 'dark') localStorage.removeItem(THEME_KEY); else localStorage.setItem(THEME_KEY, 'light'); } catch { /* ignore */ }
    theme();
  }

  function theme() {
    const dark = isDark();
    getPageFidelity().meter.applyTheme(dark);
    getFluid().onThemeChange();
    try { page.pane.cutInkCached = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || (dark ? '#3cb8ab' : '#0f766e'); } catch { page.pane.cutInkCached = dark ? '#3cb8ab' : '#0f766e'; }
    getStage().setTheme(dark ? { front: [0.42, 0.74, 0.7], back: [0.88, 0.78, 0.52], ink: [0.93, 0.93, 0.95], hi: [1.0, 0.84, 0.25], cut: [0.235, 0.722, 0.671] } : { front: [0.5, 0.79, 0.75], back: [0.93, 0.85, 0.63], ink: [0.13, 0.13, 0.16], hi: [1.0, 0.77, 0.0], cut: [0.03, 0.36, 0.33] });
    getZipView()?.theme();
    getUnfView()?.theme();
    getDrawView().touch(); getDrawUi().sync();
    getFluid().markDirty(); page.pane.dirty2 = page.pane.dirty3 = true; request();
  }

  return { FRAMED_ELSEWHERE, isDark, setTheme, theme };
}
