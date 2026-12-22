import test from 'node:test';
import assert from 'node:assert/strict';
import { editorBackend, partnerHostAllowed } from '../utils/siteMigration.ts';
import { legacyRedirect } from './legacy-pages.mjs';

const old = 'https://coupangshuttle.pages.dev';
const site = 'https://shuttlemap.pages.dev';

test('old public links retain their path and query, without redirecting transfer, app data or API calls', () => {
  for (const path of ['/', '/stops?center=ANS4&route=%EB%85%B8%EC%9B%90', '/centers/ANS8', '/guide', '/editor']) {
    const response = legacyRedirect(new Request(old + path));
    assert.equal(response.status, 307);
    assert.equal(response.headers.get('location'), site + path);
    assert.equal(legacyRedirect(new Request(site + path)), undefined);
  }
  for (const path of ['/?transfer=1', '/api/save-data', '/api/insights', '/data/shuttle_index.json',
    '/data/shuttle_changelog.json', '/data/centers/ANS4.json', '/_next/static/test.js', '/alerts/notify.js']) {
    assert.equal(legacyRedirect(new Request(old + path)), undefined);
  }
  assert.equal(legacyRedirect(new Request(old, {method:'POST'})), undefined);
});

test('affiliate links appear only on the explicitly configured production host', () => {
  const host = 'shuttlemap.pages.dev';
  assert.equal(partnerHostAllowed(site, host, 'production'), true);
  for (const url of [old, 'https://test.shuttlemap.pages.dev', 'https://shuttlemap.pages.dev.example.com']) {
    assert.equal(partnerHostAllowed(url, host, 'production'), false);
  }
  assert.equal(partnerHostAllowed(old, new URL(old).host, 'production'), false);
  assert.equal(partnerHostAllowed(site, undefined, 'production'), false);
});

test('admin bridge uses only the fixed origin and never passes cookies or follows redirects', async t => {
  const previous = process.env;
  process.env = { ...previous, SHUTTLE_EDITOR_BACKEND: old, EDITOR_KEY: '' };
  t.after(() => { process.env = previous; });
  const path = '/api/save-data';
  const request = (base = site) => new Request(base + path, {
    method: 'POST', headers:{ cookie: 'test=private', 'x-editor-key':'test-only' },body:'{"type":"verify"}'
  });
  const mock = t.mock.method(globalThis, 'fetch', async (url, init) => {
    assert.equal(url.href, old + path);
    assert.equal(init.redirect, 'manual');
    assert.equal(init.headers.cookie, undefined);
    assert.equal(init.headers['x-editor-key'], 'test-only');
    assert.equal(new TextDecoder().decode(init.body), '{"type":"verify"}');
    return Response.json({success:false},{status:401});
  });
  assert.equal((await editorBackend(request(old), path)).status, 503);
  assert.equal((await editorBackend(request(), '/api/skipped-errors')).status, 503);
  assert.equal(mock.mock.callCount(), 0);
  assert.equal((await editorBackend(request(), path)).status, 401);
  mock.mock.mockImplementation(async () => Response.redirect('https://example.org'));
  assert.equal((await editorBackend(request(), path)).status, 503);
  process.env.EDITOR_KEY='local';
  assert.equal(await editorBackend(request(), path), null);
});
