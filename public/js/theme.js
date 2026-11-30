'use strict';
// Light or dark: follows the system until the button is used. Not deferred, so a page never flashes.
// Nothing is stored on the device: the choice travels on links as ?theme=, which is removed from the
// address as soon as the next page opens. See CLAUDE.md before changing this.
(() => {
  const root = document.documentElement, system = matchMedia('(prefers-color-scheme: dark)');
  const COLOURS = { light: '#f9f9f7', dark: '#0d0d0d' };
  let chosen = null;
  const current = () => chosen || (system.matches ? 'dark' : 'light');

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

  const url = new URL(location.href), asked = url.searchParams.get('theme');
  if (asked !== null) {
    if (asked in COLOURS) chosen = asked;
    // Cut the parameter out by hand, so the rest of the address keeps its exact spelling.
    const rest = location.search.slice(1).split('&').filter(p => !/^theme(=|$)/.test(p)).join('&');
    history.replaceState(history.state, '', location.pathname + (rest ? '?' + rest : '') + location.hash);
  }
  apply();
  system.addEventListener('change', apply);

  document.addEventListener('DOMContentLoaded', () => {
    apply();
    document.getElementById('theme')?.addEventListener('click', () => {
      chosen = current() === 'dark' ? 'light' : 'dark';
      // Back to what the system uses: follow it again.
      if (chosen === (system.matches ? 'dark' : 'light')) chosen = null;
      apply();
    });
  });

  // Includes links opened in a new tab with Ctrl or the middle button.
  function carry(e) {
    const a = e.target.closest?.('a[href]');
    if (!a || !chosen) return;
    const shown = a.getAttribute('href'), to = new URL(shown, location.href);
    const samePage = to.pathname === location.pathname && to.search === location.search && to.hash;
    if (to.origin !== location.origin || samePage || /\.\w+$/.test(to.pathname)) return;
    to.searchParams.set('theme', chosen);
    a.setAttribute('href', to.pathname + to.search + to.hash);
    setTimeout(() => a.setAttribute('href', shown));
  }
  document.addEventListener('click', carry);
  document.addEventListener('auxclick', carry);
})();
