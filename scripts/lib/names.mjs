// Every source spells model names differently ("Claude Opus 5.5 (High)",
// "claude-opus-5-5_max", "Anthropic: Claude Opus 5.5"). One row on the site is one
// model, so names become comparable keys:
//   exactKey  drops provider prefixes and reasoning-effort settings only
//   looseKey  also drops snapshot dates and endings like "preview" or "instruct"
// The resolver tries exact first, so releases that Epoch lists separately
// ("o1" / "o1-preview", dated GPT-4o snapshots) stay separate.

// Settings of one model, not separate models: reasoning effort, thinking on or off, and how the weights are stored.
const EFFORT = 'extra|xhigh|high|medium|low|minimal|max|none|unknown|auto|adaptive|non-reasoning|non-thinking|thinking|think|reasoning|effort|no|on|off|with|fallback|search|grounding|dsh|bf16|fp8|\\d+k';
const EFFORT_ONLY = new RegExp(`^(?:(?:${EFFORT})\\s*)+$`);
const UNDERSCORE = new RegExp(`_(?:${EFFORT})(?:[_-].*)?$`);
// Epoch sometimes writes Pro mode as a setting ("gpt-5.6-sol_promax") and files it under the normal model. Pro is
// a separate product that uses far more tokens (OpenRouter sells it apart, and Epoch lists most Pro models
// separately), so "gpt-5.6-sol_promax" becomes "gpt-5.6-sol-pro_max".
const PRO = new RegExp(`_pro(?=(?:${EFFORT})?$)`);
const DATE = /[-@ ]20\d\d-?[01]\d-?[0-3]\d(?=\D|$)/g;
// "max" is missing here on purpose: "Qwen3.8-Max" is a model, not an effort.
const TAIL = new Set(['xhigh', 'high', 'medium', 'low', 'minimal', 'unknown', 'thinking', 'think', 'reasoning', 'auto', 'effort',
  'preview', 'fallback', 'instruct', 'it', 'nvfp4', 'bf16', 'fp8', 'exp']);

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
  'grok3preview02-24': 'grok3',
  // Epoch has both Hy4 and Hy4 preview; "Hy4" alone is the release.
  'hy4': 'tencenthy4',
  'commanda': 'coherecommanda',
  // Snapshot dates written as year and month, where Epoch has that snapshot under the plain name.
  'mistrallarge3-2512': 'mistrallarge3',
  'mistralmedium3-2505': 'mistralmedium3',
  'mistralmedium3-1-2508': 'mistralmedium3-1',
  'mistrallarge4oss': 'mistrallarge4-0oss',
  'devstral2512': 'devstral2',
  'labsdevstralsmall2512': 'devstralsmall2512',
  'ling3-0flash2607': 'ling3-0flash',
  'kimik2preview0711': 'kimik2-0711',
  'kimik2preview0905': 'kimik2instruct0905',
  'qwen3-30ba3b2507': 'qwen3-30ba3bthinking2507',
  // Nemotron: with or without "NVIDIA" in front and the parameter counts behind.
  'nemotron3ultra550ba55b': 'nemotron3ultra',
  'nvidianemotron3ultra550ba55b': 'nemotron3ultra',
  'nvidianemotron3super': 'nemotron3super',
  'nvidianemotron3super120ba12b': 'nemotron3super',
  'nvidianemotron3-5lightning': 'nemotron3-5lightning',
  'nvidianemotron3-5lightning30ba3b': 'nemotron3-5lightning',
  'nemotronlightning3-5-30ba3b': 'nemotron3-5lightning',
  'nemotron3-5supervl120ba12b': 'nemotron3-5supervl',
  'nvidianemotron3nano30ba3b': 'nemotron3nano30ba3b',
  'llama3-3nemotronsuper49bv1-42e84561': 'llama3-3nemotronsuper49bv1',
};

// Separate models that Epoch's version table or loose matching would join to another (exact keys).
// Each stays its own row, so it can't lend its scores, price or link to the other.
const SEPARATE = new Set([
  'qwen2-5vl72binstruct', // Qwen2.5-VL-72B, a vision model; Epoch lists it as a version of the text model Qwen2.5-72B

  'gpt5chat', // GPT-5 Chat, the non-reasoning model in ChatGPT; Arena lists it apart from GPT-5
  'gpt3-5turbo', // the chat model; Epoch only has GPT-3.5 Turbo Instruct, a different model
]);

const join = s => s.replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const compact = s => s.replace(/(?<=[a-z])-|-(?=[a-z])/g, '');

function clean(name) {
  return String(name).trim().toLowerCase()
    .replace(/^[a-z0-9._-]+\//, '').replace(/:[a-z]+$/, '').replace(/^c4ai-/, '')
    // "Command R+" is not "Command R".
    .replace(/\+/g, ' plus ')
    .replace(/\(([^)]*)\)/g, (_, inner) => ' ' + inner.split(',').map(p => p.trim()).filter(p => !EFFORT_ONLY.test(p)).join(' ') + ' ')
    .replace(PRO, '-pro_').replace(UNDERSCORE, '').trim();
}

export const exactKey = name => compact(join(clean(name)));

// The name to show: settings in brackets are dropped, anything else in them is kept.
// "GPT-5.6 Sol (xHigh, Codex Harness)" -> "GPT-5.6 Sol (Codex Harness)".
export const displayName = name => String(name).replace(/\s*\(([^)]*)\)/g, (_, inner) => {
  const keep = inner.split(',').map(p => p.trim()).filter(p => p && !EFFORT_ONLY.test(p.toLowerCase()));
  return keep.length ? ` (${keep.join(', ')})` : '';
}).trim();

export function looseKey(name) {
  const t = join(clean(name).replace(DATE, '')).split('-');
  while (t.length > 1) {
    const last = t.at(-1);
    if ((last === 'effort' && t.at(-2) === 'max') || (/^(reasoning|thinking)$/.test(last) && t.at(-2) === 'non')) t.splice(-2);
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
