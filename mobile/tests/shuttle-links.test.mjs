import test from 'node:test';
import assert from 'node:assert/strict';

test('shares a center and explicitly retains the all-shifts and all-routes selections', async () => {
  const { buildWebUrl } = await import('../src/services/shuttleLinks.mjs');
  const baseUrl = 'https://example.com';
  const centerCode = 'SEOUL_1';
  for (const [shift, route, expectedShift, expectedRoute] of [
    ['', '', 'all', 'all'],
    ['주간', '', '주간', 'all'],
    ['', '강남 & 역삼', 'all', '강남 & 역삼'],
  ]) {
    const result = new URL(buildWebUrl(baseUrl, { centerCode, shift, route }));
    assert.equal(result.pathname, '/stops');
    assert.equal(result.searchParams.get('center'), centerCode);
    assert.equal(result.searchParams.get('shift'), expectedShift);
    assert.equal(result.searchParams.get('route'), expectedRoute);
  }
});
