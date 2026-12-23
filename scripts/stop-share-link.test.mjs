import assert from 'node:assert/strict';
import test from 'node:test';
import * as guide from '../utils/stopGuideData.ts';
import { loadInitialShuttleData, loadShuttleCenter } from '../utils/shuttleDataLoader.ts';
import { publicShuttleData } from '../shared/publicRoutes.mjs';
import { createBoardingIndex } from '../shared/boardingSearch.mjs';
import { importRoutes } from '../utils/savedTransfer.ts';

const stop = (name, time) => ({ Name: name, Time: time, Address: '경기도 테스트 주소' });
const data = {
  KKW1: {
    center: { name: '곤지암1센터' },
    shifts: {
      오후조: {
        수원: [stop('수원역', '17:20')],
        '광주1': [stop('광주터미널', '17:05')],
        하남: [stop('미사강변도시 17단지 앞 버스정류장', '17:30')],
      },
      주간조: {
        하남: [stop('미사강변도시 17단지 앞 버스정류장', '07:10')],
        '광주1': [stop('광주터미널', '07:00')],
      },
    },
  },
};

test('map links restore the exact route and reject stale or partial links', () => {
  const values = { center: 'KKW1', shift: '오후조', route: '미사/하남 + 순환 ' };
  const cards = { KKW1: { shifts: { 오후조: { 수원: [], [values.route]: [] } } } };
  const resolve = patch => guide.readMapSelection(new URLSearchParams(new URLSearchParams({ ...values, ...patch }).toString()), cards);
  assert.deepEqual(resolve({}), values);
  assert.deepEqual(resolve({ shift: 'all' }), { ...values, shift: '' });
  assert.equal(resolve({ shift: 'all', route: '없음' }), null);
  for (const patch of [{center:'__proto__'}, {shift:'toString'}, {shift:'주간조'}, {route:'없는 노선'}, {route:''}]) {
    assert.equal(resolve(patch), null);
  }
});

function stopsFromLink(query, cards = data) {
  const params = new URLSearchParams(query);
  const code = params.get('center');
  const request = guide.readStopGuideFilters(params);
  const { activeShift, activeRoute } = guide.resolveStopGuideFilters(cards[code], request.shift, request.route);
  return guide.getGuideStops(cards, code, activeShift, activeRoute);
}

test('a shared center, shift and route restore the actual stops', () => {
  const stops = stopsFromLink('center=KKW1&shift=%EC%98%A4%ED%9B%84%EC%A1%B0&route=%ED%95%98%EB%82%A8');
  assert.equal(stops.length, 1);
  assert.equal(stops[0].Time, '17:30');
  assert.ok(stops.every((stop) => stop.shift === '오후조' && stop.route === '하남'));
});

test('a legacy route-only link finds a route outside the default shift', () => {
  const stops = stopsFromLink('center=KKW1&route=수원');
  assert.equal(stops.length, 1);
  assert.ok(stops.every((stop) => stop.shift === '오후조' && stop.route === '수원'));
});

test('a legacy route-only link includes matching stops from both shifts', () => {
  const stops = stopsFromLink('center=KKW1&route=하남');
  assert.equal(stops.length, 2);
  assert.deepEqual([...new Set(stops.map((stop) => stop.shift))], ['오후조', '주간조']);
  assert.ok(stops.every((stop) => stop.route === '하남'));
});

test('a legacy shift-only link keeps all routes in that shift', () => {
  const stops = stopsFromLink('center=KKW1&shift=오후조');
  assert.equal(new Set(stops.map((stop) => stop.route)).size, 3);
  assert.ok(stops.every((stop) => stop.shift === '오후조'));
});

test('an explicit all-shift and all-route link includes the whole center', () => {
  const stops = stopsFromLink('center=KKW1&shift=all&route=all');
  assert.equal(stops.length, 5);
  assert.deepEqual([...new Set(stops.map((stop) => stop.shift))], ['오후조', '주간조']);
});

test('an old shared link still opens the right route when a planned label is added', () => {
  const cards = { INC51: { shifts: {
    주간조: { '개봉부천_(운행예정)': [stop('개봉', '06:10')], '부평_(운행예정)': [stop('부평', '06:30')] },
    오후조: { '부평_(운행예정)': [stop('부평', '16:20')] },
  } } };
  const all = stopsFromLink('center=INC51&route=부평', cards);
  assert.deepEqual(all.map(s => s.Name), ['부평', '부평']);
  const morning = stopsFromLink('center=INC51&shift=주간조&route=부평', cards);
  assert.equal(morning[0].route, '부평_(운행예정)');
  const restored = guide.resolveStopGuideFilters(cards.INC51, '주간조', '부평');
  assert.equal(restored.unavailable, false);
  assert.equal(restored.routeOption, '부평_(운행예정)');
  assert.equal(guide.resolveStopGuideFilters(cards.INC51, '없는 근무조', '부평').unavailable, true);
  assert.equal(guide.resolveStopGuideFilters(cards.INC51, '주간조', '없는 노선').unavailable, true);
  cards.INC51.shifts.주간조.부평 = [stop('기존 부평', '06:31')];
  assert.equal(stopsFromLink('center=INC51&shift=주간조&route=부평', cards)[0].Name, '기존 부평');
});

test('legacy links account for changes to a route service label without guessing ambiguous routes', () => {
  const cards = { YAN4: { shifts: { 주간조: {
    가산: [stop('가산', '06:20')],
    '월곡_(YAN4,5,7,8 단독운행)': [stop('월곡', '06:50')],
  } } } };
  const url = 'center=YAN4&shift=주간조&route=월곡_(YAN4,5,7 단독운행)';
  assert.equal(stopsFromLink(url, cards)[0].Name, '월곡');
  cards.YAN4.shifts.주간조['월곡_(YAN4,5,7,9 단독운행)'] = [stop('월곡2', '06:52')];
  assert.equal(stopsFromLink(url, cards)[0].Name, '가산');
  assert.equal(guide.resolveStopGuideFilters(cards.YAN4, '주간조', '월곡_(YAN4,5,7 단독운행)').unavailable, true);
});

test('a center directory link keeps first-shift, first-route defaults', () => {
  const stops = stopsFromLink('center=KKW1');
  assert.equal(stops.length, 1);
  assert.ok(stops.every((stop) => stop.shift === '주간조' && stop.route === '광주1'));
});

test('an invalid route retains the valid requested shift and its default route', () => {
  const stops = stopsFromLink('center=KKW1&shift=오후조&route=없는%20노선');
  assert.equal(stops.length, 1);
  assert.ok(stops.every((stop) => stop.shift === '오후조' && stop.route === '광주1'));
});

test('invalid shift and route fall back to the normal center defaults', () => {
  const stops = stopsFromLink('center=KKW1&shift=없는%20근무조&route=없는%20노선');
  assert.equal(stops.length, 1);
  assert.ok(stops.every((stop) => stop.shift === '주간조' && stop.route === '광주1'));
  assert.deepEqual(stopsFromLink('center=UNKNOWN&shift=오후조&route=하남'), []);
});

test('route matching preserves trailing whitespace present in published data', () => {
  const stops = stopsFromLink('center=TST1&shift=주간조&route=옥길+', {
    TST1: { shifts: { 주간조: { 가산: [stop('기본 정류장', '07:00')], '옥길 ': [stop('옥길 정류장', '07:10')] } } },
  });
  assert.equal(stops[0]?.Name, '옥길 정류장');
});

test('an old Yeoju transfer link resolves to the same afternoon transfer', () => {
  const cards = { YEO3: { shifts: { 오후조: {
    동탄: [stop('동탄', '17:00')],
    'YEO3,4 센터 환승버스_(운행위치확인불가차량)': [stop('환승', '19:00')],
  } } } };
  const query = 'center=YEO3&shift=오후조&route=YEO3 센터 환승버스_(운행위치확인불가차량)';
  assert.equal(stopsFromLink(query, cards)[0].Name, '환승');
});

test('a failed center index still restores the link from the full data file', async (context) => {
  context.mock.method(globalThis, 'fetch', async (url) => {
    if (url === '/data/shuttle_index.json') return new Response(null, { status: 404 });
    assert.equal(url, '/data/shuttle_data.json');
    return Response.json(data);
  });
  context.mock.method(console, 'warn', () => {});

  const result = await loadInitialShuttleData();
  const stops = stopsFromLink('center=KKW1&shift=오후조&route=하남', result.data);
  assert.equal(result.usesCenterFiles, false);
  assert.equal(stops.length, 1);
  assert.equal(stops[0].Time, '17:30');
});

test('only full stop lists determine route visibility, without changing the editor source', async context => {
  const raw = {
    CAL1: { shifts: { 심야조: { 심야: [] }, 주간조: { 빈노선: [], 정상: [stop('정문', '07:30')] } } },
    EMPTY: { shifts: { 심야조: { 심야: [] } } },
  };
  const original = structuredClone(raw);
  const visible = publicShuttleData(raw);
  assert.deepEqual(visible, { CAL1: { shifts: { 주간조: { 정상: [stop('정문', '07:30')] } } } });
  assert.deepEqual(raw, original);
  assert.deepEqual(createBoardingIndex(visible, 'sample').routes, [['CAL1', '주간조', '정상']]);
  const removed = { center: 'CAL1', shift: '심야조', route: '심야' };
  assert.equal(guide.readMapSelection(new URLSearchParams(removed), visible), null);
  assert.equal(guide.resolveStopGuideFilters(visible.CAL1, '주간조', '빈노선').unavailable, true);
  assert.equal(importRoutes(JSON.stringify([removed]), visible, []).skipped, 1);

  const centers = { CAL1: { shifts: { 주간조: { 정상: [] } } } };
  let indexAvailable = true;
  context.mock.method(console, 'warn', () => {});
  context.mock.method(globalThis, 'fetch', async url => {
    if (url === '/data/shuttle_index.json') return indexAvailable
      ? Response.json({ version: 'sample', centers }) : new Response(null, { status: 404 });
    if (url === '/data/centers/CAL1.json?v=sample') return Response.json(raw.CAL1);
    assert.equal(url, '/data/shuttle_data.json');
    return Response.json(raw);
  });
  assert.deepEqual((await loadInitialShuttleData()).data, centers);
  assert.deepEqual(await loadShuttleCenter('CAL1', 'sample'), visible.CAL1);
  indexAvailable = false;
  assert.deepEqual((await loadInitialShuttleData()).data, visible);
  raw.CAL1.shifts.심야조.심야.push(stop('복구한 정류장', '22:30'));
  assert.deepEqual(guide.readMapSelection(new URLSearchParams(removed), publicShuttleData(raw)), removed);
});
