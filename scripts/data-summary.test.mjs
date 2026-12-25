import assert from 'node:assert/strict';
import {
  collectQualityWarnings, findNewTimingIssue, getDataFreshness, getSpeedInfo, getStopCoordinates, getStopIssues, getStopMapLinks,
  readCoordinatePair, reviewLeg, summarizeCenter, withStopMapLinks,
} from '../utils/dataSummary.ts';
import {
  formatCenterAddress,
  formatCenterName,
  getCenterHomepage,
  getCenterRouteUrl,
  matchesCenterSearch,
  normalizeCenterSearch,
} from '../utils/centerDisplay.ts';

const fixture = {
  code: 'TEST1',
  center: {
    name: '테스트센터',
    address: '경기 테스트시 테스트로 1',
  },
  shifts: {
    주간조: {
      정상노선: [
        { Time: '07:00', Name: '정상 정류장', Address: '서울 테스트구 정상로 1', Latitude: '37.1', Longitude: '127.1' },
        { Time: '07:30', Name: '도착 정류장', Address: '경기 테스트시 도착로 1', Latitude: '37.2', Longitude: '127.2' },
      ],
      품질경고노선: [
        { Time: '08:00', Name: '첫 정류장', Address: 'None', Latitude: 'invalid', Longitude: '127.3' },
        { Time: '07:00', Name: '두 번째 정류장', Address: '서울 테스트구 경고로 2', Latitude: '37.3', Longitude: '127.3' },
      ],
    },
    오후조: {
      빈노선: [],
    },
  },
};

const summary = summarizeCenter(fixture, '2026-07-25 21:04', new Date('2026-09-16T00:00:00+09:00'));
assert.equal(summary.code, 'TEST1');
assert.equal(summary.name, '테스트센터');
assert.equal(summary.shiftCount, 2);
assert.equal(summary.routeCount, 3);
assert.equal(summary.stopCount, 4);
assert.equal(summary.freshness.status, 'stale');
assert.equal(summary.warningCount, 3);

const warningCodes = new Set(collectQualityWarnings(fixture).map((warning) => warning.code));
assert.deepEqual(warningCodes, new Set(['placeholder', 'invalid-coordinate', 'time-order']));

assert.deepEqual(getStopCoordinates(' 37.1 ', 127.2), { latitude: 37.1, longitude: 127.2 });
assert.equal(getStopCoordinates('', ''), null);
assert.equal(getStopCoordinates('  ', 127.2), null);
assert.equal(getStopCoordinates(37.1, null), null);
assert.equal(getStopCoordinates(0, 0), null);
assert.equal(getStopCoordinates(37.1, '1127.508951'), null);
assert.equal(getStopCoordinates('37.1x', 127.2), null);

assert.equal(getDataFreshness('not-a-date', new Date('2026-09-16T00:00:00+09:00')).status, 'unknown');
assert.equal(
  getDataFreshness('2026-09-01 00:00', new Date('2026-09-16T00:00:00+09:00')).status,
  'current',
);

assert.equal(formatCenterAddress('경기도 안성시 원곡면 원곡물류단지 1로61 None'), '경기도 안성시 원곡면 원곡물류단지 1로61');
assert.equal(formatCenterAddress('Address not available'), '');
assert.equal(formatCenterAddress('None'), '');
assert.equal(formatCenterAddress('경기 안성시 죽산면 녹배길 35'), '경기 안성시 죽산면 녹배길 35');
assert.equal(formatCenterName('안성5센터 (ANS5)', 'ANS5'), '안성5센터');
assert.equal(formatCenterName('안성5센터 (별관)', 'ANS5'), '안성5센터 (별관)');
assert.equal(normalizeCenterSearch(' 안성 4 '), '안성4');
assert.equal(normalizeCenterSearch('경기도 안성'), normalizeCenterSearch('경기 안성'));
assert.equal(normalizeCenterSearch('인천광역시 서구'), normalizeCenterSearch('인천 서구'));
assert.equal(normalizeCenterSearch('ａＮＳ５'), 'ans5');
assert.equal(getCenterHomepage('ANS5'), 'https://coufc.coupang.com/ans5');
assert.equal(getCenterHomepage('YoN3'), 'https://coufc.coupang.com/yon5');
assert.equal(getCenterHomepage('YON5'), 'https://coufc.coupang.com/yon5');
assert.equal(matchesCenterSearch(['ANS5', '안성5센터', '경기도 안성시'], 'ANS5 안성'), true);
assert.equal(matchesCenterSearch(['INC4', '인천4센터', '인천광역시 서구'], '인천광역'), true);
assert.equal(matchesCenterSearch(['INC4', '인천4센터', '인천광역시 서구'], '인천 광역시 서구'), true);

const routeUrl = new URL(getCenterRouteUrl('ANS5', '오후조', '안성 A+B '), 'https://shuttlemap.pages.dev');
assert.equal(routeUrl.pathname, '/stops');
assert.deepEqual(Object.fromEntries(routeUrl.searchParams), {
  center: 'ANS5',
  shift: '오후조',
  route: '안성 A+B ',
});


assert.equal(getStopCoordinates('1', '1'), null);
assert.equal(getStopCoordinates('35.099897', '35.099897'), null);
assert.equal(getStopCoordinates('37.54', '27.07'), null);
assert.equal(collectQualityWarnings({
  shifts: { 심야조: { 심야: [{ ...fixture.shifts.주간조.정상노선[0], Time: '10:2_' }] } },
})[0].code, 'invalid-time');

const corrected = getStopMapLinks({ Name: '수정 정류장', Latitude: '37.1', Longitude: '127.2', 'Kakao Map': 'https://map.kakao.com/link/map/old,35,126' });
assert.ok(corrected.kakao.endsWith(',37.1,127.2'));
assert.ok(corrected.naver.endsWith('/37.1,127.2'));
assert.equal(getStopMapLinks({ Name: '도착', Latitude: '', Longitude: '' }), null);

const regular = fixture.shifts.주간조.정상노선[0];
const withTimes = (...times) => times.map(Time => ({ ...regular, Time }));
const returnWarnings = collectQualityWarnings({ shifts: {
  오후조: {
    '신림/사당(연장)_(퇴근편도)': withTimes('00:01', '00:02', '00:03', '00:04'),
    일반노선: withTimes('00:01', '00:02', '00:03', '00:04'),
  },
  '오후조(퇴근만운행)': { 검암: withTimes('00:00', '00:00'), 동구: withTimes('00:00', '12:10') },
} });
assert.equal(returnWarnings.length, 6);
assert.ok(returnWarnings.every(item => item.code === 'unverified-return-time'));
assert.deepEqual(returnWarnings.map(item => item.stopIndex), [0, 1, 2, 3, 0, 1]);
assert.match(returnWarnings[0].message, /1분 간격/);
assert.match(returnWarnings[5].message, /00:00/);

// Do not turn source placeholders into actionable speed errors or lose proximity checks.
const oneMinute = { timeDiff: 1, dist: 2, speed: 120 };
const repeated = { timeDiff: 0, dist: 0.3, speed: 999 };
assert.equal(reviewLeg(oneMinute, 100, 500, false), 'SPEED');
assert.equal(reviewLeg(oneMinute, 100, 500, true), null);
assert.equal(reviewLeg(oneMinute, 120, 500, false), null);
assert.equal(reviewLeg(repeated, 100, 500, false), 'TIME');
assert.equal(reviewLeg(repeated, 100, 500, true), 'DISTANCE');
assert.equal(reviewLeg(repeated, 100, 100, true), null);
assert.equal(reviewLeg({ timeDiff: -5, dist: 0, speed: 0 }, 100, 500, true), 'TIME');
const samePoint = getSpeedInfo(
  { Latitude: '37.23', Longitude: '127.29', Time: '07:10' },
  { Latitude: '37.23', Longitude: '127.29', Time: '07:20' },
);
assert.equal(reviewLeg(samePoint, 100, 500, false), 'DISTANCE');
assert.equal(reviewLeg(samePoint, 100, 0, false), null);
assert.equal(reviewLeg({ ...samePoint, timeDiff: 0, speed: 999 }, 100, 500, false), 'TIME');
assert.equal(getSpeedInfo({ Time: '07:10' }, { Time: '07:20' }), null);
const distantStops = withTimes('11:50', '11:51', '11:52', '11:53').map((row, i) => ({
  ...row, Latitude: i ? 37.4 : 37.1, Name: i ? '하차 정류장' : '출발 센터',
}));
const distantWarnings = collectQualityWarnings({ shifts: { '주간숏_(퇴근편도)': { 군자: distantStops } } });
assert.equal(distantWarnings.length, 4);
assert.ok(distantWarnings.every(item => item.code === 'unverified-return-time' && item.message.includes('20km')));
const late = { ...regular, Time: '07:30' };
const early = { ...regular, Time: '06:23' };
const unconfirmed = { ...regular, Time: '' };
assert.deepEqual(findNewTimingIssue([late, early], [early, late]), { index: 1, reason: 'time-order' });
assert.deepEqual(findNewTimingIssue([unconfirmed], [early]), { index: 0, reason: 'time' });
assert.equal(findNewTimingIssue([{ ...unconfirmed, Address: '주소 보완' }], [unconfirmed]), null);
assert.equal(findNewTimingIssue([late, early], [late, early]), null);
assert.equal(findNewTimingIssue([{ ...late, Time: '23:55' }, { ...early, Time: '00:05' }], []), null);
assert.equal(findNewTimingIssue([early, late], [late, early]), null);
assert.deepEqual(getStopIssues(early, late), ['time-order']);
assert.deepEqual(getStopIssues({ ...early, Longitude: '', Address: ' ' }, late),
  ['time-order', 'missing', 'address']);
assert.deepEqual(getStopIssues({ ...regular, Address: 'None' }), ['address']);
assert.deepEqual(getStopIssues({ ...regular, Time: '00:05' }, { ...regular, Time: '23:55' }), []);
assert.deepEqual(collectQualityWarnings({ shifts: { 심야조: {
  야간: [{ ...regular, Time: '23:55' }, { ...regular, Time: '00:05' }],
} } }), []);
assert.ok(collectQualityWarnings({ center: { address: '' } }).some(w => w.code === 'missing-center-address'));
assert.equal(getSpeedInfo(late, early).timeDiff, -67);
assert.equal(getSpeedInfo(late, { ...early, Latitude: '' }).timeDiff, -67);
assert.equal(getSpeedInfo({ ...late, Time: '23:55' }, { ...early, Time: '00:05' }).timeDiff, 10);
assert.equal(getSpeedInfo(late, { ...early, Time: '10:2_' }), null);
assert.deepEqual(getStopIssues(regular), []);
assert.deepEqual(getStopIssues({ ...regular, Latitude: ' ', Longitude: '' }), ['missing']);
assert.deepEqual(getStopIssues({ ...regular, Latitude: '' }), ['missing']);
assert.deepEqual(getStopIssues({ ...regular, Latitude: '3333', Longitude: '2222', Time: '10:2_' }), ['time', 'invalid']);
assert.deepEqual(getStopIssues({ ...regular, Latitude: '3333', Longitude: '2222', Time: '10:20' }), ['invalid']);
assert.deepEqual(getStopIssues({ ...regular, Time: '24:00' }), ['time']);
assert.deepEqual(getStopIssues({
  ...regular, 'Kakao Map': 'https://map.kakao.com/link/map/stop,name,37.1000,127.100?test=1',
}), []);
const staleLinks = {
  ...regular, 'Kakao Map': 'https://map.kakao.com/link/map/old,35,126',
  'Naver Map': 'https://map.naver.com/v5/search/35,126',
};
assert.deepEqual(getStopIssues(staleLinks), ['link']);
assert.deepEqual(getStopIssues({ ...staleLinks, 'Kakao Map': '' }), ['link']);
assert.deepEqual(getStopIssues({ ...staleLinks, 'Naver Map': '' }), ['link']);
assert.deepEqual(getStopIssues({ ...staleLinks, Longitude: '' }), ['missing']);
const fixedLinks = withStopMapLinks(staleLinks);
assert.deepEqual(getStopIssues(fixedLinks), []);
assert.ok(fixedLinks['Kakao Map'].endsWith(',37.1,127.1'));
assert.ok(fixedLinks['Naver Map'].endsWith('/37.1,127.1'));
assert.ok(staleLinks['Naver Map'].endsWith('/35,126'));
assert.deepEqual(readCoordinatePair(' 37.123, 127.1 '), { latitude: 37.123, longitude: 127.1 });
assert.deepEqual(readCoordinatePair('37.123\t127.1'), { latitude: 37.123, longitude: 127.1 });
for (const text of ['37.1', '127,37', '37.1,127087153', '37.1,127.3,45', 'x37 127']) {
  assert.equal(readCoordinatePair(text), null);
}
console.log('Data summary tests passed.');
