'use strict';
// Adds search, sorting, custom weights and compare to the ranking, which is already in the page.
(async () => {
  const $ = id => document.getElementById(id), all = (s, r = document) => [...r.querySelectorAll(s)];
  const board = $('board'), body = board.querySelector('tbody');
  const rows = new Map(all('tr', body).map(tr => [tr.dataset.s, tr]));

  // ---------- Compare tray (works without the data file) ----------

  const tray = $('tray'), MAX = 4;
  const chosen = () => all('input:checked', body).map(c => c.closest('tr').dataset.s);
  const showTray = () => {
    const c = chosen();
    tray.hidden = !c.length;
    tray.querySelector('span').textContent = `${c.length} chosen` + (c.length < 2 ? ' (choose another)' : '');
    tray.querySelector('a').href = '/compare?m=' + c.join(',');
    for (const i of all('input[type=checkbox]', body)) i.disabled = c.length >= MAX && !i.checked;
  };
  body.addEventListener('change', showTray);
  tray.querySelector('button').addEventListener('click', () => { for (const i of all('input:checked', body)) i.checked = false; showTray(); });
  showTray();

  let data;
  try {
    const res = await fetch('/data/models.json');
    if (!res.ok) return;
    data = await res.json();
  } catch { return; }
  const models = data.models.filter(m => rows.has(m.slug));

  // ---------- Sorting ----------

  const LOW_FIRST = new Set(['rank', 'name', 'input', 'output']);
  const get = (m, k) => (k === 'rank' ? m.pos : k === 'name' ? m.name.toLowerCase() : k === 'score' ? m.shown : k in m ? m[k] : m.cats[k] ?? null);
  let key = 'rank', asc = true;
  const heads = all('th[data-k]', board);
  for (const th of heads) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = th.textContent;
    th.replaceChildren(b);
    b.addEventListener('click', () => {
      asc = key === th.dataset.k ? !asc : LOW_FIRST.has(th.dataset.k);
      key = th.dataset.k;
      draw(true);
    });
  }

  // ---------- Custom weights ----------

  const sliders = all('#weights input'), weight = Object.fromEntries(sliders.map(s => [s.dataset.w, s]));
  const logs = models.filter(m => m.blended != null).map(m => Math.log(m.blended)), lo = Math.min(...logs), hi = Math.max(...logs);
  // The standard ranking: the sliders that start at 0 (price, human preference) still at 0, and the rest all equal.
  const isCustom = () => sliders.some(s => s.defaultValue === '0' && s.value !== '0') || new Set(sliders.filter(s => s.defaultValue !== '0').map(s => s.value)).size > 1;
  // Returns the score, or why the model is left out: 'price' (none listed) or 'results' (none in a chosen category).
  const custom = m => {
    let sum = 0, w = 0, measured = false, cats = false;
    for (const s of sliders) {
      const n = +s.value;
      if (!n) continue;
      if (s.dataset.w === 'price') {
        if (m.blended == null) return 'price';
        sum += n * 100 * (hi - Math.log(m.blended)) / (hi - lo || 1);
      } else {
        cats = true;
        const c = m.cats[s.dataset.w];
        if (c != null) measured = true;
        sum += n * (c ?? m.score);
      }
      w += n;
    }
    if (cats && !measured) return 'results';
    return w ? sum / w : m.score;
  };

  // ---------- Draw ----------

  const FILTERS = ['q', 'org', 'open', 'age'];
  function draw(save) {
    const [q, org, open, age] = FILTERS.map(f => $(f).value.trim());
    const since = new Date(data.generated);
    if (age) since.setUTCMonth(since.getUTCMonth() - age);
    const mine = isCustom();
    const out = { price: 0, results: 0 };
    for (const m of models) {
      m.shown = mine ? custom(m) : m.score;
      if (typeof m.shown === 'string') { out[m.shown]++; m.shown = null; }
    }
    const order = models.filter(m => m.shown != null).sort((a, b) => (mine ? b.shown - a.shown : 0) || a.rank - b.rank);
    order.forEach((m, i) => { m.pos = i + 1; });
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    const list = order.filter(m => words.every(w => `${m.name} ${m.org || ''}`.toLowerCase().includes(w)) && (!org || m.org === org) &&
      (!open || m.open === (open === '1')) && (!age || (m.date && new Date(m.date) >= since)));
    list.sort((a, b) => {
      const x = get(a, key), y = get(b, key);
      if (x == null || y == null) return (x == null) - (y == null) || a.pos - b.pos;
      return (x < y ? -1 : x > y ? 1 : 0) * (asc ? 1 : -1) || a.pos - b.pos;
    });
    for (const th of heads) th.dataset.k === key ? th.setAttribute('aria-sort', asc ? 'ascending' : 'descending') : th.removeAttribute('aria-sort');
    for (const m of list) {
      const tr = rows.get(m.slug), score = tr.querySelector('.c-score');
      const rank = tr.querySelector('.c-rank b');
      rank.textContent = m.pos;
      rank.className = m.pos <= 3 ? `m${m.pos}` : '';
      score.querySelector('b').textContent = m.shown.toFixed(1);
      score.querySelector('rect').setAttribute('width', Math.max(0, Math.min(100, m.shown)) + '%');
    }
    board.classList.toggle('custom', mine);
    body.replaceChildren(...list.map(m => rows.get(m.slug)));
    $('count').textContent = (list.length ? `Showing ${list.length} of ${models.length} models.` : 'No models match these filters.') + (mine ? ' Your own ranking.' : '') +
      (out.results ? ` ${out.results} with no results in the chosen categories are left out.` : '') + (out.price ? ` ${out.price} without a listed price are left out.` : '');
    for (const s of sliders) s.parentElement.querySelector('output').textContent = s.value;
    $('board').dataset.show = $('show').value;
    showTray();
    if (save) history.replaceState(null, '', address());
  }

  // ---------- Shareable address ----------

  function address() {
    const p = new URLSearchParams();
    for (const f of FILTERS) if ($(f).value.trim()) p.set(f, $(f).value.trim());
    if (key !== 'rank' || !asc) p.set('sort', (asc ? '' : '-') + key);
    if ($('show').value !== 'score') p.set('show', $('show').value);
    if (isCustom()) p.set('w', sliders.map(s => `${s.dataset.w}:${s.value}`).join(','));
    return location.pathname + (p.size ? '?' + p : '') + location.hash;
  }
  const p = new URLSearchParams(location.search);
  for (const f of FILTERS) if (p.has(f)) $(f).value = p.get(f);
  if (p.has('show') && [...$('show').options].some(o => o.value === p.get('show'))) $('show').value = p.get('show');
  if (p.has('sort')) {
    const k = p.get('sort').replace(/^-/, '');
    if (heads.some(th => th.dataset.k === k)) { key = k; asc = !p.get('sort').startsWith('-'); }
  }
  for (const part of (p.get('w') || '').split(',')) {
    const [k, n] = part.split(':');
    if (weight[k] && /^[0-5]$/.test(n)) weight[k].value = n;
  }
  if (isCustom()) $('weights').open = true;

  $('filters').hidden = false;
  $('filters').addEventListener('input', e => {
    // On small screens only one column shows, so sort by it.
    if (e.target.id === 'show') { key = e.target.value === 'score' ? 'rank' : e.target.value; asc = LOW_FIRST.has(key); }
    draw(true);
  });
  $('filters').addEventListener('submit', e => e.preventDefault());
  $('reset').addEventListener('click', () => { for (const s of sliders) s.value = s.defaultValue; draw(true); });
  draw(false);
})();
