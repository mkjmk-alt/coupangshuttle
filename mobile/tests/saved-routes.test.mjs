import assert from 'node:assert/strict';
import test from 'node:test';
import * as routes from '../src/services/routeView.mjs';

const valid = {
  id: 'KKW5::주간조::용인', centerCode: 'KKW5', centerName: '경기광주5센터',
  shift: '주간조', route: '용인', savedAt: '2026-12-18T01:00:00Z',
};

test('a renamed route restores the selection and one favorite without overwriting storage', () => {
  const old = { ...valid, centerCode: 'INC51', route: '부평', id: 'INC51::주간조::부평' };
  const current = { ...old, route: '부평_(운행예정)', id: 'INC51::주간조::부평_(운행예정)' };
  const index = { centers: { INC51: { shifts: {
    주간조: { '부평_(운행예정)': [] }, 오후조: { 부평: [] },
  } } } };
  assert.deepEqual(routes.resolveSelection(index, old), current);
  assert.deepEqual(routes.resolveSavedRoutes(index, [old, current, valid]), [current, valid]);
  assert.equal(old.route, '부평');
  assert.equal(routes.resolveSelection(null, old), old);
  const all = { ...old, shift: '' };
  assert.equal(routes.resolveSelection(index, all), all);
});

test('a removed or ambiguous route is left for the user to choose', () => {
  const choice = { centerCode: 'YAN4', shift: '주간조', route: '월곡_(YAN4,5,7 단독운행)' };
  const morning = { '월곡_(YAN4,5,7,8 단독운행)': [] };
  const index = { centers: { YAN4: { shifts: { 주간조: morning } } } };
  assert.equal(routes.resolveSelection(index, choice).route, '월곡_(YAN4,5,7,8 단독운행)');
  morning['월곡_(YAN4,5,7,9 단독운행)'] = [];
  assert.equal(routes.resolveSelection(index, choice), choice);
  const missing = { ...choice, route: '삭제된 노선' };
  assert.equal(routes.resolveSelection(index, missing), missing);
});

test('a broken favorite cannot hide its valid neighbors or duplicate a route', () => {
  const input = [null, valid, { ...valid, route: {} }, { ...valid, centerCode: null },
    { ...valid, id: 'old-key' }, { ...valid, shift: '', id: 'other' }];
  assert.equal(typeof routes.restoreSavedRoutes, 'function');
  const result = routes.restoreSavedRoutes(JSON.stringify(input));
  assert.equal(result.skipped, true);
  assert.deepEqual(result.routes, [valid, { ...valid, shift: '', id: 'KKW5::::용인' }]);
});

test('expanded transfer routes retain the previous shift and exact matches take priority', () => {
  const old = 'YEO3 센터 환승버스_(운행위치확인불가차량)';
  const next = 'YEO3,4 센터 환승버스_(운행위치확인불가차량)';
  const choice = { centerCode: 'YEO3', shift: '오후조', route: old };
  const group = { [next]: [], 'YEO4 센터 환승버스_(운행위치확인불가차량)': [] };
  const index = { centers: { YEO3: { shifts: { 오후조: group } } } };
  assert.equal(routes.resolveSelection(index, choice).route, next);
  group[old] = [];
  assert.equal(routes.resolveSelection(index, choice), choice);
});

test('a missing list is empty but invalid JSON is reported and can be replaced', () => {
  assert.equal(typeof routes.restoreSavedRoutes, 'function');
  assert.deepEqual(routes.restoreSavedRoutes(null), { routes: [], skipped: false });
  for (const record of ['{', '{}', 'null', '[null]']) {
    assert.deepEqual(routes.restoreSavedRoutes(record), { routes: [], skipped: true });
  }
});
