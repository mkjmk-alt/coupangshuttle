import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makePin, parsePin, resolvePin, samePin } from '../utils/pinnedStop.ts';

const stop = {
  fcCode: 'ANS4', shift: '주간조', route: '군자', Name: ' 군자역  6번 출구 ', Address: '서울 광진구 ',
  Time: '07:00', Latitude: 37.55, Longitude: 127.07,
};
const pin = { center: 'ANS4', shift: '주간조', route: '군자', name: '군자역 6번 출구', address: '서울 광진구' };
const card = (...stops) => ({ shifts: { 주간조: { 군자: stops } } });

test('only local boarding identifiers round-trip, without coordinates or a cached departure', () => {
  assert.deepEqual(makePin(stop), pin);
  assert.deepEqual(parsePin(JSON.stringify({ ...pin, Latitude: 12, Time: '08:30' })), pin);
  for (const raw of [null, 'bad JSON', '[]', '{}', 'null',
    ...[{ center: [] }, { route: '' }, { name: ' ' }, { address: 3 }].map(bad => JSON.stringify({ ...pin, ...bad }))]) {
    assert.equal(parsePin(raw), null);
  }
  assert.ok(samePin(pin, makePin(stop)));
  for (const key of Object.keys(pin)) assert.equal(samePin(pin, { ...pin, [key]: '다른 값' }), false);
});

test('a new timetable updates the time and position, independent of stop order or spacing', () => {
  const changed = { ...stop, Name: pin.name, Address: pin.address, Time: '07:09', Latitude: 37.52 };
  const result = resolvePin(pin, card({ ...stop, Address: '반대편' }, changed));
  assert.equal(result.Time, '07:09');
  assert.equal(result.Latitude, 37.52);
  assert.equal(result.fcCode, 'ANS4');
  assert.equal(result.route, '군자');
  assert.equal(resolvePin(pin, card(stop)).Time, '07:00');
});

test('no silent substitution for a removed, moved, renamed or ambiguous boarding point', () => {
  for (const center of [undefined, {}, card(), card(null), { ...card(stop), code: 'ANS9' },
    card({ ...stop, Address: '길 건너' }), card({ ...stop, Name: '이전' }),
    card(stop, { ...stop, Time: '07:30' }), { shifts: { 오후조: { 군자: [stop] } } },
    { shifts: { 주간조: { 노원: [stop] } } }, { shifts: { 주간조: { 군자: null } } }]) {
    assert.equal(resolvePin(pin, center), null);
  }
});

test('hide the pin for unchecked times, arrivals, return-only trips and suspended service', () => {
  for (const invalid of [{ Name: '도착:센터' }, { Name: '경유:역' }, { Name: '' }, { Time: '25:10' },
    { shift: '퇴근편도' }, { route: '군자_(1/1부터미운행)' }, { route: '군자_(운행예정)' },
    { timeNeedsCheck: true }, { Remarks: '시각 확인 필요' }, { Remarks: '위치 확인 필요' }]) {
    assert.equal(makePin({ ...stop, ...invalid }), null);
  }
  assert.equal(resolvePin(pin, card({ ...stop, Time: '' })), null);
  assert.equal(resolvePin(pin, card({ ...stop, Remarks: '운행 확인 필요' })), null);
});

test('every eligible stop in this build resolves to the same place and time, unless ambiguous', () => {
  const cards = JSON.parse(readFileSync('public/data/shuttle_data.json', 'utf8'));
  let checked = 0;
  for (const [fcCode, center] of Object.entries(cards)) {
    for (const [shift, routes] of Object.entries(center.shifts)) {
      for (const [route, rows] of Object.entries(routes)) {
        for (const row of rows) {
          const key = makePin({ ...row, fcCode, shift, route });
          if (!key) continue;
          const matches = rows.filter(item => item.Name.trim().replace(/\s+/g, ' ') === key.name &&
            (item.Address || '').trim().replace(/\s+/g, ' ') === key.address);
          const found = resolvePin(parsePin(JSON.stringify(key)), center);
          if (matches.length > 1) assert.equal(found, null);
          else {
            assert.equal(found?.Time, row.Time);
            assert.equal(found?.Name, row.Name);
            assert.equal(found?.Address, row.Address);
            checked++;
          }
        }
      }
    }
  }
  assert.ok(checked > 0);
});
