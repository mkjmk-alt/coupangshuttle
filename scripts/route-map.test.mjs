import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { hasBoardingView, kakaoAvailable, kakaoPreviewAvailable, routeViewport } from '../components/routeMapView.mjs';
import { getStopCoordinates } from '../utils/dataSummary.ts';

const route = [
  { name: '1번 출구', index: 1, lat: 37.4, lng: 127.1 },
  { name: '공원 입구', index: 3, lat: 37.41, lng: 127.12 },
  { name: '도착： 센터', index: 4, lat: 37.8, lng: 127.8 },
];

test('Kakao needs a complete SDK, not just a loader or partial namespace', () => {
  const sdk = { Map: class {}, LatLng: class {}, LatLngBounds: class {}, CustomOverlay: class {} };
  assert.equal(kakaoAvailable(sdk), true);
  assert.equal(kakaoPreviewAvailable(undefined), false);
  assert.equal(kakaoPreviewAvailable(sdk), false);
  assert.equal(kakaoPreviewAvailable({ ...sdk, MapTypeId: {ROADMAP: 1, HYBRID: 3} }), true);
  assert.equal(kakaoAvailable(undefined), false);
  assert.equal(kakaoAvailable({ load() {} }), false);
  assert.equal(kakaoAvailable({ ...sdk, Map: null }), false);
});

test('both providers fit the full route, boarding area or an explicitly focused timetable number', () => {
  assert.equal(hasBoardingView(route, true), true);
  assert.equal(hasBoardingView(route, false), false);
  assert.equal(hasBoardingView(route.slice(1), true), false);
  assert.equal(hasBoardingView([route[2], ...route], true), false);
  assert.equal(hasBoardingView([...route].reverse(), true), false);
  assert.deepEqual(routeViewport(route, null, false), { points: route, single: false });
  assert.deepEqual(routeViewport(route, null, true), { points: route.slice(0, 2), single: false });
  assert.deepEqual(routeViewport(route, 3, false), { points: [route[1]], single: true });
  assert.deepEqual(routeViewport(route, 4, true), { points: [route[2]], single: true });
  assert.deepEqual(routeViewport(route, 2, false).points, route);
  assert.equal(routeViewport([route[0], route[0]], null, false).single, true);
});

test('invalid positions are excluded before either map and a partial route cannot draw a line', () => {
  for (const coords of [[0, 0], [37.5, Infinity], [127, 37], ['', '127'], [null, '128']]) {
    assert.equal(getStopCoordinates(...coords), null);
  }
  const source = (file) => readFileSync(new URL('../components/' + file, import.meta.url), 'utf8');
  const explorer = source('ShuttleExplorer.tsx');
  assert.match(explorer, /if \(!coordinates\) return \[\]/);
  assert.match(explorer, /connectStops=\{!compareMode[^}]*mapStops.length === timetable.length/);
  assert.doesNotMatch(explorer, /mapStops\.length > 0 && process\.env\.NEXT_PUBLIC_KAKAO_APP_KEY/);
  const fallback = source('OpenStreetRouteMap.tsx');
  assert.match(fallback, /openstreetmap\.org\/copyright/);
  assert.match(fallback, /connectStops && stops\.length > 1/);
  assert.match(fallback, /<RouteMapPin /);
});
