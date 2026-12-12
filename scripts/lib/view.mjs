// Facts the pages need, worked out from the saved data.

export const CATS = {
  coding: { name: 'coding', title: 'Coding', min: 3, about: 'Writing, fixing and speeding up software.' },
  agents: { name: 'agents', title: 'Agents', min: 2, about: 'Long jobs done alone: using a computer, researching, running a business, playing games.' },
  work: { name: 'professional work', title: 'Professional work', short: 'Work', min: 3, about: 'The work of lawyers, accountants, analysts, doctors and office staff.' },
  reasoning: { name: 'reasoning', title: 'Reasoning', min: 3, about: 'Science questions, logic, puzzles, facts and common sense.' },
  math: { name: 'maths', title: 'Maths', min: 2, about: 'From competition problems to research mathematics and formal proofs.' },
  preference: { name: 'human preference', title: 'Human preference', min: 2, about: 'Which answer people prefer when they compare two without knowing which model wrote them.' },
};

// Typical use reads about three times as much as it writes.
export const blended = m => (m.input > 0 && m.output > 0 ? (3 * m.input + m.output) / 4 : null);
export const BUDGET = 1;

export function buildView(data, history) {
  const models = data.models;
  for (const m of models) m.blended = blended(m);
  const bySlug = new Map(models.map(m => [m.slug, m])), byKey = new Map(models.map(m => [m.key, m]));

  // Category rankings, only counting models with enough results to be fair.
  const category = {};
  for (const [id, c] of Object.entries(CATS)) {
    const rows = models.filter(m => m.cats[id] != null && m.catN[id] >= c.min).sort((a, b) => b.cats[id] - a.cats[id]);
    category[id] = rows;
    rows.forEach((m, i) => { (m.catRank ||= {})[id] = i + 1; });
  }

  // Best value: no other model is both cheaper (or equal) and better.
  const priced = models.filter(m => m.blended != null).sort((a, b) => a.blended - b.blended || b.score - a.score);
  let best = -Infinity;
  const frontier = priced.filter(m => m.score > best && ((best = m.score), true));
  for (const m of frontier) m.frontier = true;

  // Movement against the snapshot nearest to a week ago, same scoring method only.
  const same = history.filter(h => h.method === data.method).sort((a, b) => a.date.localeCompare(b.date));
  const today = data.generated.slice(0, 10), ms = d => Date.parse(d);
  const past = same.filter(h => h.date < today);
  const base = past.length ? past.reduce((a, b) => (Math.abs(ms(today) - ms(b.date) - 7 * 864e5) < Math.abs(ms(today) - ms(a.date) - 7 * 864e5) ? b : a)) : null;
  // Places are counted among the models ranked on both days, so a model doesn't "fall" only because new
  // models were added above it.
  const both = base ? models.filter(m => base.ranks[m.key]) : [];
  const order = by => new Map([...both].sort((a, b) => by(a) - by(b)).map((m, i) => [m.key, i]));
  const then = order(m => base.ranks[m.key][0]), now = order(m => m.rank);
  for (const m of models) {
    const old = base?.ranks[m.key];
    m.move = old ? then.get(m.key) - now.get(m.key) : null;
    m.added = !!base && !old;
    m.history = same.filter(h => h.ranks[m.key]).map(h => [h.date, h.ranks[m.key][0]]);
  }
  const movers = models.filter(m => m.move).sort((a, b) => Math.abs(b.move) - Math.abs(a.move) || a.rank - b.rank);

  const ageDays = m => (m.date ? (ms(today) - ms(m.date)) / 864e5 : Infinity);
  const recent = n => models.filter(m => ageDays(m) <= n && ageDays(m) >= 0).sort((a, b) => b.date.localeCompare(a.date) || a.rank - b.rank);

  const companies = new Map();
  for (const m of models) if (m.org) companies.set(m.org, [...(companies.get(m.org) || []), m]);

  return { models, bySlug, byKey, category, priced, frontier, base, movers, recent, companies, tracked: same[0]?.date || today, today };
}

// Straight-line rank history as an SVG, or null until there are enough days to show.
export function rankChart(m, esc, day) {
  const h = m.history;
  if (h.length < 3) return null;
  const W = 640, H = 180, L = 40, R = 12, T = 12, B = 26;
  const t0 = Date.parse(h[0][0]), t1 = Date.parse(h.at(-1)[0]);
  const ranks = h.map(x => x[1]);
  let lo = Math.max(1, Math.min(...ranks) - 1), hi = Math.max(...ranks) + 1;
  if (hi - lo < 4) hi = lo + 4;
  const x = d => L + (W - L - R) * (Date.parse(d) - t0) / (t1 - t0);
  const y = r => T + (H - T - B) * (r - lo) / (hi - lo);
  const ticks = [...new Set([lo, Math.round((lo + hi) / 2), hi])];
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(`Rank of ${m.name} from ${day(h[0][0])} to ${day(h.at(-1)[0])}: started ${ranks[0]}, now ${ranks.at(-1)}`)}">
${ticks.map(r => `<line class="grid" x1="${L}" x2="${W - R}" y1="${y(r)}" y2="${y(r)}"/><text x="${L - 8}" y="${y(r) + 4}" text-anchor="end">${r}</text>`).join('')}
<polyline class="line" points="${h.map(p => `${x(p[0]).toFixed(1)},${y(p[1]).toFixed(1)}`).join(' ')}"/>
${h.map(p => `<circle class="hit" cx="${x(p[0]).toFixed(1)}" cy="${y(p[1]).toFixed(1)}" r="8"><title>${esc(day(p[0]))}: rank ${p[1]}</title></circle>`).join('')}
<text x="${L}" y="${H - 6}">${esc(day(h[0][0], true))}</text><text x="${W - R}" y="${H - 6}" text-anchor="end">${esc(day(h.at(-1)[0], true))}</text></svg>`;
}

// Score against price (log scale). Best-value models are coloured, linked and labelled.
export function valueChart(view, esc, price) {
  const W = 900, H = 460, L = 46, R = 20, T = 16, B = 44;
  const pts = view.priced.filter(m => m.score > 0);
  const lx = pts.map(m => Math.log10(m.blended)), x0 = Math.floor(Math.min(...lx) * 2) / 2, x1 = Math.ceil(Math.max(...lx) * 2) / 2;
  const x = v => L + (W - L - R) * (Math.log10(v) - x0) / (x1 - x0), y = s => T + (H - T - B) * (1 - s / 105);
  const ticks = [0.01, 0.1, 1, 10, 100].filter(v => Math.log10(v) >= x0 && Math.log10(v) <= x1);
  const placed = [];
  const dot = m => `<a href="/models/${m.slug}"><circle class="${m.frontier ? 'on' : 'off'}" cx="${x(m.blended).toFixed(1)}" cy="${y(m.score).toFixed(1)}" r="${m.frontier ? 6 : 4.5}"><title>${esc(m.name)}: score ${m.score}, ${price(m.blended)} per million tokens</title></circle></a>`;
  const label = m => {
    const px = x(m.blended), py = y(m.score), w = m.name.length * 6.6, left = px - w - 10 > L;
    const box = [left ? px - w - 10 : px + 10, py - 14, left ? px - 10 : px + w + 10, py + 2];
    if (placed.some(p => box[0] < p[2] && box[2] > p[0] && box[1] < p[3] && box[3] > p[1])) return '';
    placed.push(box);
    return `<text class="label" x="${(left ? px - 10 : px + 10).toFixed(1)}" y="${(py - 3).toFixed(1)}" text-anchor="${left ? 'end' : 'start'}">${esc(m.name)}</text>`;
  };
  const front = view.frontier.filter(m => m.score > 0);
  return `<svg class="chart wide" viewBox="0 0 ${W} ${H}" role="group" aria-label="Overall score against price. The table below has the same best-value models.">
${[0, 25, 50, 75, 100].map(s => `<line class="grid" x1="${L}" x2="${W - R}" y1="${y(s)}" y2="${y(s)}"/><text x="${L - 8}" y="${y(s) + 4}" text-anchor="end">${s}</text>`).join('')}
${ticks.map(v => `<text x="${x(v)}" y="${H - 24}" text-anchor="middle">${price(v)}</text>`).join('')}
<text x="${(L + W - R) / 2}" y="${H - 5}" text-anchor="middle">Price per million tokens (log scale)</text>
<polyline class="step" points="${front.map((m, i) => (i ? `${x(m.blended).toFixed(1)},${y(front[i - 1].score).toFixed(1)} ` : '') + `${x(m.blended).toFixed(1)},${y(m.score).toFixed(1)}`).join(' ')}"/>
${pts.filter(m => !m.frontier).map(dot).join('')}${front.map(dot).join('')}${[...front].reverse().map(label).join('')}</svg>`;
}
