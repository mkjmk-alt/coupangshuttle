import assert from 'node:assert/strict';
import test from 'node:test';
import { planRestore } from '../app/editor/restoreHistory.ts';

const target = { fc: 'CAL1', shift: '23', route: '23노선' };
const night = { fc: 'CAL1', shift: '심야조', route: '심야' };
const stop = (Order, Name, Time, { fc, route, shift } = target) => ({
  'Center (EN)': fc, Shift: shift, 'Route Name': route, Order, Type: 'Stop', Time, Name,
  Address: '', Latitude: '', Longitude: '', Remarks: '', 'Image URL': '',
});
const first = stop(1, '1', '11:23');
const firstNow = stop(1, '1', '12:34');
const before = [first, stop(2, '1', '12:34'), stop(3, '12', '21:34'), stop(4, '1', '23:41')];
const current = [firstNow, stop(2, '12', '21:34'), stop(3, '1', '23:41')];
const data = { CAL1: { shifts: { '23': { '23노선': current }, 심야조: { 심야: [] } } } };
const edit = {
  id: 'edit', action: 'manual_save',
  stats: { routesAdded: 0, routesRemoved: 0, routesChanged: 1, stopsAdded: 2, stopsRemoved: 3, stopsChanged: 1 },
  affectedRoutes: [{ ...target, change: 'changed' }],
  stopChanges: [
    { ...target, change: 'changed', before: first, after: firstNow },
    { ...target, change: 'added', before: null, after: current[1] },
    { ...target, change: 'removed', before: before[1], after: null },
    { ...target, change: 'removed', before: before[2], after: null },
    { ...target, change: 'added', before: null, after: current[2] },
    { ...target, change: 'removed', before: before[3], after: null },
  ],
};
const oldNight = [stop(1, '셔틀', '', night), stop(2, '정류장', '11:11', night)];
const removal = {
  id: 'removal', action: 'manual_save',
  stats: { routesAdded: 0, routesRemoved: 1, routesChanged: 0, stopsAdded: 0, stopsRemoved: 2, stopsChanged: 0 },
  affectedRoutes: [{ ...night, change: 'removed' }],
  stopChanges: oldNight.map(before => ({ ...night, change: 'removed', before, after: null })),
};
const blocked = result => {
  assert.deepEqual(result.patches, []);
  assert.ok(result.reason);
};

test('rebuilds a reordered route with reused positions, repeated names and multiple field changes', () => {
  const result = planRestore(edit, [edit], data, data);
  assert.equal(result.reason, '');
  assert.deepEqual(result.patches, [{ ...target, previousStops: current, stops: before }]);
  result.patches[0].stops[0].Time = '23:45';
  assert.equal(first.Time, '11:23');
  assert.equal(firstNow.Time, '12:34');
});

test('reopens an empty route without inventing a missing timetable or touching another route', () => {
  const result = planRestore(removal, [edit, removal], data, data);
  assert.deepEqual(result.patches, [{ ...night, previousStops: [], stops: oldNight }]);
  assert.equal(data.CAL1.shifts.심야조.심야.length, 0);
});

test('reverses a single coordinate correction and keeps untouched rows and extra fields', () => {
  const corrected = { ...firstNow, Latitude: '37.5', Longitude: '127' };
  const d = structuredClone(data);
  d.CAL1.shifts['23']['23노선'][0] = corrected;
  const correction = {
    ...edit, stats: { ...edit.stats, stopsAdded: 0, stopsRemoved: 0 },
    stopChanges: [{ ...target, change: 'changed', before: firstNow, after: corrected }],
  };
  assert.deepEqual(planRestore(correction, [correction], d, d).patches[0].stops, current);
});

test('blocks an intervening save or a newer incomplete history even if a snapshot matches', () => {
  blocked(planRestore(edit, [{ ...edit, id: 'newer' }, edit], data, data));
  blocked(planRestore(removal, [{ ...edit, affectedRoutes: [] }, removal], data, data));
  blocked(planRestore(edit, [], data, data));
});

test('never overwrites a staged edit or a mismatched current snapshot', () => {
  const d = structuredClone(data);
  d.CAL1.shifts['23']['23노선'][0].Remarks = 'unsaved';
  blocked(planRestore(edit, [edit], d, data));
  blocked(planRestore(edit, [edit], d, d));
  blocked(planRestore(edit, [edit], d, null));
});

test('rejects truncated, ambiguous or mismatched history', () => {
  for (const mutation of [
    e => e.stopChanges.pop(),
    e => { e.stopChanges[1].route = 'other'; },
    e => { e.stopChanges[2].before.Order = 2.5; },
    e => { e.stopChanges[2].before.Shift = 'other'; },
    e => { e.stopChanges[0].before = null; },
    e => { delete e.stopChanges[0].before; },
    e => { e.stopChanges[2].before = e.stopChanges[3].before; },
    e => { e.stopChanges[4].after = e.stopChanges[1].after; },
    e => { e.affectedRoutes.push(e.affectedRoutes[0]); e.stats.routesChanged++; },
    e => { e.action = 'auto_deploy'; },
  ]) {
    const entry = structuredClone(edit);
    mutation(entry);
    blocked(planRestore(entry, [entry], data, data));
  }
});

test('blocks the full multi-route operation if one route has a conflict', () => {
  const entry = {
    ...edit, affectedRoutes: [...edit.affectedRoutes, ...removal.affectedRoutes],
    stopChanges: [...edit.stopChanges, ...removal.stopChanges],
    stats: { ...edit.stats, routesRemoved: 1, stopsRemoved: 5 },
  };
  assert.equal(planRestore(entry, [entry], data, data).patches.length, 2);
  const d = structuredClone(data);
  d.CAL1.shifts.심야조.심야.push(...oldNight);
  blocked(planRestore(entry, [entry], d, d));
});
