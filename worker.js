// The site is static files. This script does one more thing: at 05:30 UTC it starts the daily update on
// GitHub, because GitHub's own schedule has been starting it 8 to 9 hours late. The GitHub schedule stays
// as a backup and stops at once if the update is already live.
//
// Needs two secrets, set in Cloudflare and never in this repo: GITHUB_REPO ("owner/name") and
// GITHUB_TOKEN (a fine-grained token for this repository only, with "Actions: read and write").
export default {
  // Files are served without running this. Only requests that match no file get here, and they get the
  // normal 404 page.
  fetch: (request, env) => env.ASSETS.fetch(request),

  async scheduled(event, env) {
    if (!env.GITHUB_REPO || !env.GITHUB_TOKEN) {
      console.log('GITHUB_REPO or GITHUB_TOKEN is not set, so the update was not started.');
      return;
    }
    const res = await fetch(`https://api.github.com/repos/${env.GITHUB_REPO}/actions/workflows/update.yml/dispatches`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${env.GITHUB_TOKEN}`,
        accept: 'application/vnd.github+json',
        'x-github-api-version': '2022-11-28',
        'content-type': 'application/json',
        'user-agent': 'llmrankings-daily',
      },
      body: JSON.stringify({ ref: 'main' }),
    });
    // A thrown error shows the run as failed in the Worker's logs.
    if (res.status !== 204) throw new Error(`GitHub answered ${res.status}: ${(await res.text()).slice(0, 300)}`);
    console.log('Daily update started.');
  },
};
