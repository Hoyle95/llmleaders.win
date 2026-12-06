// Every source spells model names differently ("Claude Opus 5.5 (High)",
// "claude-opus-5-5_max", "Anthropic: Claude Opus 5.5"). One row on the site is one
// model, so names become comparable keys:
//   exactKey  drops provider prefixes and reasoning-effort settings only
//   looseKey  also drops snapshot dates and endings like "preview" or "instruct"
// The resolver tries exact first, so releases that Epoch lists separately
// ("o1" / "o1-preview", dated GPT-4o snapshots) stay separate.

const EFFORT = 'extra|xhigh|high|medium|low|minimal|max|none|unknown|auto|adaptive|non-reasoning|non-thinking|thinking|reasoning|effort|no|with|fallback|search|grounding|\\d+k';
const EFFORT_ONLY = new RegExp(`^(?:(?:${EFFORT})\\s*)+$`);
const UNDERSCORE = new RegExp(`_(?:${EFFORT})(?:[_-].*)?$`);
const DATE = /[-@ ]20\d\d-?[01]\d-?[0-3]\d(?=\D|$)/g;
// "max" is missing here on purpose: "Qwen3.8-Max" is a model, not an effort.
const TAIL = new Set(['xhigh', 'high', 'medium', 'low', 'minimal', 'unknown', 'thinking', 'auto', 'effort',
  'preview', 'fallback', 'instruct', 'it', 'nvfp4', 'exp']);

// Same model, different names. Left: loose key to replace. Right: key to use.
const ALIASES = {
  'deepseekr1-0528': 'deepseekr1may2025',
  'r1-0528': 'deepseekr1may2025',
  'r1': 'deepseekr1',
  'deepseekv3-0324': 'deepseekv3mar2025',
  'beam1-0-501ba23b': 'beam1-0',
  'nemotronsupervl3-5': 'nemotron3-5supervl',
  'nvidianemotron3-5supervl120ba12b': 'nemotron3-5supervl',
  'ergo1-0': 'amazonergo',
  // Epoch lists grok-4.20-0309-reasoning as a version of Grok 4.20.
  'grok4-20beta0309': 'grok4-20',
};

const join = s => s.replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const compact = s => s.replace(/(?<=[a-z])-|-(?=[a-z])/g, '');

function clean(name) {
  return String(name).trim().toLowerCase()
    .replace(/^[a-z0-9._-]+\//, '').replace(/:[a-z]+$/, '')
    .replace(/\(([^)]*)\)/g, (_, inner) => ' ' + inner.split(',').map(p => p.trim()).filter(p => !EFFORT_ONLY.test(p)).join(' ') + ' ')
    .replace(UNDERSCORE, '').trim();
}

export const exactKey = name => compact(join(clean(name)));

export function looseKey(name) {
  const t = join(clean(name).replace(DATE, '')).split('-');
  while (t.length > 1) {
    const last = t.at(-1);
    if (last === 'effort' && t.at(-2) === 'max') t.splice(-2);
    else if (TAIL.has(last) || /^\d{2,3}k$/.test(last)) t.pop();
    else break;
  }
  const key = compact(t.join('-'));
  return ALIASES[key] || key;
}

// Epoch publishes a version -> model table, used to resolve other sources' names.
export function buildResolver(models) {
  const exact = new Map(), loose = new Map();
  const add = (map, k, id) => { if (k && !map.has(k)) map.set(k, id); };
  const groups = models.map(m => ({ ...m, id: exactKey(m.name) }));
  for (const m of groups) add(exact, m.id, m.id);
  for (const m of groups) for (const v of m.versions || []) add(exact, exactKey(v), m.id);
  // For loose matches, the group with the plainest name wins.
  for (const m of groups) if (looseKey(m.name) === m.id) add(loose, m.id, m.id);
  for (const m of groups) add(loose, looseKey(m.name), m.id);
  for (const m of groups) for (const v of m.versions || []) add(loose, looseKey(v), m.id);
  return name => {
    const k = exactKey(name);
    // Some sources write 20260813 where Epoch writes 0813.
    return exact.get(k) || exact.get(k.replace(/20\d\d([01]\d[0-3]\d)$/, '$1')) || loose.get(looseKey(name)) || looseKey(name);
  };
}
