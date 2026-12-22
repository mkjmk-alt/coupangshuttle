import test from 'node:test';
import assert from 'node:assert/strict';
import { buildWebUrl, resolveShuttleUrls } from '../src/services/shuttleLinks.mjs';

test('sharing uses the new Pages site by default and respects a separate web address', () => {
  assert.deepEqual(resolveShuttleUrls(), { data: 'https://shuttlemap.pages.dev', web: 'https://shuttlemap.pages.dev' });
  assert.deepEqual(resolveShuttleUrls(' https://data.example.org/ ', '  '),
    { data: 'https://data.example.org', web: 'https://data.example.org' });
  const urls = resolveShuttleUrls('https://data.example.org/', 'https://web.example.org/');
  assert.equal(urls.data, 'https://data.example.org');
  const link = new URL(buildWebUrl(urls.web, { centerCode: 'ANS8', shift: '주간조', route: '평택/안성공도' }));
  assert.equal(link.origin, 'https://web.example.org');
  assert.equal(link.searchParams.get('route'), '평택/안성공도');
});

test('shares a center and explicitly retains the all-shifts and all-routes selections', () => {
  const baseUrl = resolveShuttleUrls().web;
  const centerCode = 'SEOUL_1';
  for (const [shift, route, expectedShift, expectedRoute] of [
    ['', '', 'all', 'all'],
    ['주간', '', '주간', 'all'],
    ['', '강남 & 역삼', 'all', '강남 & 역삼'],
  ]) {
    const result = new URL(buildWebUrl(baseUrl, { centerCode, shift, route }));
    assert.equal(result.origin, 'https://shuttlemap.pages.dev');
    assert.equal(result.pathname, '/stops');
    assert.equal(result.searchParams.get('center'), centerCode);
    assert.equal(result.searchParams.get('shift'), expectedShift);
    assert.equal(result.searchParams.get('route'), expectedRoute);
  }
});
