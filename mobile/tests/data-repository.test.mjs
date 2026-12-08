import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DataRepository,
  LatestRequestTracker,
  validateCenterCard,
  validateIndexPayload,
} from '../src/services/dataRepository.mjs';
import { formatDistance, sortStopsByDistance } from '../src/services/nearbyStops.ts';

const indexPayload = {
  version: 'abc123',
  centers: {
    KKW1: {
      code: 'KKW1',
      center: { name: '광주1센터 (KKW1)', address: '광주 북구', lat: '35.1', lng: '126.9' },
      shifts: { 주간조: { 광주1: [] } },
    },
  },
};

const centerPayload = {
  code: 'KKW1',
  center: { name: '광주1센터 (KKW1)', address: '광주 북구', lat: '35.1', lng: '126.9' },
  shifts: {
    주간조: {
      광주1: [{ Name: '정류장 A', Time: '07:00', Address: '광주 북구', Latitude: '35.1', Longitude: '126.9' }],
    },
  },
};

function createStorage() {
  const values = new Map();
  return {
    async get(key) { return values.get(key) ?? null; },
    async set(key, value) { values.set(key, value); },
    async remove(key) { values.delete(key); },
  };
}

function jsonResponse(payload, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    async json() { return payload; },
  };
}

test('rejects index payload without a version and center map', () => {
  assert.throws(() => validateIndexPayload({ centers: {} }), /버전/);
  assert.throws(() => validateIndexPayload({ version: 'v1', centers: null }), /센터/);
});

test('accepts a center card with route stop arrays', () => {
  assert.equal(validateCenterCard(centerPayload, 'KKW1').code, 'KKW1');
});

test('loads a center from the network and returns the cached copy offline', async () => {
  let calls = 0;
  const storage = createStorage();
  const repository = new DataRepository({
    baseUrl: 'https://coupangshuttle.pages.dev',
    storage,
    fetcher: async (url) => {
      calls += 1;
      assert.equal(url, 'https://coupangshuttle.pages.dev/data/centers/KKW1.json?v=abc123');
      return jsonResponse(centerPayload);
    },
  });

  const online = await repository.loadCenter('KKW1', 'abc123');
  assert.equal(online.source, 'network');
  assert.equal(online.data.shifts.주간조.광주1[0].Name, '정류장 A');

  const offlineRepository = new DataRepository({
    baseUrl: 'https://coupangshuttle.pages.dev',
    storage,
    fetcher: async () => { throw new Error('offline'); },
  });
  const offline = await offlineRepository.loadCenter('KKW1', 'abc123');
  assert.equal(offline.source, 'cache');
  assert.equal(offline.data.center.name, '광주1센터 (KKW1)');
  assert.equal(calls, 1);
});

test('does not replace a valid cache with an invalid network response', async () => {
  const storage = createStorage();
  const online = new DataRepository({
    baseUrl: 'https://coupangshuttle.pages.dev',
    storage,
    fetcher: async () => jsonResponse(centerPayload),
  });
  await online.loadCenter('KKW1', 'abc123');

  const invalid = new DataRepository({
    baseUrl: 'https://coupangshuttle.pages.dev',
    storage,
    fetcher: async () => jsonResponse({ code: 'KKW1' }),
  });
  const result = await invalid.loadCenter('KKW1', 'abc123');
  assert.equal(result.source, 'cache');
  assert.equal(result.data.shifts.주간조.광주1[0].Time, '07:00');
});

test('latest request tracker marks an earlier center request stale', () => {
  const tracker = new LatestRequestTracker();
  const first = tracker.begin('center');
  const second = tracker.begin('center');
  assert.equal(tracker.isCurrent('center', first), false);
  assert.equal(tracker.isCurrent('center', second), true);
});

test('sorts valid stops by distance and skips malformed coordinate pairs', () => {
  const stops = sortStopsByDistance([
    { Name: '먼 정류장', Time: '07:20', Address: '', Latitude: '35.2', Longitude: '126.9' },
    { Name: '가까운 정류장', Time: '07:00', Address: '', Latitude: '35.1001', Longitude: '126.9' },
    { Name: '좌표 없음', Time: '', Address: '' },
    { Name: '공백 좌표', Time: '', Address: '', Latitude: ' ', Longitude: '' },
    { Name: '범위 밖 좌표', Time: '', Address: '', Latitude: 91, Longitude: 126.9 },
    { Name: '문자가 섞인 좌표', Time: '', Address: '', Latitude: '35.1 N', Longitude: 126.9 },
  ], { latitude: 35.1, longitude: 126.9 });
  assert.deepEqual(stops.map((stop) => stop.Name), ['가까운 정류장', '먼 정류장']);
  assert.equal(formatDistance(920), '920m');
  assert.equal(formatDistance(1250), '1.3km');
});

test('does not cache a stale center response that arrives after its request is cancelled', async () => {
  const storage = createStorage();
  let resumeResponse;
  const repository = new DataRepository({
    storage,
    fetcher: async (url) => {
      if (url.endsWith('v=older')) {
        return new Promise((resolve) => {
          resumeResponse = () => resolve(jsonResponse(centerPayload));
        });
      }
      return jsonResponse({ ...centerPayload, center: { ...centerPayload.center, name: '새 센터 자료' } });
    },
  });
  const controller = new AbortController();
  const stale = repository.loadCenter('KKW1', 'older', controller.signal);
  controller.abort();
  await repository.loadCenter('KKW1', 'newer');
  resumeResponse();
  await assert.rejects(stale, { name: 'AbortError' });

  const offline = new DataRepository({
    storage,
    fetcher: async () => jsonResponse(null, 503),
  });
  const result = await offline.loadCenter('KKW1', 'newer');
  assert.equal(result.data.center.name, '새 센터 자료');
  assert.equal(result.version, 'newer');
});

test('keeps the last valid index available when a refresh fails', async () => {
  const storage = createStorage();
  const online = new DataRepository({ storage, fetcher: async () => jsonResponse(indexPayload) });
  await online.loadIndex();

  const offline = new DataRepository({ storage, fetcher: async () => jsonResponse(null, 503) });
  const result = await offline.loadIndex();
  assert.equal(result.source, 'cache');
  assert.equal(result.data.version, 'abc123');
  assert.equal(result.data.centers.KKW1.center.name, '광주1센터 (KKW1)');
});
