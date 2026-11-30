'use strict';
(async () => {
  const el = (tag, props = {}, ...kids) => {
    const n = Object.assign(document.createElement(tag), props);
    n.append(...kids.filter(k => k != null));
    return n;
  };
  const form = document.getElementById('pick'), out = document.getElementById('result');
  let data;
  try {
    const res = await fetch('/data/compare.json');
    if (!res.ok) throw new Error(res.status);
    data = await res.json();
  } catch {
    out.textContent = 'The scores could not be loaded. Please try again later.';
    return;
  }
  const bySlug = new Map(data.models.map(m => [m.slug, m])), selects = [...form.querySelectorAll('select')];
  const day = s => (s ? new Date(s).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '–');
  const price = v => (v == null ? '–' : '$' + (Number.isInteger(v) ? v : v < 0.1 ? v.toFixed(3) : v.toFixed(2)));
  const value = (b, s) => (b.unit === '%' ? (s * 100).toFixed(1) + '%' : b.unit === '$' ? '$' + Math.round(s).toLocaleString('en-GB')
    : (Math.abs(s) >= 100 ? Math.round(s).toLocaleString('en-GB') : s.toFixed(Math.abs(s) < 1 ? 3 : 1)) + (b.unit ? ' ' + b.unit : ''));

  function draw() {
    const picked = [...new Set(selects.map(s => s.value).filter(Boolean))].map(s => bySlug.get(s)).filter(Boolean);
    history.replaceState(null, '', location.pathname + (picked.length ? '?m=' + picked.map(m => m.slug).join(',') : ''));
    if (picked.length < 2) { out.replaceChildren(el('p', { className: 'muted', textContent: 'Choose at least two models.' })); return; }
    const body = el('tbody');
    // Rows of numbers: the best one is bold.
    const row = (label, nums, show, low) => {
      const have = nums.filter(x => x != null), top = have.length > 1 ? (low ? Math.min(...have) : Math.max(...have)) : null;
      body.append(el('tr', {}, el('th', { scope: 'row', className: 'left', textContent: label }),
        ...nums.map(x => (x == null ? el('td', { className: 'none', textContent: '–' }) : el('td', {}, x === top ? el('b', { textContent: show(x) }) : show(x))))));
    };
    const group = t => body.append(el('tr', {}, el('th', { scope: 'rowgroup', className: 'left group', colSpan: picked.length + 1, textContent: t })));
    const fixed = x => x.toFixed(1);
    row('Overall rank', picked.map(m => m.rank), String, true);
    row('Overall score', picked.map(m => m.score), fixed);
    for (const [id, t] of Object.entries(data.categories)) row(t, picked.map(m => m.cats[id]), fixed);
    group('Details');
    row('Price in', picked.map(m => m.input), price, true);
    row('Price out', picked.map(m => m.output), price, true);
    row('Context (tokens)', picked.map(m => m.context), x => x.toLocaleString('en-GB'));
    row('Company', picked.map(m => m.org), String);
    row('Released', picked.map(m => m.date), day);
    row('Weights', picked.map(m => (m.open == null ? null : m.open ? 'Open' : 'Closed')), String);
    for (const [id, t] of Object.entries(data.categories)) {
      const bs = data.benchmarks.filter(b => b.category === id && picked.filter(m => m.results[b.id] != null).length > 1);
      if (!bs.length) continue;
      group(t);
      for (const b of bs) row(b.name, picked.map(m => m.results[b.id]), s => value(b, s));
    }
    const head = el('tr', {}, el('th', { className: 'left' }), ...picked.map(m => el('th', { scope: 'col' }, el('a', { href: '/models/' + m.slug, textContent: m.name }))));
    out.replaceChildren(el('div', { className: 'table scroll' }, el('table', {}, el('thead', {}, head), body)), el('p', { className: 'muted', textContent: 'Benchmarks that at least two of the models have taken. The best in each row is bold.' }));
  }

  const asked = (new URLSearchParams(location.search).get('m') || '').split(',').filter(s => bySlug.has(s)).slice(0, 4);
  (asked.length ? asked : data.models.slice(0, 2).map(m => m.slug)).forEach((s, i) => { selects[i].value = s; });
  form.hidden = false;
  form.addEventListener('change', draw);
  draw();
})();
