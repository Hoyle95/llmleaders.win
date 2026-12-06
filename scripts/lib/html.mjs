// Small HTML helpers shared by the page templates. Everything from outside goes through esc().

export const SITE = 'https://llmleaders.win', NAME = 'LLM Leaders';
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const safeUrl = u => (/^https:\/\//.test(u || '') ? u : null);
export const link = (text, url) => (safeUrl(url) ? `<a href="${esc(url)}" rel="noopener">${esc(text)}</a>` : esc(text));
export const day = (s, short) => (s ? new Date(s).toLocaleDateString('en-GB', { day: 'numeric', month: short ? 'short' : 'long', year: 'numeric', timeZone: 'UTC' }) : '');
export const price = v => (v == null ? '–' : '$' + (Number.isInteger(v) ? v : v < 0.1 ? v.toFixed(3) : v.toFixed(2)));
export const ordinal = n => n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
export const list = a => (a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a.at(-1));
export const num = n => n.toLocaleString('en-GB');
// Widths are SVG attributes because the security policy blocks inline styles.
export const medal = n => (n <= 3 ? ` class="m${n}"` : '');
export const bar = v => `<svg class="bar" aria-hidden="true"><rect width="${Math.max(0, Math.min(100, v)).toFixed(1)}%" height="4" rx="2"/></svg>`;

export function result(b, s) {
  if (b.unit === '%') return (s * 100).toFixed(1) + '%';
  if (b.unit === '$') return '$' + num(Math.round(s));
  const v = Math.abs(s) >= 100 ? num(Math.round(s)) : s.toFixed(Math.abs(s) < 1 ? 3 : 1);
  return v + (b.unit ? ' ' + b.unit : '');
}

const ld = o => `<script type="application/ld+json">${JSON.stringify(o).replace(/</g, '\\u003c')}</script>`;

const NAV = [['/', 'Leaderboard'], ['/best', 'Best for…'], ['/value', 'Value'], ['/compare', 'Compare'], ['/how-it-works', 'How it works']];

// page: { path, title, description, h1, lead, body, crumbs: [[name, path]], jsonld: [], scripts: [], noindex }
export function layout(page, ctx) {
  const url = SITE + page.path;
  const crumbs = page.crumbs || [];
  const data = [...(page.jsonld || [])];
  if (crumbs.length) data.push({
    '@context': 'https://schema.org', '@type': 'BreadcrumbList',
    itemListElement: [['Leaderboard', '/'], ...crumbs].map(([name, p], i) => ({ '@type': 'ListItem', position: i + 1, name, item: SITE + p })),
  });
  return `<!doctype html>
<html lang="en-GB">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(page.title)}</title>
<meta name="description" content="${esc(page.description)}">
${page.noindex ? '<meta name="robots" content="noindex">' : `<link rel="canonical" href="${esc(url)}">
<meta name="robots" content="max-snippet:-1, max-image-preview:large">`}
<meta property="og:type" content="website">
<meta property="og:site_name" content="${NAME}">
<meta property="og:locale" content="en_GB">
<meta property="og:url" content="${esc(url)}">
<meta property="og:title" content="${esc(page.title)}">
<meta property="og:description" content="${esc(page.description)}">
<meta property="og:image" content="${SITE}${ctx.asset('/og.png')}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="LLM Leaders: AI benchmarks merged into one ranking">
<meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" media="(prefers-color-scheme: light)" content="#f9f9f7">
<meta name="theme-color" media="(prefers-color-scheme: dark)" content="#0d0d0d">
<meta name="color-scheme" content="light dark">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="stylesheet" href="${ctx.asset('/css/style.css')}">
<script src="${ctx.asset('/js/theme.js')}"></script>
${(page.scripts || []).map(s => `<script src="${ctx.asset(s)}" defer></script>`).join('\n')}
${data.map(ld).join('\n')}
</head>
<body>
<svg class="defs" aria-hidden="true" width="0" height="0"><defs><linearGradient id="lead" gradientUnits="userSpaceOnUse" x1="0" x2="100%" y1="0" y2="0"><stop offset="0"/><stop offset="1"/></linearGradient></defs></svg>
<a class="skip" href="#main">Skip to content</a>
<header class="top"><div class="wrap">
<a class="brand" href="/"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2.500 9h3v4.500h-3zM6.500 3h3v10.500h-3zM10.500 6.500h3v7h-3z"/></svg>${NAME}</a>
<nav aria-label="Main">${NAV.map(([p, t]) => `<a href="${p}"${p === page.path || (p !== '/' && page.path.startsWith(p + '/')) ? ' aria-current="page"' : ''}>${t}</a>`).join('')}</nav>
<button id="theme" type="button" aria-describedby="theme-note" hidden><svg class="sun" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4.5"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.900 4.900l2.100 2.100M17 17l2.100 2.100M4.900 19.100l2.100-2.100M17 7l2.100-2.100"/></svg><svg class="moon" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.500A8.500 8.500 0 0 1 9.500 4a8.500 8.500 0 1 0 10.500 10.500z"/></svg></button><span id="theme-note">Saves your choice on this device</span>
</div></header>
<main id="main" class="wrap">
${crumbs.length ? `<nav class="crumbs" aria-label="Breadcrumb"><a href="/">Leaderboard</a>${crumbs.map(([n, p], i) => ` › ${i === crumbs.length - 1 ? `<span>${esc(n)}</span>` : `<a href="${p}">${esc(n)}</a>`}`).join('')}</nav>` : ''}
<h1>${esc(page.h1)}</h1>
${page.lead ? `<p class="lead">${page.lead}</p>` : ''}
${page.body}
</main>
<footer><div class="wrap">
<p>Updated ${day(ctx.data.generated)}. Data from <a href="https://epoch.ai/benchmarks" rel="noopener">Epoch AI</a> and <a href="https://huggingface.co/datasets/lmarena-ai/leaderboard-dataset" rel="noopener">Arena</a> (both <a href="https://creativecommons.org/licenses/by/4.0/" rel="noopener">CC BY 4.0</a>, rescaled and merged here), <a href="https://livebench.ai" rel="noopener">LiveBench</a>, <a href="https://matharena.ai" rel="noopener">MathArena</a>, <a href="https://artificialanalysis.ai" rel="noopener">Artificial Analysis</a>, <a href="https://www.designarena.ai" rel="noopener">Design Arena</a> and <a href="https://openrouter.ai" rel="noopener">OpenRouter</a>. Not affiliated with any of them.</p>
<p>${ctx.hasNew ? '<a href="/best/new">New models</a> · ' : ''}<a href="/companies">Companies</a> · <a href="/benchmarks">Benchmarks</a> · <a href="/how-it-works">How it works</a> · <a href="/how-it-works#download">Download</a> · <a href="/privacy">Privacy policy</a></p>${ctx.credit ? `
<p>Made by ${link(ctx.credit.name, ctx.credit.url)}</p>` : ''}
</div></footer>
${ctx.stats ? `<script src="/_p/script.js"${page.path === '/404' ? ' data-404' : ''} defer></script>
` : ''}</body>
</html>
`;
}
