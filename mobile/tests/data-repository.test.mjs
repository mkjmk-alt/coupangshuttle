import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DataRepository,
  LatestRequestTracker,
  validateCenterCard,
  validateIndexPayload,
} from '../src/services/dataRepository.mjs';
import { formatDistance, sortStopsByDistance } from '../src/services/nearbyStops.ts';
import { resolveShuttleUrls } from '../src/services/shuttleLinks.mjs';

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

test('a missing center address does not disable a published timetable', () => {
  const card = { ...centerPayload, code: 'INC34', center: { name: '인천34센터', address: '' } };
  assert.equal(validateCenterCard(card, 'INC34').shifts.주간조.광주1[0].Time, '07:00');
});

test('an empty route cannot hide other published routes, but an empty download is not a center', () => {
  const center = { ...centerPayload, shifts: { 주간조: { ...centerPayload.shifts.주간조, 운휴: [] } } };
  assert.equal(validateCenterCard(center, 'KKW1').shifts.주간조.광주1.length, 1);
  assert.throws(() => validateCenterCard(indexPayload.centers.KKW1, 'KKW1'));
});

test('a late device write cannot replace a more recent timetable', async () => {
  const storage = createStorage();
  const write = storage.set;
  let entered;
  let release;
  const pending = new Promise(resolve => { entered = resolve; });
  const pause = new Promise(resolve => { release = resolve; });
  storage.set = async (key, value) => {
    if (JSON.parse(value).version === 'old') {
      entered();
      await pause;
    }
    await write(key, value);
  };
  const repo = new DataRepository({ storage, fetcher: async () => jsonResponse(centerPayload) });
  const old = repo.loadCenter('KKW1', 'old');
  await pending;
  const current = repo.loadCenter('KKW1', 'current');
  await new Promise(resolve => setImmediate(resolve));
  release();
  await Promise.all([old, current]);
  const offline = new DataRepository({ storage, fetcher: async () => jsonResponse(null, 503) });
  assert.equal((await offline.loadCenter('KKW1')).version, 'current');
});

test('an index with missing or contradictory center metadata cannot replace a usable index', () => {
  for (const centers of [{}, { KKW1: null }, { ANS4: indexPayload.centers.KKW1 },
    { KKW1: { ...indexPayload.centers.KKW1, center: { name: 3 } } }]) {
    assert.throws(() => validateIndexPayload({ version: 'new', centers }));
  }
});

for (const [name, broken] of [
  ['wrong center', { ...centerPayload, code: 'ANS4' }],
  ['empty center', { ...centerPayload, shifts: {} }],
  ['null stop', { ...centerPayload, shifts: { 주간조: { 광주1: [null] } } }],
  ['broken stop text', { ...centerPayload, shifts: { 주간조: { 광주1: [{ Name: '역', Time: '07:00', Address: {} }] } } }],
  ['other center in stop', { ...centerPayload, shifts: { 주간조: { 광주1: [{ Name: '역', Time: '07:00', 'Center (EN)': 'ANS4' }] } } }],
]) {
  test(`protects the last good center copy against ${name}`, async () => {
    let data = centerPayload;
    const repo = new DataRepository({ storage: createStorage(), fetcher: async () => jsonResponse(data) });
    await repo.loadCenter('KKW1', 'abc');
    data = broken;
    const result = await repo.loadCenter('KKW1', 'def');
    assert.equal(result.source, 'cache');
    assert.equal(result.version, 'abc');
    data = null;
    assert.deepEqual((await repo.loadCenter('KKW1')).data, centerPayload);
  });
}

test('storage write failures do not replace fresh network results with stale results', async () => {
  const storage = createStorage();
  const repo = new DataRepository({ storage, fetcher: async url =>
    jsonResponse(url.includes('shuttle_index') ? indexPayload : centerPayload) });
  await repo.loadCenter('KKW1', 'old');
  storage.set = async () => { throw new Error('Disk full'); };
  const result = await repo.loadCenter('KKW1', 'new');
  assert.equal(result.source, 'network');
  assert.equal(result.version, 'new');
  assert.equal(result.cacheWriteFailed, true);
  assert.equal((await repo.loadIndex()).source, 'network');
});

test('a Pages address change still recovers the previous install’s index and timetable offline', async () => {
  let calls = 0;
  const storage = createStorage();
  const repository = new DataRepository({
    baseUrl: 'https://coupangshuttle.pages.dev',
    storage,
    fetcher: async (url) => {
      calls += 1;
      if (url.endsWith('/data/shuttle_index.json')) return jsonResponse(indexPayload);
      assert.equal(url, 'https://coupangshuttle.pages.dev/data/centers/KKW1.json?v=abc123');
      return jsonResponse(centerPayload);
    },
  });

  assert.equal((await repository.loadIndex()).source, 'network');
  const online = await repository.loadCenter('KKW1', 'abc123');
  assert.equal(online.source, 'network');
  assert.equal(online.data.shifts.주간조.광주1[0].Name, '정류장 A');

  assert.ok(await storage.get('shuttle-index-cache-v1'));
  assert.ok(await storage.get('shuttle-center-cache-v1:KKW1'));
  const requests = [];
  const offlineRepository = new DataRepository({
    baseUrl: resolveShuttleUrls().data,
    storage,
    fetcher: async url => { requests.push(url); throw new Error('offline'); },
  });
  const index = await offlineRepository.loadIndex();
  assert.equal(index.source, 'cache');
  assert.deepEqual(index.data, indexPayload);
  const offline = await offlineRepository.loadCenter('KKW1', 'abc123');
  assert.equal(offline.source, 'cache');
  assert.equal(offline.data.center.name, '광주1센터 (KKW1)');
  assert.equal(calls, 2);
  assert.deepEqual(requests, [
    'https://shuttlemap.pages.dev/data/shuttle_index.json',
    'https://shuttlemap.pages.dev/data/centers/KKW1.json?v=abc123',
  ]);
});

test('does not replace a valid cache with an invalid network response', async () => {
  const storage = createStorage();
  const online = new DataRepository({
    baseUrl: resolveShuttleUrls().data,
    storage,
    fetcher: async () => jsonResponse(centerPayload),
  });
  await online.loadCenter('KKW1', 'abc123');

  const invalid = new DataRepository({
    baseUrl: resolveShuttleUrls().data,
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

test('refreshes distinct comparison centers and labels cached and unavailable ones separately', async () => {
  const storage = createStorage();
  const prime = new DataRepository({ storage, fetcher: async () => jsonResponse(centerPayload) });
  await prime.loadCenter('KKW1', 'old');
  const calls = [];
  const repo = new DataRepository({ storage, fetcher: async url => {
    calls.push(url);
    return url.includes('KKW5')
      ? jsonResponse({ ...centerPayload, code: 'KKW5' })
      : jsonResponse(null, 503);
  } });
  assert.equal(typeof repo.loadCenters, 'function');
  const result = await repo.loadCenters(['KKW1', 'KKW5', 'KKW1', 'INC34'], 'new');
  assert.equal(result.KKW1.source, 'cache');
  assert.equal(result.KKW1.version, 'old');
  assert.equal(result.KKW5.source, 'network');
  assert.equal(result.KKW5.version, 'new');
  assert.equal(result.INC34.source, 'error');
  assert.deepEqual(calls.sort(), ['/data/centers/INC34.json?v=new', '/data/centers/KKW1.json?v=new', '/data/centers/KKW5.json?v=new']);
});

test('cancelling a comparison never reports missing centers', async () => {
  const repo = new DataRepository({ storage: createStorage(), fetcher: async () => jsonResponse(centerPayload) });
  const controller = new AbortController();
  assert.equal(typeof repo.loadCenters, 'function');
  const pending = repo.loadCenters(['KKW1', 'INC34'], 'new', controller.signal);
  controller.abort();
  await assert.rejects(pending, { name: 'AbortError' });
});

test('a stalled center falls back to its cache without losing the comparison', async () => {
  const storage = createStorage();
  await new DataRepository({ storage, fetcher: async () => jsonResponse(centerPayload) }).loadCenter('KKW1', 'old');
  const repo = new DataRepository({ storage, timeoutMs: 15, fetcher: async (url, { signal }) => {
    if (url.includes('KKW5')) return jsonResponse({ ...centerPayload, code: 'KKW5' });
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => resolve(jsonResponse(centerPayload)), 120);
      signal?.addEventListener('abort', () => {
        clearTimeout(timer);
        reject(new DOMException('aborted', 'AbortError'));
      });
    });
  } });
  const loaded = await repo.loadCenters(['KKW1', 'KKW5'], 'recent');
  assert.equal(loaded.KKW1.source, 'cache');
  assert.equal(loaded.KKW5.source, 'network');
});
