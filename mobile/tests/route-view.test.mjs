import test from 'node:test';
import assert from 'node:assert/strict';
import { displayName, matches, canZoomToBoarding, canCompareBoarding, clusterStops, locationFailureMessage } from '../src/services/routeView.mjs';

test('center labels strip only matching codes and searches accept spaced or reordered terms', () => {
  assert.equal(displayName('경기광주5센터 (KKW5)', 'kkw5'), '경기광주5센터');
  assert.equal(displayName('부천2센터 (퇴근)', 'BUC2'), '부천2센터 (퇴근)');
  assert.equal(matches('ans4 안성 4', '안성4센터', 'ANS4'), true);
  assert.equal(matches('왕십리 267', '왕십리역', '성동구 267-15'), true);
  assert.equal(matches('왕십리 성수', '왕십리역'), false);
});

test('boarding zoom excludes only a clearly marked final destination', () => {
  const stops = ['왕십리역', '성수역', '도착: 쿠팡 ANS4'].map(Name => ({ Name }));
  assert.equal(canZoomToBoarding(stops), true);
  assert.equal(canZoomToBoarding(stops.slice(0, 2)), false);
  assert.equal(canZoomToBoarding(stops.reverse()), false);
});

test('overlapping pins group across cell boundaries and split on zoom, even for negative pixels', () => {
  const p = [{ x: -1, y: 40 }, { x: 1, y: 39 }, { x: 51, y: 40 }, { x: 51, y: 40 }];
  assert.deepEqual(clusterStops(p, v => v), [[p[0],p[1]], [p[2],p[3]]]);
  assert.deepEqual(clusterStops(p, v => ({ x: v.x * 40, y: v.y * 40 })), [[p[0]], [p[1]], [p[2],p[3]]]);
  assert.deepEqual(clusterStops([], v => v), []);
});

test('comparison fits boarding areas only when each route has a distinct final stop', () => {
  const rows = ['A', 'B'].flatMap(id => ['첫차', '다음', '도착: 센터'].map((Name, index) => ({
    Name, Order: index + 1, compare: { id }, Shift: '주간',
  }))).reverse();
  const originalOrder = rows.map(stop => stop.Name);
  assert.equal(canCompareBoarding(rows), true);
  assert.deepEqual(rows.map(stop => stop.Name), originalOrder);
  assert.equal(canCompareBoarding(rows.slice(1)), false);
  assert.equal(canCompareBoarding([{ Name: '일반 정류장' }]), false);
});

test('location timeout, permission and service errors suggest different next steps', () => {
  assert.match(locationFailureMessage('OS-PLUG-GLOC-0010'), /초과/);
  assert.equal(locationFailureMessage(3), locationFailureMessage('OS-PLUG-GLOC-0010'));
  assert.match(locationFailureMessage(1), /권한/);
  assert.equal(locationFailureMessage(1), locationFailureMessage('OS-PLUG-GLOC-0003'));
  assert.match(locationFailureMessage('OS-PLUG-GLOC-0007'), /위치 서비스/);
  assert.doesNotMatch(locationFailureMessage(undefined), /권한/);
});
