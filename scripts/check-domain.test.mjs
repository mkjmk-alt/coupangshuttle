import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { checkDomain, siteOrigin } from './check-domain.mjs';

const url = 'https://shuttle.example.org';
const account = 'pub-1234567890123456';
const pages = ['/', '/guide', '/stops', '/faq', '/contact', '/operations', '/privacy', '/terms', '/updates',
  '/centers', '/centers/A1', '/centers/B2'];
const env = { NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION: 'test-google', NEXT_PUBLIC_NAVER_SITE_VERIFICATION: 'test-naver' };
function fixtures() {
  const files = new Map([
    ['/robots.txt', 'User-agent: *\nAllow: /\nHost: ' + url + '\nSitemap: ' + url + '/sitemap.xml'],
    ['/sitemap.xml', '<urlset>' + pages.map((path) => '<url><loc>' + url + path + '</loc></url>').join('') + '</urlset>'],
    ['/ads.txt', 'google.com, ' + account + ', DIRECT, f08c47fec0942fa0'],
    ['/data/shuttle_index.json', JSON.stringify({ version: 'sample', centers: { A1: {}, B2: {} } })],
    ['/data/shuttle_changelog.json', JSON.stringify({ entries: [{ id: 'log', timestamp: '2026-12-19 17:21' }] })],
    ['/data/boarding.json', JSON.stringify({ version: 'sample', routes: [1], stops: [2] })],
    ['/data/centers/A1.json', JSON.stringify({ code: 'A1', shifts: {} })],
    ['/data/centers/B2.json', JSON.stringify({ code: 'B2', shifts: {} })],
  ]);
  for (const path of pages) {
    const canonical = url + (path === '/' ? '' : path);
    files.set(path, '<html><head><link href="' + canonical + '" rel="canonical" />' +
      '<meta name="google-adsense-account" content="ca-' + account + '"/>' +
      '<meta content="test-google" name="google-site-verification"/>' +
      '<meta name="naver-site-verification" content="test-naver"/></head></html>');
  }
  return files;
}

function live(files, adjust = () => {}) {
  return async (location, options) => {
    assert.equal(options.redirect, 'manual');
    const { origin, pathname } = new URL(location);
    assert.equal(origin, url);
    assert.ok(files.has(pathname));
    const type = pathname.endsWith('.xml') ? 'application/xml' : pathname.endsWith('.json') ? 'application/json'
      : pathname.endsWith('.txt') ? 'text/plain' : 'text/html';
    const response = new Response(files.get(pathname), { headers: { 'Content-Type': type, 'Access-Control-Allow-Origin': '*' } });
    adjust(pathname, options.headers.Origin, response);
    return response;
  };
}

test('only accepts a bare HTTPS origin and does not follow redirects', async () => {
  assert.equal(siteOrigin(url + '/'), url);
  for (const invalid of ['https://user:pwd@sample.test', 'http://example.org', 'https://example.org/stops',
    'https://example.org?key=123', 'https://example.org#section', 'https://example.org/..']) {
    assert.throws(() => siteOrigin(invalid), /HTTPS/);
  }
  await assert.rejects(checkDomain({ url, env, request: async () => new Response(null, { status: 301 }) }), /HTTP 301/);
});

test('checks every sitemap origin and mobile data access without exposing verification values', async () => {
  const files = fixtures();
  const origins = [];
  const result = await checkDomain({ url, env, request: live(files, (path, origin) => {
    if (origin) origins.push(origin);
  }) });
  assert.equal(origins.filter((origin) => origin === 'capacitor://localhost').length, 4);
  assert.equal(origins.filter((origin) => origin === 'https://localhost').length, 4);
  assert.doesNotMatch(result.join(' '), /test-google|test-naver/);
  files.set('/', files.get('/').replace(/<meta[^>]*site-verification[^>]*>/g, ''));
  await checkDomain({ url, env: {}, request: live(files) });
  await assert.rejects(checkDomain({ url, env, request: live(files) }), /google-site-verification/);
});

test('rejects wrong host, stale data, broken canonical, blocked indexing, ads mismatch and missing CORS', async () => {
  for (const [file, before, after, error] of [
    ['/robots.txt', 'Allow: /', 'Disallow: /', /수집/],
    ['/robots.txt', 'Host: ' + url, 'Host: https://old.example.org', /host/],
    ['/robots.txt', '/sitemap.xml', '/old.xml', /sitemap/],
    ['/sitemap.xml', url + '/centers/B2', 'https://old.example.org/centers/B2', /다른 URL/],
    ['/sitemap.xml', '<url><loc>' + url + '/centers/B2</loc></url>', '', /빠졌습니다/],
    ['/ads.txt', account, 'pub-0000000000000000', /ads.txt/],
    ['/data/shuttle_changelog.json', 'timestamp', 'invalid', /변경 이력/],
    ['/data/boarding.json', 'sample', 'stale', /버전/],
    ['/data/centers/A1.json', 'A1', 'B2', /센터 자료/],
    ['/guide', url + '/guide', url + '/', /canonical/],
    ['/guide', '</head>', '<meta name="robots" content="noindex"/></head>', /noindex/],
    ['/', 'test-naver', 'mismatch', /naver-site-verification/],
    ['/centers/A1', account, 'pub-0000000000000000', /게시자/],
  ]) {
    const files = fixtures();
    files.set(file, files.get(file).replace(before, after));
    await assert.rejects(checkDomain({ url, env, request: live(files) }), error, file);
  }
  const request = live(fixtures(), (path, origin, response) => {
    if (path === '/data/boarding.json' && origin === 'https://localhost') response.headers.delete('access-control-allow-origin');
  });
  await assert.rejects(checkDomain({ url, env, request }), /CORS/);
});

test('built mode reads Next prerender artifacts and public files offline, checking all centers', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'shuttle-domain-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const files = fixtures();
  for (const [path, body] of files) {
    const destination = path.startsWith('/data/') || path === '/ads.txt' ? 'public' + path
      : '.next/server/app' + (path === '/' ? '/index' : path) + (pages.includes(path) ? '.html' : '.body');
    const file = join(root, destination);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, body);
  }
  const options = { url, root, env, built: true, request: () => assert.fail('network access') };
  const results = await checkDomain(options);
  assert.match(results.join(' '), /HTML 12개/);
  await rm(join(root, '.next/server/app/centers/B2.html'));
  await assert.rejects(checkDomain(options), /B2.html/);
});
