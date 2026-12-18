import test from 'node:test';
import assert from 'node:assert/strict';
import { chooseMapProvider } from '../src/services/mapProvider.mjs';

test('uses a key-free map provider when Kakao key is missing', () => {
  assert.equal(chooseMapProvider(''), 'openstreetmap');
  assert.equal(chooseMapProvider(undefined), 'openstreetmap');
});

test('prefers Kakao when a browser app key is configured', () => {
  assert.equal(chooseMapProvider('kakao-app-key'), 'kakao');
});

test('plots strict coordinate pairs and retains valid zero coordinates', async () => {
  const { locateStops, parseCoordinates } = await import('../src/services/mapProvider.mjs');
  const stops = [
    { Name: 'valid', Latitude: ' 37.5 ', Longitude: '127.1' },
    { Name: 'zero', Latitude: 0, Longitude: '0' },
    { Name: 'blank', Latitude: '', Longitude: '   ' },
    { Name: 'missing', Latitude: null, Longitude: 127 },
    { Name: 'trailing text', Latitude: '37.5 N', Longitude: 127 },
    { Name: 'non-finite', Latitude: Infinity, Longitude: 127 },
    { Name: 'out of bounds', Latitude: 91, Longitude: 127 },
    { Name: 'longitude out of bounds', Latitude: 37, Longitude: -181 },
    { Name: 'non-number', Latitude: false, Longitude: 127 },
    { Name: 'non-decimal', Latitude: '0x25', Longitude: 127 },
  ];
  assert.deepEqual(locateStops(stops), [
    { stop: stops[0], lat: 37.5, lng: 127.1 },
    { stop: stops[1], lat: 0, lng: 0 },
  ]);
  assert.deepEqual(parseCoordinates(-90, 180), { latitude: -90, longitude: 180 });
});

test('rejects a loaded Kakao script without a usable maps SDK for every waiting view', async () => {
  const { createKakaoMapsLoader } = await import('../src/services/mapProvider.mjs');
  const script = new EventTarget();
  let appended = 0;
  const load = createKakaoMapsLoader({}, {
    createElement: () => script,
    head: { appendChild: () => { appended += 1; } },
  });
  const firstView = load('example');
  const secondView = load('example');
  script.dispatchEvent(new Event('load'));
  await assert.rejects(firstView, /Kakao Maps SDK/);
  await assert.rejects(secondView, /Kakao Maps SDK/);
  assert.equal(appended, 1);
});

test('waits for Kakao SDK initialization before returning its map constructors', async () => {
  const { createKakaoMapsLoader } = await import('../src/services/mapProvider.mjs');
  const script = new EventTarget();
  const browserWindow = {};
  const load = createKakaoMapsLoader(browserWindow, {
    createElement: () => script,
    head: { appendChild() {} },
  });
  const result = load('example');
  let initialize;
  const maps = { load(callback) { initialize = callback; } };
  browserWindow.kakao = { maps };
  script.dispatchEvent(new Event('load'));
  for (const constructor of ['Map', 'LatLng', 'LatLngBounds', 'Marker']) {
    maps[constructor] = class {};
  }
  initialize();
  assert.equal(await result, maps);
  assert.match(script.src, /[?&]autoload=false(?:&|$)/);
});

test('rejects a failed Kakao network request for views mounting after the failure', async () => {
  const { createKakaoMapsLoader } = await import('../src/services/mapProvider.mjs');
  const script = new EventTarget();
  const load = createKakaoMapsLoader({}, {
    createElement: () => script,
    head: { appendChild() {} },
  });
  const firstView = load('example');
  script.dispatchEvent(new Event('error'));
  await assert.rejects(firstView, /Kakao Maps SDK/);
  await assert.rejects(load('example'), /Kakao Maps SDK/);
});

test('domestic shuttle positions skip placeholder pins while retaining valid stops', async () => {
  const { locateStops, shuttleCoordinates } = await import('../src/services/mapProvider.mjs');
  const stops = [
    { Latitude: '1', Longitude: '1' },
    { Latitude: '35.12', Longitude: '35.12' },
    { Latitude: '35.12', Longitude: '129.12' },
  ];
  assert.deepEqual(locateStops(stops, shuttleCoordinates), [{ stop: stops[2], lat: 35.12, lng: 129.12 }]);
});

test('full route keeps destinations across centers without discarding unmapped timetable rows', async () => {
  const { locateStops, shuttleCoordinates } = await import('../src/services/mapProvider.mjs');
  const rows = [
    { Name: '역 앞', Latitude: 37.4, Longitude: 127.5 },
    { Name: '확인 필요', Latitude: 0, Longitude: 0 },
    { Name: '도착: A센터', Latitude: 37.8, Longitude: 126.7 },
    { Name: '도착: B센터', Latitude: 35.7, Longitude: 128.3 },
  ];
  const mapped = locateStops(rows, shuttleCoordinates);
  assert.deepEqual(mapped.map(p => p.stop), [rows[0], rows[2], rows[3]]);
  assert.equal(rows.length, 4);
});
