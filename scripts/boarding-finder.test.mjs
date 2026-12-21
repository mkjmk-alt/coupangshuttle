import { readFileSync } from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createBoardingIndex, findBoardings, prepareBoardingSearch } from '../shared/boardingSearch.mjs';
import { changesForRoute } from '../shared/routeChanges.mjs';
import { exportRoutes, importRoutes } from '../utils/savedTransfer.ts';

const morning = { center: 'TEST1', shift: '주간조', route: '역곡' };
const evening = { ...morning, shift: '오후조' };
const stop = { Name: '소사역 1번 출구', Address: '부천시 소사본동', Time: '6:30', 'Image URL': 'private' };
const cards = { TEST1: { center: { name: '테스트센터' }, shifts: {
  주간조: { 역곡: [stop, { ...stop, Name: '도착:쿠팡 TEST1 센터' }, { ...stop, Name: '경유:쿠팡 TEST2 센터' }],
    '온수_(운행예정)': [stop], '강남_(퇴근편도)': [stop] },
  오후조: { 역곡: [{ ...stop, Time: '17:30' }] },
  '오후조(퇴근만운행)': { 역곡: [stop] },
} } };

test('station and address search across all shifts omits non-boarding records and sorts by time', () => {
  const data = createBoardingIndex(cards, 'now');
  assert.ok(!JSON.stringify(data).includes('private'));
  assert.throws(() => prepareBoardingSearch(data, 'earlier'));
  const index = prepareBoardingSearch(data, 'now');
  assert.equal(findBoardings(index, '역').length, 0);
  assert.deepEqual(findBoardings(index, '소사역1번출구').map(r => r.time), ['06:30', '17:30']);
  assert.equal(findBoardings(index, '소사역 소사본동').length, 2);
  assert.equal(findBoardings(index, '도착').length, 0);
  assert.equal(findBoardings(index, '미운행').length, 0);
});

test('a transfer only exports the three route keys and merges current, unique selections', () => {
  const raw = exportRoutes([{ ...morning, name: 'drop', seenId: 'not exported' }]);
  assert.deepEqual(JSON.parse(raw), [morning]);
  const rows = [morning, evening, null, { ...morning, center: '__proto__' },
    { ...morning, route: 'old' }, { ...evening, name: 'drop' }];
  const result = importRoutes(JSON.stringify(rows), cards, [morning]);
  assert.equal(result.skipped, 5);
  assert.deepEqual(result.pending, [{ ...evening, name: '테스트센터' }]);
  assert.throws(() => importRoutes('{}', cards, []));
  assert.throws(() => importRoutes('not JSON', cards, []));
});

test('route history uses the last checked entry, even for simultaneous edits', () => {
  const row = { fc: morning.center, shift: morning.shift, route: morning.route, previous: '10m앞', current: '10m뒤', time: '07:18' };
  const entries = [
    { id: 'new', timestamp: '2026-12-19 17:21', boardingChanges: [row, { ...row, shift: evening.shift }] },
    { id: 'past', timestamp: '2026-12-19 17:21', timeChanges: [{ ...row, name: '소사역', previous: '06:15', current: '06:30' }] },
  ];
  const seen = last => changesForRoute(entries, morning.center, morning.shift, morning.route, last);
  assert.equal(seen('new').rows.length, 0);
  assert.deepEqual(seen('past').rows.map(x => x.current), ['10m뒤']);
  assert.equal(seen('unknown').known, false);
  assert.equal(seen('unknown').rows.length, 2);
  assert.equal(changesForRoute(entries, morning.center, '', morning.route, 'past').rows.length, 2);
});

test('all search results correspond to active routes in this build', () => {
  const source = JSON.parse(readFileSync('public/data/shuttle_data.json', 'utf8'));
  const index = prepareBoardingSearch(createBoardingIndex(source, 'source'), 'source');
  for (const entry of index) for (const row of entry.departures) {
    assert.ok(source[row.center].shifts[row.shift][row.route].some(stop => stop.Name.trim().replace(/\s+/g, ' ') === entry.name));
  }
  assert.ok(new Set(findBoardings(index, '소사역').map(r => r.center)).size > 1);
});
