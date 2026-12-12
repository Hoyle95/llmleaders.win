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

const NAV = [['/', 'Leaderboard'], ['/best', 'Best for…'], ['/value', 'Value'], ['/compare', 'Compare'], ['/benchmarks', 'Benchmarks'], ['/how-it-works', 'How it works']];

// The logo: a podium with a spark over first place. public/favicon.svg and scripts/og.html use the same drawing.
export const LOGO = `<svg viewBox="0 0 32 32" aria-hidden="true"><defs><linearGradient id="logo" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#4c8dff"/><stop offset=".55" stop-color="#9b86f5"/><stop offset="1" stop-color="#ec6fb0"/></linearGradient></defs><rect width="32" height="32" rx="8" fill="url(#logo)"/><rect x="5.800" y="18" width="5.600" height="8.500" rx="1.200" fill="#fff" fill-opacity=".74"/><rect x="13.200" y="12.500" width="5.600" height="14" rx="1.200" fill="#fff"/><rect x="20.600" y="20.500" width="5.600" height="6" rx="1.200" fill="#fff" fill-opacity=".52"/><path fill="#fff" d="M16 3.300l1.050 2.450 2.450 1.050-2.450 1.050L16 10.300l-1.050-2.450-2.450-1.050 2.450-1.050z"/></svg>`;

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
<meta name="theme-color" content="#0a0b10">
<meta name="color-scheme" content="dark">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="stylesheet" href="${ctx.asset('/css/style.css')}">
${(page.scripts || []).map(s => `<script src="${ctx.asset(s)}" defer></script>`).join('\n')}
${data.map(ld).join('\n')}
</head>
<body>
<svg class="defs" aria-hidden="true" width="0" height="0"><defs><linearGradient id="lead" gradientUnits="userSpaceOnUse" x1="0" x2="100%" y1="0" y2="0"><stop offset="0"/><stop offset="1"/></linearGradient></defs></svg>
<a class="skip" href="#main">Skip to content</a>
<header class="top"><div class="wrap">
<a class="brand" href="/">${LOGO}<span>LLM <i>Leaders</i></span></a>
<nav aria-label="Main">${NAV.map(([p, t]) => `<a href="${p}"${p === page.path || (p !== '/' && page.path.startsWith(p + '/')) ? ' aria-current="page"' : ''}>${t}</a>`).join('')}</nav>
<div class="tools"><span class="fresh"><i></i>Updated ${day(ctx.data.generated, true)}</span>
<a class="repo" href="https://github.com/Hoyle95/llmleaders.win" rel="noopener" aria-label="Source code on GitHub" title="Source code on GitHub"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z"/></svg></a></div>
</div></header>
<main id="main" class="wrap">
${crumbs.length ? `<nav class="crumbs" aria-label="Breadcrumb"><a href="/">Leaderboard</a>${crumbs.map(([n, p], i) => ` › ${i === crumbs.length - 1 ? `<span>${esc(n)}</span>` : `<a href="${p}">${esc(n)}</a>`}`).join('')}</nav>` : ''}
<h1>${esc(page.h1)}</h1>
${page.lead ? `<p class="lead">${page.lead}</p>` : ''}
${page.body}
</main>
<footer><div class="wrap">
<p>Updated ${day(ctx.data.generated)}. Data from <a href="https://epoch.ai/benchmarks" rel="noopener">Epoch AI</a> and <a href="https://huggingface.co/datasets/lmarena-ai/leaderboard-dataset" rel="noopener">Arena</a> (both <a href="https://creativecommons.org/licenses/by/4.0/" rel="noopener">CC BY 4.0</a>, rescaled and merged here), <a href="https://www.vals.ai/benchmarks" rel="noopener">Vals AI</a>, <a href="https://livebench.ai" rel="noopener">LiveBench</a>, <a href="https://matharena.ai" rel="noopener">MathArena</a>, <a href="https://artificialanalysis.ai" rel="noopener">Artificial Analysis</a>, <a href="https://www.designarena.ai" rel="noopener">Design Arena</a> and <a href="https://openrouter.ai" rel="noopener">OpenRouter</a>. Not affiliated with any of them.</p>
<p>${ctx.hasNew ? '<a href="/best/new">New models</a> · ' : ''}<a href="/companies">Companies</a> · <a href="/benchmarks">Benchmarks</a> · <a href="/how-it-works">How it works</a> · <a href="/how-it-works#download">Download</a> · <a href="https://github.com/Hoyle95/llmleaders.win" rel="noopener">Source code</a> · <a href="/privacy">Privacy policy</a></p>${ctx.credit ? `
<p>Made by ${link(ctx.credit.name, ctx.credit.url)}</p>` : ''}
</div></footer>
${ctx.stats ? `<script src="/_p/script.js"${page.path === '/404' ? ' data-404' : ''} defer></script>
` : ''}</body>
</html>
`;
}
