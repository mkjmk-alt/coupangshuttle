import assert from 'node:assert/strict';
import test from 'node:test';
import { rankRoutes, routeMetrics, routesCsv } from '../utils/routeAnalytics.ts';
import { advanceSearch } from '../utils/searchRecovery.ts';

const row = (kind, key, count, day = '2026-12-23') => ({ day, kind, key, count });
const route = (center, shift, name, count, day) =>
  row('routeRank', JSON.stringify([center, shift, name]), count, day);
const search = (key, count) => row('search', key, count);
const action = (key, count) => row('behavior', key, count);

test('route ranking uses the complete tuple, aggregates over days and re-ranks filtered ties', () => {
  const { routes } = routeMetrics([
    route('ANS4', '주간조', '군자', 2),
    route('ANS4', '주간조', '군자', 3, '2026-12-21'),
    route('ANS4', '오후조', '군자', 2),
    route('ANS4', 'all', '군자', 1),
    route('ANS4', '주간조', '청량리', 1),
    route('ANS8', '주간조', '군자', 5),
    row('traffic', 'direct:route:first', 30),
    row('routeRank', 'broken', 7),
    row('routeRank', '["A","B",null]', 11),
    row('routeRank', '["A","B","C","D"]', 5),
    route('ANS4', '주간조', ' ', 6),
    route('ANS4', '주간조', '군자', -1),
  ]);
  const all = rankRoutes(routes);
  assert.deepEqual(all.map(r => r.rank), [1, 1, 3, 4, 4]);
  assert.equal(all.reduce((total, r) => total + r.count, 0), 14);
  const day = rankRoutes(routes, 'ANS4', '주간조');
  assert.deepEqual(day.map(r => [r.name, r.rank, r.count]), [['군자', 1, 5], ['청량리', 2, 1]]);
  assert.equal(rankRoutes(routes, 'ANS4').length, 4);
  assert.equal(rankRoutes(routes, '', 'all')[0].count, 1);
  assert.equal(rankRoutes(routes, '', '오후조')[0].rank, 1);
  assert.equal(rankRoutes(routes, 'ANS4', '', ' 군 자 ').length, 3);
  assert.deepEqual(rankRoutes(routes, 'ANS9'), []);
});

test('search failure rates use weighted counts, with no estimate for unmeasured searches', () => {
  const { searches, searchTotal } = routeMetrics([
    search('center:hit', 7), search('center:hit', 2), search('center:miss', 1),
    search('route:hit', 9), search('stop:miss', 1), search('other:miss', 12),
    search('center:miss:invalid', 13), search('route:other', 15), search('boarding:hit', 0),
  ]);
  assert.deepEqual(searchTotal, { searches: 20, misses: 2, rate: 0.1 });
  assert.equal(searches.find(r => r.type === 'center').rate, 0.1);
  assert.equal(searches.find(r => r.type === 'route').rate, 0);
  assert.equal(searches.find(r => r.type === 'stop').rate, 1);
  assert.equal(searches.find(r => r.type === 'boarding').rate, null);
  assert.equal(routeMetrics([]).searchTotal.rate, null);
});

test('search recovery groups misses by the first search type and excludes data errors and old rows', () => {
  const { searches, searchTotal, recovery } = routeMetrics([
    search('center:miss', 20), search('route:hit', 10), search('center:started', 5),
    search('center:retried', 4), search('center:recovered', 1), search('center:recovered', 2),
    search('boarding:started', 1), search('boarding:miss', 1), search('boarding:error', 3),
    search('stop:error', 5), search('other:error', 7),
  ]);
  assert.equal(searchTotal.searches, 31);
  assert.deepEqual(recovery, { started: 6, retried: 4, recovered: 3, errors: 8, rate: 0.5 });
  assert.equal(searches.find(s => s.type === 'center').recovery.rate, 0.6);
  assert.equal(searches.find(s => s.type === 'boarding').recovery.rate, 0);
  assert.equal(searches.find(s => s.type === 'stop').recovery.rate, null);
  assert.equal(routeMetrics([search('stop:error', 8)]).searchTotal.rate, null);
  assert.equal(routeMetrics([search('center:miss', 15)]).recovery.rate, null);
  assert.equal(routeMetrics([search('center:started', 2), search('center:recovered', 2)]).recovery.rate, null);
});

const desired = { center: 'ANS4', shift: '주간조', route: '군자' };
function searchSequence() {
  let state = null;
  return (action, now = 10, day = '2026-12-23') => {
    const next = advanceSearch(state, action, now, day);
    state = next.pending;
    assert.doesNotMatch(JSON.stringify(state), /비공개/);
    return next.keys;
  };
}

test('multiple searches in a sequence count once and only an explicitly chosen route can recover', () => {
  const step = searchSequence();
  assert.deepEqual(step({ kind: 'miss', type: 'center' }), ['center:miss', 'center:started']);
  assert.deepEqual(step({ kind: 'error', type: 'boarding' }), ['boarding:error']);
  assert.deepEqual(step({ kind: 'miss', type: 'boarding' }), ['boarding:miss', 'center:retried']);
  assert.deepEqual(step({ kind: 'hit', type: 'boarding', query: '비공개' }), ['boarding:hit']);
  assert.deepEqual(step({ kind: 'open', target: desired }), []);
  assert.deepEqual(step({ kind: 'select', type: 'boarding', target: { ...desired, address: '비공개' } }), []);
  assert.deepEqual(step({ kind: 'open', target: { ...desired, shift: '오후조' } }), []);
  assert.deepEqual(step({ kind: 'open', target: desired }), []);
  assert.deepEqual(step({ kind: 'select', type: 'boarding', target: desired }), []);
  assert.deepEqual(step({ kind: 'open', target: desired }), ['center:recovered']);
  assert.deepEqual(step({ kind: 'open', target: desired }), []);
  assert.deepEqual(step({ kind: 'miss', type: 'route' }), ['route:miss', 'route:started']);
  assert.deepEqual(step({ kind: 'hit', type: 'center' }), ['center:hit', 'route:retried']);
  step({ kind: 'select', type: 'center', target: { center: desired.center } });
  assert.deepEqual(step({ kind: 'open', target: desired }), ['route:recovered']);
});

test('search recovery expires on day changes, timeout, clock rollback and superseded selections', () => {
  for (const [now, day] of [[10 + 30 * 60000], [10, '2026-12-24'], [9], [11]]) {
    const step = searchSequence();
    step({ kind: 'miss', type: 'stop' });
    step({ kind: 'hit', type: 'stop' });
    step({ kind: 'select', type: 'stop', target: desired });
    if (now === 11) step({ kind: 'miss', type: 'route' });
    assert.deepEqual(step({ kind: 'open', target: desired }, now, day), []);
  }
});

test('behavior conversions count visits, not all clicks, and suppress inconsistent rates', () => {
  const { viewed, actions } = routeMetrics([
    action('viewed', 8), action('viewed', 2), action('saved', 4), action('save', 22),
    action('directed', 11), action('directions', 14), action('share', 2),
    action('unknown', 100), row('view', 'first', 40),
  ]);
  assert.equal(viewed, 10);
  assert.deepEqual(actions.map(({ visits, count, rate }) => [visits, count, rate]),
    [[4, 22, 0.4], [11, 14, null], [0, 2, 0]]);
  assert.ok(routeMetrics([action('save', 4)]).actions.every(a => a.rate === null));
});

test('CSV exports all matching rows, labels the period and protects spreadsheets and quoted fields', () => {
  const { routes } = routeMetrics([
    route('ANS4', 'all', ' =1+1,"강남"\n2', 5), route('ANS4', '오후조', '＋1', 4),
    route('ANS4', '심야조', '@SUM(A1)', 3), route('ANS5', '주간조', '제외', 1),
  ]);
  const csv = routesCsv(rankRoutes(routes, 'ANS4'), '2026-12-01', '2026-12-23', () => '-센터');
  assert.ok(csv.startsWith('\uFEFF'));
  assert.match(csv, /2026-12-01.*2026-12-23/);
  assert.match(csv, /"' =1\+1,""강남"" 2"/);
  assert.match(csv, /"'＋1"/);
  assert.match(csv, /"'@SUM/);
  assert.match(csv, /"'-센터"/);
  assert.doesNotMatch(csv, /제외/);
  assert.equal(csv.split('\r\n').length, 4);
});
