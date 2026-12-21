import assert from 'node:assert/strict';
import path from 'node:path';
import { readPublicChangelog, summarizeChangelogPayload } from '../utils/changelogSummary.ts';
import {
  departureDifference, groupTimeChanges, matchesChangeRoute, readChangeFilters, routeChanges, routeTimeChanges,
} from '../utils/timetableChanges.ts';

const fixture = {
  entries: [
    {
      id: 'older',
      timestamp: '2026-07-20 09:00',
      source: 'automatic',
      summary: '센터 1개 변경',
      stats: { centersChanged: 1, routesChanged: 2, stopsChanged: 3 },
      affectedCenters: ['ANS4'],
      stopChanges: [{ before: { Name: 'old' }, after: { Name: 'new', 'Image URL': 'https://example.com/private.png' } }],
    },
    {
      id: 'newer',
      timestamp: '2026-07-25 21:04',
      source: 'manual',
      summary: '노선 2개 · 정류장 2개 변경',
      stats: { centersChanged: 0, routesAdded: 5, routesChanged: 2, routesRemoved: 1, stopsChanged: 2 },
      affectedCenters: ['GYS1'],
      stopChanges: [{ before: { Latitude: '1' }, after: { Latitude: '2' } }],
    },
  ],
};

const publicEntries = summarizeChangelogPayload(fixture);
assert.equal(publicEntries.length, 2);
assert.equal(publicEntries[0].id, 'newer');
assert.equal(publicEntries[0].sourceLabel, '관리자 수정');
assert.equal(publicEntries[0].routesChanged, 2);
assert.equal(publicEntries[0].stopsChanged, 2);
assert.equal(publicEntries[0].routesAdded, 5);
assert.equal(publicEntries[0].routesRemoved, 1);
assert.equal(publicEntries[0].centersChanged, 0);
assert.equal(publicEntries[0].stopsAdded, null, '옛 기록의 집계 누락은 0과 구분합니다.');
const [partial] = summarizeChangelogPayload({ entries: [{ id: 'partial', stats: { routesAdded: -1 } }] });
assert.equal(partial.routesAdded, null);
assert.equal(partial.affectedCenters, null);
assert.deepEqual(publicEntries[0].affectedCenters, ['GYS1']);
assert.equal(JSON.stringify(publicEntries).includes('before'), false);
assert.equal(JSON.stringify(publicEntries).includes('after'), false);
assert.equal(JSON.stringify(publicEntries).includes('Image URL'), false);
assert.equal(summarizeChangelogPayload({ entries: [] }).length, 0);
assert.equal(summarizeChangelogPayload({}).length, 0);

const route = ['TEST', '주간조', '온수/광명 '];
const stop = (Name, Time, Address = '구로구 온수동') => ({ Name, Time, Address });
const old = [stop('온수역', '5:40'), stop('중복', '06:10'), stop('중복', '06:20'), stop('이동', '06:30'), stop('누락', '99:99')];
const now = [stop('추가', '05:30'), stop('온수역', '05:55'), stop('중복', '06:30'), stop('이동', '06:40', '다른 곳'), stop('누락', '07:00')];
const [change, ...others] = routeTimeChanges(...route, old, now);
assert.deepEqual(others, []);
assert.deepEqual(change, {fc: 'TEST', shift: '주간조', route: '온수/광명 ', name: '온수역', previous: '05:40', current: '05:55'});
const sequence = [0, 1, 2, 3].map(i => stop('정류장' + i, '00:0' + i));
assert.deepEqual(routeTimeChanges('TEST', '퇴근편도', '노선', sequence, sequence.map(s => ({...s, Time: '23:30'}))), []);
const midnight = sequence.slice(0, 2).map(s => ({ ...s, Time: '00:00' }));
for (const args of [['TEST', '오후조', '노선(퇴근 편도)'], ['TEST', '퇴근만 운행', '노선']]) {
  assert.deepEqual(routeTimeChanges(...args, midnight, sequence.slice(0, 2)), []);
  assert.deepEqual(routeTimeChanges(...args, sequence.slice(0, 2), midnight), []);
  assert.deepEqual(routeTimeChanges(...args, sequence, sequence.map(s => ({ ...s, Time: '23:30' }))), []);
}
assert.equal(routeTimeChanges(...route, midnight, sequence.slice(0, 2)).length, 1);
const distant = sequence.map((s, index) => ({
  ...s, Name: index ? s.Name : '쿠팡 센터', Order: index + 1, Longitude: 127,
  Latitude: index ? 37.4 : 37.1, Time: '05:2' + index, Address: '주소',
}));
const fixed = distant.map((s, index) => ({
  ...s, Name: index === 1 ? '수정 정류장' : s.Name, Time: ['04:50', '05:21', '05:24', '05:26'][index],
}));
for (const [a, b] of [[fixed, distant], [distant, fixed]]) {
  assert.deepEqual(routeChanges('TST', '퇴근편도', '수원', a, b), { timeChanges: [], boardingChanges: [] });
}
const original = { ...stop('버스정류장 10m앞', '7:18'), Order: 2, Latitude: '36.989948' };
const revised = { ...original, Name: '버스정류장 10m뒤', Time: '07:18', Order: '2', Latitude: '36.989853' };
const boarding = {
  fc: 'TEST', shift: '주간조', route: '온수/광명 ', order: 2, time: '07:18',
  previous: original.Name, current: revised.Name,
};
assert.deepEqual(routeChanges(...route, [original], [revised]), { timeChanges: [], boardingChanges: [boarding] });
for (const rows of [
  [{ ...revised, Name: '버스 정류장 10m 앞' }], [{ ...revised, Address: '다른 곳' }],
  [{ ...revised, Time: '07:19' }], [{ ...revised, Order: 1 }], [{ ...revised, timeNeedsCheck: true }],
  [revised, revised], [{ ...revised, Name: '' }], [{ ...revised, Time: '미정' }],
]) {
  assert.deepEqual(routeChanges(...route, [original], rows).boardingChanges, []);
  assert.deepEqual(routeChanges(...route, rows, [original]).boardingChanges, []);
}
assert.deepEqual(routeChanges(...route, [{ ...original, Address: '' }], [{ ...revised, Address: '' }]).boardingChanges, []);
const timed = summarizeChangelogPayload({ entries: [fixture.entries[0], {
  ...fixture.entries[1], timeChanges: [{ ...change, Latitude: '1', raw: '비공개' }, null, {}, { ...change, current: '25:00' }],
  boardingChanges: [
    { ...boarding, Latitude: '1', raw: '비공개' }, null, {}, { ...boarding, time: '25:00' },
    { ...boarding, order: -1 }, { ...boarding, current: '버스 정류장 10m앞' },
    { ...boarding, route: '다른 노선' },
  ], boardingChangesTruncated: true,
}] });
assert.deepEqual(timed[0].timeChanges, [change]);
assert.deepEqual(timed[0].boardingChanges, [boarding, { ...boarding, route: '다른 노선' }]);
assert.equal(timed[0].boardingChangesTruncated, true);
assert.deepEqual(timed[1].boardingChanges, []);
const [group, other] = groupTimeChanges(timed);
assert.deepEqual(group.stops, [change]);
assert.deepEqual(group.boarding, [boarding]);
assert.deepEqual(other.stops, []);
const filters = readChangeFilters(new URLSearchParams('center=TEST&shift=주간조&route=온수%2F광명+'));
assert.equal(filters.center, 'TEST');
assert.equal(matchesChangeRoute(group, filters), true);
assert.equal(matchesChangeRoute(other, filters), false);
assert.equal(matchesChangeRoute(group, { ...filters, shift: '오후조' }), false);
assert.equal(matchesChangeRoute(group, { ...filters, center: 'TES' }), false);
assert.equal(matchesChangeRoute(other, readChangeFilters(new URLSearchParams('center=TEST&shift=all&route=all'))), true);
assert.equal(group.previousTimestamp, '2026-07-20 09:00');
assert.equal(group.route, '온수/광명 ');
assert.equal(departureDifference('05:40', '05:55'), '15분 늦어짐');
assert.equal(departureDifference('00:05', '23:55'), '10분 빨라짐');
assert.equal(departureDifference('23:55', '00:05'), '10분 늦어짐');
assert.equal(departureDifference('06:00', '18:00'), '시각 변경');

const actual = readPublicChangelog(path.join(process.cwd(), 'public/data/shuttle_changelog.json'));
assert.ok(actual.length > 0, '공개 변경 이력은 최소 한 건 이상이어야 합니다.');
assert.ok(actual.length <= 30, '공개 변경 이력은 최근 30건으로 제한해야 합니다.');

console.log('Changelog summary tests passed.');
