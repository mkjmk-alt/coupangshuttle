import assert from 'node:assert/strict';
import test from 'node:test';
import { directionTarget, directionsError, directionsOrigin, directionsUrl, locateInBrowser } from '../shared/directions.mjs';

const stop = Object.freeze({
  Name: '비전2동 정류장 10m뒤 / A&B, #1',
  Address: '경기도 평택시 합정동 977',
  Latitude: '36.989853', Longitude: '127.111681',
});
const origin = Object.freeze({ latitude: 37.123456, longitude: 127.654321 });
const appName = 'com.mkjmkalt.logisticsshuttlemap';

test('Kakao sends the precise stop and explicitly selected start in latitude, longitude order', () => {
  const url = directionsUrl('kakao', stop, origin);
  assert.equal(url, 'https://map.kakao.com/link/by/walk/' + encodeURIComponent('현재 위치')
    + ',37.123456,127.654321/' + encodeURIComponent(stop.Name) + ',36.989853,127.111681');
  assert.equal(directionsUrl('kakao', stop), 'https://map.kakao.com/link/to/'
    + encodeURIComponent(stop.Name) + ',36.989853,127.111681');
  assert.equal(directionTarget(stop).point.latitude, 36.989853);
});

test('Naver app and Google Maps use explicit destination coordinates and work without origin data', () => {
  const app = new URL(directionsUrl('naver', stop, origin, appName));
  assert.equal(app.protocol, 'nmap:');
  assert.equal(app.hostname + app.pathname, 'route/walk');
  assert.deepEqual(Object.fromEntries(app.searchParams), {
    dlat: '36.989853', dlng: '127.111681', dname: stop.Name, appname: appName,
    slat: '37.123456', slng: '127.654321', sname: '현재 위치',
  });
  assert.ok(app.href.includes('%20'));
  const web = new URL(directionsUrl('naver', stop, null, 'https://shuttle.example/'));
  assert.equal(web.searchParams.get('appname'), 'https://shuttle.example/');
  for (const key of ['slat', 'slng', 'sname']) assert.equal(web.searchParams.has(key), false);
  assert.equal(directionsUrl('naver', stop), null);
  const fallback = new URL(directionsUrl('google', stop, origin));
  assert.equal(fallback.origin + fallback.pathname, 'https://www.google.com/maps/dir/');
  assert.deepEqual(Object.fromEntries(fallback.searchParams), {
    api: '1', destination: '36.989853,127.111681', travelmode: 'walking', origin: '37.123456,127.654321',
  });
  assert.equal(new URL(directionsUrl('google', stop)).searchParams.has('origin'), false);
  assert.equal(directionsUrl('unknown', stop, origin), null);
});

test('Missing, questionable or approximate stops only offer searches without sharing the origin', () => {
  for (const changed of [
    { Latitude: null }, { Longitude: 0 }, { Latitude: '0x24' }, { Latitude: '90.0' },
    { Latitude: '36;1' }, { Longitude: 'Infinity' }, { Remarks: '위치 확인 필요 · 하차 지점' },
    { Remarks: '참고 위치 · 건물 기준' }, { Info: '운행 확인 필요' }, { route: '노선_(운행예정)' },
    { 'Route Name': '노선_(운행위치확인불가차량)' }, { Remarks: '현실 불가능한 속도' },
  ]) {
    const uncertain = { ...stop, ...changed };
    assert.equal(directionTarget(uncertain).point, null);
    assert.equal(directionsUrl('kakao', uncertain, origin), 'https://map.kakao.com/link/search/' + encodeURIComponent(stop.Address));
    assert.equal(directionsUrl('google', uncertain, origin),
      'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(stop.Address));
    assert.equal(directionsUrl('naver', uncertain, origin, appName), null);
  }
  assert.equal(directionTarget({ Name: stop.Name, Address: '주소 미등록' }).query, stop.Name);
  assert.equal(directionsUrl('kakao', { Name: '3', Address: '-' }), null);
  assert.equal(directionTarget({ Name: '1', 'Center (EN)': 'CAL1' }).centerUrl, 'https://coufc.coupang.com/cal1/shuttle');
  assert.equal(directionTarget({ fcCode: 'YON3' }).centerUrl, 'https://coufc.coupang.com/yon5/shuttle');
  assert.equal(directionTarget({ fcCode: '../unknown' }).centerUrl, '');
});

test('Browser location is requested only by explicit call, with a timeout and without caching the response', async t => {
  let calls = 0;
  const mock = { geolocation: {
    getCurrentPosition(done, _reject, options) {
      calls++;
      assert.equal(options.maximumAge, 0);
      assert.ok(options.timeout > 0);
      done({ coords: { ...origin, accuracy: 9, altitude: 25 } });
    },
  } };
  t.mock.getter(globalThis, 'navigator', () => mock);
  assert.equal(directionTarget(stop).point.longitude, 127.111681);
  directionsUrl('kakao', stop);
  assert.equal(calls, 0);
  assert.deepEqual(await directionsOrigin(locateInBrowser), origin);
  assert.equal(calls, 1);
  mock.geolocation = null;
  await assert.rejects(directionsOrigin(), error => directionsError(error).includes('이 환경'));
});

test('Location permission, plugin, timeout, and invalid GPS failures leave manual departure available', async () => {
  assert.match(directionsError({ code: 1 }), /권한/);
  assert.equal(directionsError({ code: 1 }), directionsError({ code: 'OS-PLUG-GLOC-0003' }));
  assert.match(directionsError({ code: 'OS-PLUG-GLOC-0007' }), /꺼져/);
  assert.equal(directionsError({ code: 3 }), directionsError({ code: 'OS-PLUG-GLOC-0010' }));
  await assert.rejects(directionsOrigin(() => new Promise(() => {}), 5), error => directionsError(error).includes('초과'));
  await assert.rejects(directionsOrigin(async () => ({ latitude: 0, longitude: 0 })));
  await assert.rejects(directionsOrigin(async () => { throw { code: 1 }; }), { code: 1 });
  assert.equal(directionsUrl('kakao', stop, { latitude: NaN, longitude: 127 }), directionsUrl('kakao', stop));
});
