import assert from 'node:assert/strict';
import {
  compareNames, compareShifts, filterGuideStops, getGuideStops, getLocationWarning,
  getTimetableNotice, resolveStopGuideFilters,
} from '../utils/stopGuideData.ts';

const sampleData = {
  TST1: {
    center: { name: '테스트센터 (TST1)' },
    shifts: {
      주간조: {
        '서울 1호선': [
          {
            Name: '가산디지털단지역 1번 출구',
            Address: '서울 금천구 가산동',
            Time: '06:40',
          },
          {
            Name: '독산역 앞',
            Address: '서울 금천구 독산동',
            Time: '06:50',
          },
        ],
      },
      오후조: {
        '서울 1호선': [
          {
            Name: '가산디지털단지역 1번 출구',
            Address: '서울 금천구 가산동',
            Time: '14:40',
          },
        ],
      },
    },
  },
};

const selectedStops = getGuideStops(sampleData, 'TST1', '주간조', '서울 1호선');

assert.equal(selectedStops.length, 2);
assert.equal(selectedStops[0].routeIndex, 1);
assert.equal(selectedStops[1].Name, '독산역 앞');
assert.equal(selectedStops[0].fcName, '테스트센터 (TST1)');

const addressMatches = filterGuideStops(selectedStops, '금천구 독산동');
assert.equal(addressMatches.length, 1);
assert.equal(addressMatches[0].Name, '독산역 앞');

assert.equal(filterGuideStops(selectedStops, '').length, 2);
assert.equal(getTimetableNotice(selectedStops), '');
assert.match(getTimetableNotice([{ route: '출근_(운행예정)' }]), /운행 예정/);
assert.match(getTimetableNotice([{ Remarks: '운행 확인 필요 · 정보 부족' }]), /운행 확인 필요/);
assert.match(getTimetableNotice([{ Remarks: '참고 위치 · 매장 건물 기준입니다.' }]), /참고 위치/);
const locationNote = '위치 확인 필요 · 등록된 도착지와 INC4 센터 대표 위치가 다릅니다.';
assert.equal(getLocationWarning({ Remarks: locationNote }), locationNote);
assert.equal(getLocationWarning({ Info: locationNote }), locationNote);
assert.equal(getLocationWarning({ Remarks: '참고 위치 · 매장 건물 기준입니다.' }), '');
assert.match(getTimetableNotice([{ Info: locationNote }]), /하차 위치 확인 필요/);
assert.equal(getTimetableNotice([{ Remarks: locationNote }, { Info: locationNote }])
  .match(/하차 위치 확인 필요/g).length, 1);

const minuteRows = ['00:01', '00:02', '00:03', '00:04'].map((Time, index) => ({
  Name: '정류장 ' + index, Address: '서울', Time, Remarks: '참고 위치 · 역 기준',
}));
const shift = '오후조(05:00 퇴근만 운행)';
const returning = { TST1: { shifts: { [shift]: { 귀가: minuteRows } } } };
const returnStops = getGuideStops(returning, 'TST1', shift, '귀가');
assert.equal(returnStops[0].Time, '');
assert.match(returnStops[0].Remarks, /참고 위치/);
assert.match(returnStops[0].Remarks, /00:01/);
assert.match(getTimetableNotice(returnStops), /퇴근 시각/);
const routeOnly = '미아(연장)_(퇴근편도)';
const routeReturn = { TST1: { shifts: { 오후조: { [routeOnly]: minuteRows } } } };
assert.ok(getGuideStops(routeReturn, 'TST1', '오후조', routeOnly).every(stop => stop.timeNeedsCheck && !stop.Time));
const repeated = { TST1: { shifts: { [shift]: { 검암: minuteRows.map(stop => ({ ...stop, Time: '00:00' })) } } } };
const midnight = getGuideStops(repeated, 'TST1', shift, '검암');
assert.ok(midnight.every(stop => stop.timeNeedsCheck && !stop.Time));
assert.match(getTimetableNotice(midnight), /퇴근 시각/);
assert.doesNotMatch(getTimetableNotice(midnight), /1분 간격/);
const distant = minuteRows.map((stop, i) => ({
  ...stop, Name: i ? stop.Name : '쿠팡 HOB1센터', Time: '23:5' + i,
  Latitude: i ? 37.4 : 37.1, Longitude: 127,
}));
const late = { TST1: { shifts: { [shift]: { 수원: distant } } } };
const lateStops = getGuideStops(late, 'TST1', shift, '수원');
assert.equal(lateStops[0].sourceDeparture, '23:50');
assert.ok(lateStops.every(stop => stop.timeNeedsCheck && !stop.Time));
assert.match(getTimetableNotice(lateStops), /센터 출발 원문.*센터 공지/);
assert.equal(minuteRows[0].Time, '00:01');
assert.equal(minuteRows[0].Remarks, '참고 위치 · 역 기준');
minuteRows[3].Time = '00:10';
assert.equal(getGuideStops(returning, 'TST1', shift, '귀가')[0].Time, '00:01');

assert.equal(filterGuideStops(selectedStops, '가산 디지털단지 역1번').length, 1);
assert.equal(filterGuideStops(selectedStops, '독산 서울1호선').length, 1);
assert.equal(filterGuideStops(selectedStops, '금천구 주간조').length, 2);

// Annotated day shifts must stay ahead of night shifts and return-only service.
const morning = '주간조_(주간숏출근시함께이용)';
const sampleShifts = {
  '오후숏_(퇴근편도)': { 군자: [] }, '심야조_(심야숏출근시함께이용)': { 부천: [] },
  [morning]: { 마곡10: [], 마곡2: [] },
};
assert.equal(Object.keys(sampleShifts).sort(compareShifts)[0], morning);
assert.equal(Object.keys(sampleShifts[morning]).sort(compareNames)[0], '마곡2');
const defaultGuide = resolveStopGuideFilters({ shifts: sampleShifts }, '', '');
assert.equal(defaultGuide.activeShift, morning);
assert.equal(defaultGuide.activeRoute, '마곡2');
assert.equal(['오후조 (퇴근만운행)', '오후조(승합차)'].sort(compareShifts)[0], '오후조(승합차)');
console.log('stop guide data tests passed');
