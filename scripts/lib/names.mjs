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
// Epoch sometimes writes Pro mode as a setting ("gpt-5.6-sol_promax") and files it under the normal model. Pro is
// a separate product that uses far more tokens (OpenRouter sells it apart, and Epoch lists most Pro models
// separately), so "gpt-5.6-sol_promax" becomes "gpt-5.6-sol-pro_max".
const PRO = new RegExp(`_pro(?=(?:${EFFORT})?$)`);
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

// Separate models that Epoch's version table or loose matching would join to another (exact keys).
// Each stays its own row, so it can't lend its scores, price or link to the other.
const SEPARATE = new Set([
  'qwen2-5vl72binstruct', // Qwen2.5-VL-72B, a vision model; Epoch lists it as a version of the text model Qwen2.5-72B
  'hy4', // Tencent's Hy4 release; Epoch only has Hy4 preview, and Arena and OpenRouter list both
  'gpt5chat', // GPT-5 Chat, the non-reasoning model in ChatGPT; Arena lists it apart from GPT-5
]);

const join = s => s.replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const compact = s => s.replace(/(?<=[a-z])-|-(?=[a-z])/g, '');

function clean(name) {
  return String(name).trim().toLowerCase()
    .replace(/^[a-z0-9._-]+\//, '').replace(/:[a-z]+$/, '')
    .replace(/\(([^)]*)\)/g, (_, inner) => ' ' + inner.split(',').map(p => p.trim()).filter(p => !EFFORT_ONLY.test(p)).join(' ') + ' ')
    .replace(PRO, '-pro_').replace(UNDERSCORE, '').trim();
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
  // Pro versions are left out of their group, so they resolve to a Pro model of their own.
  const groups = models.map(m => ({ ...m, id: exactKey(m.name), versions: (m.versions || []).filter(v => !PRO.test(String(v).toLowerCase())) }));
  for (const m of groups) add(exact, m.id, m.id);
  for (const m of groups) for (const v of m.versions || []) add(exact, exactKey(v), m.id);
  // For loose matches, the group with the plainest name wins.
  for (const m of groups) if (looseKey(m.name) === m.id) add(loose, m.id, m.id);
  for (const m of groups) add(loose, looseKey(m.name), m.id);
  for (const m of groups) for (const v of m.versions || []) add(loose, looseKey(v), m.id);
  return name => {
    const k = exactKey(name);
    if (SEPARATE.has(k)) return k;
    // Some sources write 20260813 where Epoch writes 0813.
    return exact.get(k) || exact.get(k.replace(/20\d\d([01]\d[0-3]\d)$/, '$1')) || loose.get(looseKey(name)) || looseKey(name);
  };
}
