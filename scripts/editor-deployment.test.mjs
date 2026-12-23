import assert from 'node:assert/strict';
import test from 'node:test';
import { deploymentStatus, publishedStatus, validRequestId } from '../utils/editorDeployment.ts';

const id = '2026-12-23T12-00-00-123Z-76543210-1234-4abc-8000-123456789abc';
const other = id.slice(0, -1) + 'd';
const file = 'manual_queue/' + id + '.json';
const marker = '.editor-redeploy.json';
const repo = 'https://api.github.com/repos/mkjmk-alt/coupangshuttle';
const publicMeta = 'https://shuttlemap.pages.dev/data/shuttle_meta.json';
const headers = { Authorization: 'Bearer test-only' };
const queueCommit = '1'.repeat(40);
const head = '2'.repeat(40);
const previousSha = 'a'.repeat(40);
const queued = {
  version: 1, timestamp: '2026-12-23 21:00',
  changes: [{
    fc: 'CAL1', shift: '심야조', route: '서울역 → 센터',
    previousStops: [{ Name: '서울역 1번 출구', Time: '23:15' }],
    stops: [{ Name: '서울역 2번 출구 🚍', Time: '23:22', Address: '서울시 중구' }],
  }],
};
const meta = status => ({ editorReceipts: [{ id: other, status: 'applied' }, ...(status ? [{ id, status }] : [])] });
const result = (conclusion, name = 'Cloudflare Pages: shuttlemap') => ({ name, status: 'completed', conclusion });
const pending = { status: 'in_progress', conclusion: null, name: 'Cloudflare Pages: shuttlemap' };
const status = (retry = false) => deploymentStatus(id, retry, headers);

// Exercise only the fixed GitHub paths and the public metadata file. No network fallback.
function repository(t, state = {}) {
  const writes = [];
  const calls = [];
  const respond = value => typeof value === 'number' ? new Response(null, { status: value }) : Response.json(value);
  const blob = value => respond({
    sha: previousSha,
    content: Buffer.from(JSON.stringify(value) + '\n').toString('base64').match(/.{1,60}/g).join('\n'),
  });
  let heads = 0;
  let metaReads = 0;
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    calls.push(url);
    assert.equal(init.redirect, 'error');
    if (url === publicMeta) {
      assert.equal(new Headers(init.headers).has('Authorization'), false);
      assert.equal(init.cache, 'no-store');
      return respond(state.liveError ?? meta(state.live));
    }
    assert.ok(url.startsWith(repo + '/'), url);
    assert.equal(new Headers(init.headers).get('Authorization'), headers.Authorization);
    const path = url.slice(repo.length);
    if (init.method === 'PUT') {
      const body = JSON.parse(init.body);
      assert.equal(body.branch, 'main');
      writes.push({ path, sha: body.sha, data: JSON.parse(Buffer.from(body.content, 'base64').toString('utf8')) });
      return respond(state.writeError ?? {});
    }
    assert.equal(init.cache, 'no-store');
    if (path === '/contents/public/data/shuttle_meta.json?ref=main') return blob(meta(metaReads++ ? state.receiptAfterRead ?? state.receipt : state.receipt));
    if (path === '/contents/' + file + '?ref=main') return state.fileError ? respond(state.fileError) : state.absent ? respond(404) : blob(state.payload ?? queued);
    if (path === '/contents/' + marker + '?ref=main') return state.existingMarker ? blob({ id: other }) : respond(404);
    if (path.startsWith('/commits?')) {
      const query = new URL(url).searchParams;
      assert.equal(query.get('sha'), 'main');
      const filtered = query.has('path');
      if (filtered) assert.equal(query.get('path'), file);
      const sha = filtered ? queueCommit : ++heads > 1 && state.moved ? '3'.repeat(40) : head;
      const date = new Date(Date.now() - (state.minutes ?? 1) * 60000).toISOString();
      return respond([{ sha, commit: { committer: { date } } }]);
    }
    if (path.startsWith('/actions/workflows/apply-manual-editor-save.yml/runs?')) {
      assert.equal(new URL(url).searchParams.get('head_sha'), queueCommit);
      return respond(state.permission ?? { workflow_runs: state.run ? [state.run] : [] });
    }
    if (path === '/commits/' + head + '/check-runs') return respond(state.permission ?? { check_runs: state.checks ?? [] });
    assert.fail('Unexpected repository request: ' + path);
  });
  return { calls, writes };
}

test('rejects invalid request IDs before building a file path or making a request', async t => {
  const { calls } = repository(t);
  assert.equal(validRequestId(id), true);
  for (const bad of [undefined, null, 12, '', '../' + id, id + '.json', id + '?ref=other', id + '/x', id.slice(1)]) {
    assert.equal(validRequestId(bad), false);
    await assert.rejects(deploymentStatus(bad, true, headers));
  }
  assert.deepEqual(calls, []);
});

test('only a matching published receipt proves the change is live', () => {
  assert.equal(publishedStatus({}, id), null);
  assert.equal(publishedStatus(meta(), id), null);
  assert.equal(publishedStatus(meta('unrecognized'), id), null);
  assert.equal(publishedStatus(meta('applied'), id).phase, 'live');
  assert.equal(publishedStatus(meta('unchanged'), id).phase, 'live');
  assert.equal(publishedStatus(meta('conflict'), id).phase, 'conflict');
});

test('an accepted queue moves to applying, then waits for public data even after a successful build', async t => {
  const state = {};
  const { writes } = repository(t, state);
  assert.equal((await status()).phase, 'queued');
  state.run = pending;
  assert.equal((await status()).phase, 'applying');
  state.run = result('success');
  assert.equal((await status()).phase, 'queued');
  state.receipt = 'applied';
  state.checks = [result('success')];
  assert.equal((await status(true)).phase, 'deploying');
  state.receipt = 'unchanged';
  assert.equal((await status()).phase, 'deploying');
  assert.deepEqual(writes, []);
});

test('failed application retries the original queue file and preserves Korean stop data and prior values', async t => {
  const original = structuredClone(queued);
  original.changes[0].stops[0].Remarks = '서울역 🚍'.repeat(3000); // Spans the base64 encoder's chunk boundary.
  const { writes } = repository(t, { run: result('failure'), payload: original });
  const failed = await status();
  assert.equal(failed.phase, 'failed');
  assert.equal(failed.retry, 'apply');
  assert.deepEqual(writes, []);
  assert.equal((await status(true)).phase, 'queued');
  assert.equal(writes.length, 1);
  const [{ path, sha, data }] = writes;
  assert.equal(path, '/contents/' + file);
  assert.equal(sha, previousSha);
  const { retryAt, ...payload } = data;
  assert.ok(Number.isFinite(Date.parse(retryAt)));
  assert.deepEqual(payload, original);
});

test('a malformed queue payload cannot trigger a write, even after an application failure', async t => {
  const { writes } = repository(t, { run: result('failure'), payload: { changes: 'invalid' } });
  await assert.rejects(status(true), /변경 내역/);
  assert.deepEqual(writes, []);
});

test('a nonterminal check cannot trigger deployment retry even with a stale failure conclusion', async t => {
  const checks = [{ ...result('failure'), status: 'in_progress' }];
  const { writes } = repository(t, { receipt: 'applied', checks });
  assert.equal((await status(true)).phase, 'deploying');
  assert.deepEqual(writes, []);
});

test('only a failed production build triggers the marker, never another route submission', async t => {
  const state = { receipt: 'applied', checks: [result('failure', 'Cloudflare Pages: coupangshuttle'), pending] };
  const { writes } = repository(t, state);
  assert.equal((await status(true)).phase, 'deploying');
  state.checks = [result('failure', 'Cloudflare Pages: shuttlemap-preview')];
  assert.equal((await status(true)).phase, 'deploying');
  state.checks = [result('success', 'Cloudflare Pages: coupangshuttle'), result('timed_out')];
  const failed = await status();
  assert.equal(failed.phase, 'failed');
  assert.equal(failed.retry, 'deploy');
  assert.deepEqual(writes, []);
  for (const existingMarker of [false, true]) {
    state.existingMarker = existingMarker;
    assert.equal((await status(true)).phase, 'deploying');
    assert.equal(writes.length, 1);
    const write = writes.pop();
    assert.equal(write.path, '/contents/' + marker);
    assert.equal(write.sha, existingMarker ? previousSha : undefined);
    assert.equal(write.data.id, id);
    assert.equal(write.data.changes, undefined);
  }
});

test('retry checks the production site first and does nothing once published or conflicted', async t => {
  const state = { run: result('failure') };
  const { calls, writes } = repository(t, state);
  for (const live of ['applied', 'unchanged', 'conflict']) {
    state.live = live;
    assert.equal((await status(true)).phase, live === 'conflict' ? 'conflict' : 'live');
  }
  state.liveError = 503;
  await assert.rejects(status(true));
  assert.ok(calls.every(url => url === publicMeta));
  assert.deepEqual(writes, []);
});

test('an application conflict or an expired receipt cannot be replayed', async t => {
  const state = { receipt: 'conflict', run: result('failure') };
  const { writes } = repository(t, state);
  const conflict = await status(true);
  assert.equal(conflict.phase, 'conflict');
  assert.equal(conflict.retry, undefined);
  state.receipt = undefined;
  state.absent = true;
  assert.equal((await status(true)).phase, 'unknown');
  assert.deepEqual(writes, []);
});

test('missing Actions and Checks permissions leave the request waiting without implying failure or success', async t => {
  const state = {};
  const { writes } = repository(t, state);
  for (const permission of [403, 404]) {
    state.permission = permission;
    state.receipt = undefined;
    assert.equal((await status(true)).phase, 'queued');
    state.receipt = 'applied';
    assert.equal((await status(true)).phase, 'deploying');
  }
  assert.deepEqual(writes, []);
});

test('after ten minutes a still-running job is delayed, with no duplicate work', async t => {
  const state = { minutes: 11, run: pending, checks: [pending] };
  const { writes } = repository(t, state);
  for (const receipt of [undefined, 'applied']) {
    state.receipt = receipt;
    const delayed = await status(true);
    assert.equal(delayed.phase, 'delayed');
    assert.equal(delayed.retry, undefined);
  }
  assert.deepEqual(writes, []);
});

test('changed main head or stale queue SHA blocks a concurrent retry', async t => {
  const state = { receipt: 'applied', moved: true, checks: [result('failure')] };
  const { writes } = repository(t, state);
  await assert.rejects(status(true), /다른 배포/);
  assert.deepEqual(writes, []);
  state.receipt = undefined;
  state.run = result('cancelled');
  state.writeError = 409;
  await assert.rejects(status(true), /다른 처리/);
  assert.equal(writes.length, 1);
  assert.equal(writes[0].sha, previousSha);
});

test('applying the edit in the middle of a poll does not strand a request', async t => {
  const { writes } = repository(t, { absent: true, receiptAfterRead: 'applied' });
  assert.equal((await status()).phase, 'deploying');
  assert.deepEqual(writes, []);
});

test('contents permission errors cannot masquerade as a missing request', async t => {
  const { writes } = repository(t, { fileError: 403 });
  await assert.rejects(status(), /403/);
  assert.deepEqual(writes, []);
});

test('a delayed but queued build cannot be restarted', async t => {
  const { writes } = repository(t, { minutes: 12, run: {status: 'queued', conclusion: null} });
  const delayed = await status(true);
  assert.equal(delayed.phase, 'delayed');
  assert.equal(delayed.retry, undefined);
  assert.deepEqual(writes, []);
});
