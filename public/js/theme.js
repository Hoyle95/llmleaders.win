'use strict';
// Light or dark: follows the system until the button is used. Not deferred, so a page never flashes.
// Saves only the word "light" or "dark", only when the button is pressed (the privacy policy says so).
(() => {
  const root = document.documentElement, system = matchMedia('(prefers-color-scheme: dark)');
  const COLOURS = { light: '#f9f9f7', dark: '#0d0d0d' };
  let chosen = null;
  const current = () => chosen || (system.matches ? 'dark' : 'light');

  // Storage can be blocked by the browser; the button still works for that page.
  function load() {
    try { chosen = localStorage.getItem('theme'); } catch { return; }
    if (chosen !== 'light' && chosen !== 'dark') chosen = null;
  }
  function save() {
    try { if (chosen) localStorage.setItem('theme', chosen); else localStorage.removeItem('theme'); } catch {}
  }

  function apply() {
    if (chosen) root.dataset.theme = chosen; else delete root.dataset.theme;
    for (const m of document.querySelectorAll('meta[name=theme-color]')) m.content = COLOURS[chosen || (m.media.includes('dark') ? 'dark' : 'light')];
    const b = document.getElementById('theme');
    if (!b) return;
    const label = `Switch to ${current() === 'dark' ? 'light' : 'dark'} theme`;
    b.hidden = false;
    b.title = label;
    b.setAttribute('aria-label', label);
    b.dataset.now = current();
  }

  load();
  apply();
  system.addEventListener('change', apply);
  // Changed in another tab, or on a page returned to with the Back button.
  addEventListener('storage', () => { load(); apply(); });
  addEventListener('pageshow', e => { if (e.persisted) { load(); apply(); } });

  document.addEventListener('DOMContentLoaded', () => {
    apply();
    document.getElementById('theme')?.addEventListener('click', () => {
      chosen = current() === 'dark' ? 'light' : 'dark';
      // Back to what the system uses: follow it again, and save nothing.
      if (chosen === (system.matches ? 'dark' : 'light')) chosen = null;
      save();
      apply();
    });
  });
})();
