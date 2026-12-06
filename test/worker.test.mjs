import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../worker.js';

test('the daily trigger asks GitHub to start the update', async t => {
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, init) => { calls.push([url, init]); return new Response(null, { status: 204 }); });
  await worker.scheduled({}, { GITHUB_REPO: 'owner/repo', GITHUB_TOKEN: 'secret' });
  assert.equal(calls.length, 1);
  assert.equal(calls[0][0], 'https://api.github.com/repos/owner/repo/actions/workflows/update.yml/dispatches');
  assert.equal(calls[0][1].headers.authorization, 'Bearer secret');
  assert.deepEqual(JSON.parse(calls[0][1].body), { ref: 'main' });
});

test('a refusal from GitHub shows as a failed run', async t => {
  t.mock.method(globalThis, 'fetch', async () => new Response('Bad credentials', { status: 401 }));
  await assert.rejects(worker.scheduled({}, { GITHUB_REPO: 'owner/repo', GITHUB_TOKEN: 'wrong' }), /401/);
});

test('without the secrets it does nothing', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 204 }));
  await worker.scheduled({}, {});
  assert.equal(fetch.mock.callCount(), 0);
});
