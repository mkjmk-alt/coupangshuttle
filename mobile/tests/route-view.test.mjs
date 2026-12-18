import test from 'node:test';
import assert from 'node:assert/strict';
import { displayName, matches, mapFitPadding, timetableSwipe, clusterStops, locationFailureMessage, stopNotice } from '../src/services/routeView.mjs';

test('center labels strip only matching codes and searches accept spaced or reordered terms', () => {
  assert.equal(displayName('경기광주5센터 (KKW5)', 'kkw5'), '경기광주5센터');
  assert.equal(displayName('부천2센터 (퇴근)', 'BUC2'), '부천2센터 (퇴근)');
  assert.equal(matches('ans4 안성 4', '안성4센터', 'ANS4'), true);
  assert.equal(matches('왕십리 267', '왕십리역', '성동구 267-15'), true);
  assert.equal(matches('왕십리 성수', '왕십리역'), false);
});

test('timetable handle ignores tap jitter and opens only on a deliberate upward swipe', () => {
  assert.equal(timetableSwipe(600, 600), null);
  assert.equal(timetableSwipe(600, 581), null);
  assert.equal(timetableSwipe(600, 619), null);
  assert.equal(timetableSwipe(600, 580), true);
  assert.equal(timetableSwipe(600, 620), false);
});

test('overlapping pins group across cell boundaries and split on zoom, even for negative pixels', () => {
  const p = [{ x: -1, y: 40 }, { x: 1, y: 39 }, { x: 51, y: 40 }, { x: 51, y: 40 }];
  assert.deepEqual(clusterStops(p, v => v), [[p[0],p[1]], [p[2],p[3]]]);
  assert.deepEqual(clusterStops(p, v => ({ x: v.x * 40, y: v.y * 40 })), [[p[0]], [p[1]], [p[2],p[3]]]);
  assert.deepEqual(clusterStops([], v => v), []);
});

test('location timeout, permission and service errors suggest different next steps', () => {
  assert.match(locationFailureMessage('OS-PLUG-GLOC-0010'), /초과/);
  assert.equal(locationFailureMessage(3), locationFailureMessage('OS-PLUG-GLOC-0010'));
  assert.match(locationFailureMessage(1), /권한/);
  assert.equal(locationFailureMessage(1), locationFailureMessage('OS-PLUG-GLOC-0003'));
  assert.match(locationFailureMessage('OS-PLUG-GLOC-0007'), /위치 서비스/);
  assert.doesNotMatch(locationFailureMessage(undefined), /권한/);
});

test('full route still fits on short screens after rotation', () => {
  for (const [width, height] of [[320, 421], [390, 650], [576, 112], [700, 186], [844, 239]]) {
    const { top, bottom, left, right } = mapFitPadding(width, height);
    assert.ok(width > left + right);
    assert.ok(height > top + bottom);
    assert.ok(left >= 24 && left <= 42);
    assert.ok(top >= 24 && top <= 42);
    if (height < 250) assert.ok(right >= Math.min(width * 0.49, 410) + 20);
  }
});

test('boarding warnings distinguish planned services, landmarks and unknown services', () => {
  assert.equal(stopNotice({ 'Route Name': '개봉부천_(운행예정)' }), '운행 예정 · 참고 위치');
  assert.equal(stopNotice({ Remarks: '운행 확인 필요 · 노선 미확인' }), '운행 확인 필요');
  assert.equal(stopNotice({ Remarks: '참고 위치 · 다른 노선 기준입니다.' }), '참고 위치');
  assert.equal(stopNotice({ Remarks: '하차 전용', 'Route Name': '수원' }), '');
});
