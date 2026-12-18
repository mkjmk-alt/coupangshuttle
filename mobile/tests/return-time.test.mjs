import assert from 'node:assert/strict';
import test from 'node:test';
import { passengerStops } from '../../shared/passengerStops.mjs';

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
