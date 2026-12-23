import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';
import { rankRoutes, routeMetrics } from '../utils/routeAnalytics.ts';

const hooks = registerHooks({
  resolve(specifier, context, next) {
    return next(specifier.startsWith('@/utils/')
      ? new URL('../' + specifier.slice(2) + '.ts', import.meta.url).href
      : specifier, context);
  },
});
const { collectIssues, indexIssues, issueKey } = await import('../app/editor/stopIssues.ts');
hooks.deregister();

const stop = { Name: '역 앞', Time: '08:30', Address: '서울시', Latitude: '37.5', Longitude: '127' };
const missing = { ...stop, Latitude: '' };
const early = { ...missing, Time: '08:00' };
const fixture = {
  ANS4: { shifts: {
    주간조: { 군자: [stop, early], '군자 2': [missing] },
    오후조: { 군자: [{ ...stop, Time: '25:03' }], 노원: [stop] },
  } },
  ANS8: { shifts: { 주간조: { 군자: [missing] } } },
};
const key = (center, shift, name) => issueKey({ center, shift, name });

test('the ranking and quick fix share exact targets, including the all-shift view', () => {
  const groups = indexIssues(collectIssues(fixture));
  const [target] = groups.get(key('ANS4', '주간조', '군자'));
  assert.deepEqual(target.issues, ['time-order', 'missing']);
  assert.equal(target.idx, 1);
  assert.equal(target.previous, stop);
  assert.equal(target.stop, early);
  const combined = groups.get(key('ANS4', 'all', '군자'));
  assert.deepEqual(combined.map(row => [row.fc, row.shift, row.route, row.idx]), [
    ['ANS4', '주간조', '군자', 1],
    ['ANS4', '오후조', '군자', 0],
  ]);
  assert.equal(combined[0], target);
  assert.deepEqual(combined[1].issues, ['time']);
  assert.equal(groups.get(key('ANS8', 'all', '군자')).length, 1);
  assert.equal(groups.get(key('ANS4', 'all', '노원')), undefined);
  assert.equal(groups.get(key('ANS4', '주간조', '군자 ')), undefined);
});

test('filtering ranks keeps popularity order and removes stale rows as unsaved fixes are applied', () => {
  const rank = (shift, name, count) => ({ kind: 'routeRank', key: key('ANS4', shift, name), count });
  const { routes } = routeMetrics([
    rank('주간조', '군자', 3), rank('오후조', '노원', 21),
    rank('주간조', '군자 2', 8), rank('주간조', '옛 노선', 20),
  ]);
  const filtered = data => {
    const groups = indexIssues(collectIssues(data));
    return rankRoutes(routes.filter(route => groups.has(issueKey(route)))).map(r => [r.name, r.rank, r.count]);
  };
  assert.deepEqual(filtered(fixture), [['군자 2', 1, 8], ['군자', 2, 3]]);
  const { shifts } = fixture.ANS4;
  const draft = {
    ...fixture,
    ANS4: { shifts: { ...shifts, 주간조: { ...shifts.주간조, '군자 2': [stop] } } },
  };
  assert.deepEqual(filtered(draft), [['군자', 1, 3]]);
  assert.equal(filtered(fixture).length, 2);
});
