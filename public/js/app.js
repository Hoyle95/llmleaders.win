'use strict';
(async () => {
  const $ = id => document.getElementById(id);
  // Text is always set as text, never HTML: names come from other people's data.
  const el = (tag, props = {}, ...kids) => {
    const n = Object.assign(document.createElement(tag), props);
    n.append(...kids.filter(k => k != null));
    return n;
  };
  const link = (text, url) => (/^https:\/\//.test(url || '') ? el('a', { href: url, rel: 'noopener', textContent: text }) : document.createTextNode(text));
  const day = s => (s ? new Date(s).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '');

  let data;
  try {
    const res = await fetch('/data/leaderboard.json');
    if (!res.ok) throw new Error(res.status);
    data = await res.json();
  } catch {
    $('summary').textContent = 'The scores could not be loaded. Run "npm run update", then reload the page.';
    return;
  }

  // ---------- Columns ----------

  const price = v => (v == null ? null : '$' + (Number.isInteger(v) ? v : v.toFixed(2)));
  const COLS = [
    { id: 'rank', label: 'Rank', get: m => m.rank, asc: true, cls: 'left' },
    { id: 'name', label: 'Model', get: m => m.name.toLowerCase(), asc: true, cls: 'left model-name' },
    { id: 'score', label: 'Score', get: m => m.score, bar: true, title: 'Overall score: best model = 100, middle of the list = 50' },
    ...Object.entries(data.categories).map(([id, label]) => ({ id, label, get: m => m.cats[id] ?? null, bar: true })),
    { id: 'eci', label: 'ECI', get: m => m.eci, show: v => v.toFixed(0), title: 'Epoch Capabilities Index, for comparison only' },
    { id: 'input', label: '$ in', get: m => m.input, show: price, asc: true, title: 'US dollars per million input tokens' },
    { id: 'output', label: '$ out', get: m => m.output, show: price, asc: true, title: 'US dollars per million output tokens' },
    { id: 'n', label: 'Results', get: m => m.n, title: 'Number of benchmarks with a result' },
  ];
  const sort = { col: COLS[0], asc: true };

  for (const c of COLS) {
    const b = el('button', { type: 'button', textContent: c.label, title: c.title || `Sort by ${c.label}` });
    c.th = el('th', { scope: 'col', className: c.cls || '' }, b);
    b.addEventListener('click', () => {
      sort.asc = sort.col === c ? !sort.asc : !!c.asc;
      sort.col = c;
      draw();
    });
    $('head').append(c.th);
  }

  // ---------- Rows ----------

  function details(m) {
    const groups = el('div', { className: 'groups' });
    for (const [cat, label] of Object.entries(data.categories)) {
      const dl = el('dl');
      for (const b of data.benchmarks.filter(x => x.category === cat && m.results[x.id])) {
        const [s, r] = m.results[b.id];
        const value = b.unit === '%' ? (s * 100).toFixed(1) + '%'
          : b.unit === '$' ? '$' + Math.round(s).toLocaleString('en-GB')
          : Math.abs(s) >= 100 ? Math.round(s).toLocaleString('en-GB') + (b.unit ? ' ' + b.unit : '')
          : s.toFixed(Math.abs(s) < 1 ? 3 : 1) + (b.unit ? ' ' + b.unit : '');
        dl.append(el('dt', {}, link(b.name, b.url)), el('dd', { textContent: value }), el('dd', { textContent: `#${r} of ${b.models}` }));
      }
      if (dl.childElementCount) groups.append(el('div', {}, el('h3', { textContent: label }), dl));
    }
    const foot = el('div', { className: 'status' }, m.context ? `Context: ${m.context.toLocaleString('en-GB')} tokens. ` : '', m.link ? link('View on OpenRouter', m.link) : '');
    return el('tr', { className: 'details' }, el('td', { colSpan: COLS.length }, groups, foot));
  }

  function row(m) {
    const tr = el('tr', { className: 'model' });
    const name = el('button', { type: 'button', className: 'name', textContent: m.name });
    name.setAttribute('aria-expanded', 'false');
    for (const c of COLS) {
      const td = el('td', { className: c.cls || '' }), v = c.get(m);
      if (c.id === 'rank') {
        td.append(el('span', { className: 'rank', textContent: m.rank }));
        if (m.range && m.range[0] !== m.range[1]) td.append(el('small', { textContent: `${m.range[0]}–${m.range[1]}`, title: '90% rank range' }));
      } else if (c.id === 'name') {
        td.append(name, m.open ? el('span', { className: 'tag', textContent: 'open' }) : '', el('small', { textContent: [m.org, day(m.date)].filter(Boolean).join(' · ') }));
      } else if (v == null) {
        td.append(el('span', { className: 'none', textContent: '–' }));
      } else if (c.bar) {
        const fill = el('i');
        fill.style.width = Math.max(0, Math.min(100, v)) + '%';
        td.append(el('span', { className: c.id === 'score' ? 'main-score' : '', textContent: v.toFixed(1) }), el('span', { className: 'bar', title: `${c.label}: ${v.toFixed(1)}` }, fill));
      } else td.append(c.show ? c.show(v) : String(v));
      tr.append(td);
    }
    let open = null;
    tr.addEventListener('click', e => {
      if (e.target.closest('a') || getSelection().toString()) return;
      if (open) { open.remove(); open = null; } else tr.after(open = details(m));
      name.setAttribute('aria-expanded', String(!!open));
    });
    return tr;
  }

  // ---------- Filters ----------

  const orgs = new Map();
  for (const m of data.models) if (m.org) orgs.set(m.org, (orgs.get(m.org) || 0) + 1);
  for (const [o, n] of [...orgs].sort((a, b) => a[0].localeCompare(b[0]))) $('org').append(el('option', { value: o, textContent: `${o} (${n})` }));

  function draw() {
    const q = $('q').value.trim().toLowerCase(), org = $('org').value, open = $('open').value, age = +$('age').value;
    const since = new Date(data.generated);
    if (age) since.setUTCMonth(since.getUTCMonth() - age);
    const list = data.models.filter(m =>
      (!q || `${m.name} ${m.org || ''}`.toLowerCase().includes(q)) &&
      (!org || m.org === org) &&
      (!open || (m.open != null && m.open === (open === '1'))) &&
      (!age || (m.date && new Date(m.date) >= since)));
    const { col, asc } = sort;
    list.sort((a, b) => {
      const x = col.get(a), y = col.get(b);
      if (x == null || y == null) return (x == null) - (y == null) || a.rank - b.rank;
      return (x < y ? -1 : x > y ? 1 : 0) * (asc ? 1 : -1) || a.rank - b.rank;
    });
    for (const c of COLS) c === col ? c.th.setAttribute('aria-sort', asc ? 'ascending' : 'descending') : c.th.removeAttribute('aria-sort');
    $('rows').replaceChildren(...list.map(row));
    $('count').textContent = list.length ? `Showing ${list.length} of ${data.models.length} models. Select a model to see every result.` : 'No models match these filters.';
  }
  $('filters').addEventListener('input', draw);
  $('filters').addEventListener('submit', e => e.preventDefault());

  // ---------- Page text ----------

  $('summary').textContent = `${data.models.length} models ranked on ${data.benchmarks.length} benchmarks. Updated ${day(data.generated)}.`;
  $('rule').textContent = `To be ranked, a model needs at least ${data.rules.minBenchmarks} benchmarks in ${data.rules.minCategories} categories. ${data.rules.notRanked} models had too few results.`;
  for (const s of data.sources) {
    const state = { ok: '', partial: ' Some of it could not be read.', stale: ` Could not be reached; using the copy from ${day(s.fetched)}.`, failed: ' Could not be reached.' }[s.status];
    $('sources').append(el('li', {}, link(s.name, s.url), ` (${s.note}). `, s.asOf ? `Data from ${day(s.asOf)}.` : s.fetched ? `Fetched ${day(s.fetched)}.` : '', state));
  }
  draw();
})();
