import assert from 'node:assert/strict';
import test from 'node:test';
import { passengerStops, returnTimeIssue, passengerStopName, passengerNote } from '../../shared/passengerStops.mjs';
import { directionTarget } from '../../shared/directions.mjs';

test('placeholder speed diagnostics retain map caution and source notes', () => {
  const rows = [
    '안내판 앞, 현실 불가능한 속도 (시속 200km/h 예상)',
    '동일 시간대 위치 차이 (2.35km), 동문',
    '참고 위치 · 건너편, 동일 시간대 위치 차이 (1km)',
  ].map(Remarks => ({ Remarks, Time: '00:00', Latitude: 37.2, Longitude: 127.1 }));
  const displayed = passengerStops('퇴근편도', rows);
  for (const [index, word] of ['안내판 앞', '동문', '건너편'].entries()) {
    const note = passengerNote(displayed[index]);
    assert.ok(note.includes(word) && note.includes('원문 시각 00:00'));
    assert.equal(note.match(/참고 위치/g).length, 1);
    assert.doesNotMatch(note, /현실 불가능|동일 시간대/);
    assert.equal(directionTarget(displayed[index]).point, null);
  }
  assert.match(rows[0].Remarks, /200km/);
  assert.equal(passengerStops('주간조', rows), rows);
});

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

test('planned return-only minute rows do not become confirmed departures', () => {
  const shift = '주간숏_(퇴근편도)';
  const route = '부평_(운행예정)';
  const rows = ['12:50', '12:51', '12:52', '12:53'].map((Time, i) => ({
    Time, Name: i ? '하차 지점' : '도착:쿠팡 INC51,52 센터',
    Latitude: 37.5 + i * 0.02, Longitude: 126.7, 'Route Name': route,
  }));
  const shown = passengerStops(shift, rows);
  assert.ok(shown.every(s => s.timeNeedsCheck && !s.Time && !s.sourceDeparture));
  assert.match(shown[0].Remarks, /원문 시각 12:50/);
  assert.equal(rows[1].Time, '12:51');
  assert.equal(returnTimeIssue(shift, rows, '부평'), null);
  assert.equal(returnTimeIssue('출근조', rows, route), null);
  assert.equal(returnTimeIssue(shift, rows.map((s, i) => ({ ...s, Latitude: 37.5 + i * 0.001 }))), null);
  assert.equal(returnTimeIssue(shift, [...rows.slice(0, 3), { ...rows[3], Time: '13:10' }]), null);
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

test('a center departure on a distant one-minute return run is reference-only', () => {
  const shift = '오후조(퇴근만운행)';
  const rows = ['05:20', '05:21', '05:22', '05:23'].map((Time, i) => ({
    Name: i ? '정류장' + i : '도착:쿠팡 ANS8 센터', Time, Longitude: '127', Latitude: i ? '37.4' : '37',
  }));
  const before = structuredClone(rows);
  assert.equal(returnTimeIssue(shift, rows), 'distant-sequence');
  const stops = passengerStops(shift, rows);
  assert.ok(stops.every(s => s.Time === '' && s.timeNeedsCheck));
  assert.equal(stops[0].sourceDeparture, '05:20');
  assert.equal(passengerStopName(stops[0]), '쿠팡 ANS8 센터');
  assert.equal(passengerStopName(rows[0]), rows[0].Name);
  assert.doesNotMatch(passengerNote(stops[0]), /05:20/);
  assert.match(passengerNote(stops[0]), /센터 공지/);
  assert.match(stops[0].Remarks, /센터 출발 원문 05:20/);
  assert.match(stops[0].Remarks, /센터 공지/);
  assert.ok(stops.slice(1).every(s => !s.sourceDeparture));
  assert.match(stops[1].Remarks, /원문 시각 05:21/);
  assert.deepEqual(rows, before);
  assert.equal(passengerStops('출근조', rows), rows);
  for (const real of [
    rows.slice(0, 3),
    rows.map((stop, i) => ({ ...stop, Time: ['23:50', '00:20', '00:21', '00:22'][i] })),
    rows.map((stop, i) => ({ ...stop, Latitude: 37 + i * 0.001, 'Distance (km)': 80 })),
    rows.map(stop => ({ ...stop, Latitude: '' })),
    rows.map(stop => ({ ...stop, Name: '일반 정류장' })),
  ]) {
    assert.equal(passengerStops(shift, real), real);
  }
});
