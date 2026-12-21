import assert from 'node:assert/strict';
import test from 'node:test';
import { passengerStops, returnTimeIssue } from '../../shared/passengerStops.mjs';

test('a return-only minute sequence retains original values in stop details', () => {
  const rows = ['00:00', '00:01', '00:02', '00:03'].map(Time => ({ Time, Info: '기존 안내' }));
  const displayed = passengerStops('주간숏_(퇴근편도)', rows);
  assert.equal(displayed[3].Time, '');
  assert.equal(displayed[3].timeNeedsCheck, true);
  assert.match(displayed[3].Remarks, /기존 안내/);
  assert.match(displayed[3].Remarks, /센터 공지/);
  assert.match(displayed[3].Remarks, /00:03/);
  assert.equal(rows[3].Time, '00:03');
  assert.equal(rows[3].Remarks, undefined);
});

test('return details show the source time without repeating the same warning', () => {
  const rows = ['00:01', '00:02', '00:03', '00:04'].map(Time => ({
    Time, Remarks: '참고 위치 · 역 대표 위치입니다. 하차 위치와 시각은 센터 공지를 확인해 주세요.',
  }));
  const [first] = passengerStops('주간숏_(퇴근편도)', rows);
  assert.equal(first.Remarks.match(/센터 공지/g).length, 1);
  assert.match(first.Remarks, /원문 시각 00:01/);
});

test('return-only route names can mark a sequence even in a regular shift', () => {
  const route = '미아(연장)_(퇴근편도)';
  const rows = ['00:01', '00:02', '00:03', '00:04', '00:05'].map(Time => ({ Time }));
  assert.equal(returnTimeIssue('오후조', rows, route), 'minute-sequence');
  assert.equal(returnTimeIssue('오후조', rows), null);
  for (const source of [
    passengerStops('오후조', rows, route),
    passengerStops('오후조', rows.map(row => ({ ...row, 'Route Name': route }))),
    passengerStops('오후조', rows.map(row => ({ ...row, route }))),
  ]) {
    assert.equal(source.length, rows.length);
    assert.ok(source.every(stop => stop.timeNeedsCheck && stop.Time === ''));
    assert.match(source[4].Remarks, /원문 시각 00:05/);
  }
  assert.equal(rows[0].Time, '00:01');
});

test('two or more midnight-only return stops are unconfirmed without masking mixed timetables', () => {
  const rows = [{ Time: '00:00' }, { Time: '00:00', Remarks: '정류장 안내' }];
  const shift = '오후조(퇴근만 운행)';
  assert.equal(returnTimeIssue(shift, rows), 'all-midnight');
  const displayed = passengerStops(shift, rows);
  assert.ok(displayed.every(stop => stop.timeNeedsCheck && stop.Time === ''));
  assert.match(displayed[1].Remarks, /정류장 안내.*원문 시각 00:00/);
  assert.doesNotMatch(displayed[1].Remarks, /1분 간격/);
  assert.equal(rows[1].Time, '00:00');
  assert.equal(passengerStops('야간조', rows), rows);
  for (const list of [rows.slice(0, 1), [...rows, { Time: '00:05' }], [...rows, { Time: '12:10' }],
    [{ Time: '00:01' }, { Time: '00:01' }]]) {
    assert.equal(passengerStops(shift, list), list);
  }
});

test('ordinary departures around midnight are never hidden by the return-only rule', () => {
  const rows = ['00:01', '00:02', '00:03', '00:04'].map(Time => ({ Time }));
  for (const shift of ['주간조', '야간조', '오후조_(심야숏퇴근시함께이용)']) {
    assert.equal(passengerStops(shift, rows), rows);
  }
  for (const list of [[], rows.slice(0, 2), rows.slice(1), [...rows, { Time: '00:25' }],
    [...rows, { Time: '' }], [{Time:'23:59'}, ...rows]]) {
    assert.equal(passengerStops('오후조(퇴근만운행)', list), list);
  }
});
