import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';

// Resolve the two Next.js import forms when running this handler directly in Node.
const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (specifier.startsWith('@/utils/')) {
      return next(new URL('../' + specifier.slice(2) + '.ts', import.meta.url).href, context);
    }
    return next(specifier === 'next/server' ? 'next/server.js' : specifier, context);
  },
});
const { POST } = await import('../app/api/save-data/route.ts');
hooks.deregister();

const first = {
  'Center (EN)': 'FC', Shift: '주간조', 'Route Name': '노선', Order: 1, Type: 'Stop',
  Name: '출발', Time: '06:15', Address: '', Latitude: '', Longitude: '',
};
const second = { ...first, Order: 2, Name: '도착', Time: '07:40' };
const center = stops => ({ FC: { code: 'FC', center: {}, shifts: { 주간조: { 노선: stops } } } });
const admin = async payload => POST(new Request('https://example.test/api/save-data', {
  method: 'POST', headers: { 'x-editor-key': 'local-only' }, body: JSON.stringify(payload),
}));

function fakeRepository(t, files = {}) {
  const original = process.env;
  process.env = { ...original, GITHUB_TOKEN: 'local-only', EDITOR_KEY: 'local-only' };
  t.after(() => { process.env = original; });
  const writes = {};
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    const name = new URL(url).pathname.split('/').pop();
    if (init.method === 'PUT') {
      writes[name] = Buffer.from(JSON.parse(init.body).content, 'base64').toString('utf8');
      return Response.json({});
    }
    assert.equal(init.headers.Authorization, 'Bearer local-only');
    if (init.headers.Accept !== 'application/vnd.github.raw+json') return Response.json({ sha: 'fake' });
    return files[name] ? Response.json(files[name]) : new Response(null, { status: 404 });
  });
  return writes;
}

test('queued edits reject a new reversal and allow address-only repair of an unknown time', async t => {
  const writes = fakeRepository(t);
  const change = (previousStops, stops) => admin({ type: 'manual', changes: [
    { fc: 'FC', shift: '주간조', route: '노선', previousStops, stops },
  ] });
  const bad = await change([first, second], [{ ...first, Time: '08:00' }, second]);
  assert.equal(bad.status, 400);
  assert.deepEqual(writes, {});
  const unknown = { ...first, Time: '' };
  const good = await change([unknown, second], [{ ...unknown, Address: '확인한 주소' }, second]);
  assert.equal(good.status, 200);
  const accepted = await good.json();
  assert.equal(accepted.queued, true);
  assert.ok(Object.hasOwn(writes, accepted.requestId + '.json'));
  const queue = JSON.parse(Object.values(writes)[0]);
  assert.equal(queue.changes[0].stops[0].Time, '');
  assert.equal(queue.changes[0].stops[0].Address, '확인한 주소');
});

async function merge(t, base, official, current) {
  const writes = fakeRepository(t, {
    'shuttle_base.json': center(base), 'shuttle_update.json': center(official),
    'shuttle_manual.json': center(current), 'shuttle_data.json': center(current),
  });
  assert.equal((await admin({ type: 'merge' })).status, 200);
  return writes;
}

test('replaying an already applied official extraction leaves later corrections and timestamps untouched', async t => {
  const official = center([first, second]);
  const corrected = center([{ ...first, Time: '06:14' }, second]);
  const writes = fakeRepository(t, {
    'shuttle_base.json': official, 'shuttle_update.json': official,
    'shuttle_manual.json': corrected, 'shuttle_data.json': corrected,
  });
  const response = await admin({ type: 'merge' });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).unchanged, true);
  assert.deepEqual(writes, {});
});

test('the manual merge timestamp cannot replace the verified source time', async t => {
  const meta = {
    sourceRunId: '20261219_1630', sourceStartedAt: '2026-12-19 16:30',
    sourceSha256: 'b'.repeat(64), lastAutoDeploy: '2026-12-19 17:21',
  };
  const writes = fakeRepository(t, {
    'shuttle_base.json': center([first]), 'shuttle_update.json': center([{ ...first, Time: '06:20' }]),
    'shuttle_data.json': center([first]), 'shuttle_meta.json': meta,
  });
  assert.equal((await admin({ type: 'merge' })).status, 200);
  const saved = JSON.parse(writes['shuttle_meta.json']);
  for (const [key, value] of Object.entries(meta)) assert.equal(saved[key], value);
  assert.ok(saved.lastManualChange);
  assert.equal(saved.lastUpdated, saved.lastManualChange);
});

test('editor merge keeps the official departure sequence and preserves the corrected address', async t => {
  const newTime = { ...second, Time: '06:23' };
  const edited = { ...first, Time: '07:30', Address: '주소 보완' };
  const writes = await merge(t, [first, second], [first, newTime], [edited, second]);
  assert.deepEqual(JSON.parse(writes['shuttle_data.json']), center([{ ...edited, Time: '06:15' }, newTime]));
  const [record] = JSON.parse(writes['shuttle_changelog.json']).entries;
  assert.deepEqual(record.timeChanges.map(({ name, previous, current }) => [name, previous, current]), [
    ['출발', '07:30', '06:15'], ['도착', '07:40', '06:23'],
  ]);
});

test('editor merge preserves location fixes across a photo update and keeps large files compact', async t => {
  const changed = { ...first, 'Image URL': 'https://example.test/stop.jpg' };
  const location = { Latitude: '37.5', Longitude: '126.8' };
  const writes = await merge(t, [first], [changed], [{ ...first, ...location }]);
  assert.equal(writes['shuttle_base.json'].trim(), JSON.stringify(center([changed])));
  assert.equal(writes['shuttle_data.json'].trim(), JSON.stringify(center([{ ...changed, ...location }])));
});

test('editor records a revised boarding description independently of time changes', async t => {
  const old = { ...first, Name: '버스정류장 10m앞', Address: '평택시 합정동 977' };
  const revised = { ...old, Name: '버스정류장 10m뒤', Latitude: '36.989853', Longitude: '127.111681' };
  const writes = await merge(t, [old], [revised], [old]);
  const [entry] = JSON.parse(writes['shuttle_changelog.json']).entries;
  assert.deepEqual(entry.timeChanges, []);
  assert.deepEqual(entry.boardingChanges, [
    { fc: 'FC', shift: '주간조', route: '노선', order: 1, time: old.Time, previous: old.Name, current: revised.Name },
  ]);
  assert.equal(entry.boardingChangesTruncated, false);
});

test('a newly issued timetable cannot inherit only the first stop from an old adjusted schedule', async t => {
  const official = [first, { ...second, Time: '06:30' }];
  const current = [{ ...first, Time: '06:10' }, { ...second, Time: '06:20' }];
  const writes = await merge(t, [first, second], official, current);
  assert.deepEqual(JSON.parse(writes['shuttle_data.json']), center(official));
});

test('a separate time update leaves an entire non-conflicting correction intact', async t => {
  const third = { ...second, Order: 3, Name: '센터', Time: '07:55' };
  const official = [first, second, { ...third, Time: '07:56' }];
  const current = [{ ...first, Time: '06:10' }, { ...second, Time: '07:35' }, third];
  const writes = await merge(t, [first, second, third], official, current);
  assert.deepEqual(JSON.parse(writes['shuttle_data.json']), center([...current.slice(0, 2), official[2]]));
});

test('editor merge blocks missing or empty centers before any writes', async t => {
  const official = center([first]);
  const current = { ...official, B: { ...official.FC, code: 'B' } };
  const writes = fakeRepository(t, {
    'shuttle_base.json': current, 'shuttle_update.json': official, 'shuttle_data.json': current,
  });
  assert.equal((await admin({ type: 'merge' })).status, 400);
  assert.deepEqual(writes, {});
  official.B = { code: 'B', shifts: { day: { r: [] } } };
  assert.equal((await admin({ type: 'merge' })).status, 400);
  assert.deepEqual(writes, {});
});

test('editor recomputes both adjacent distances with final coordinates and retains passenger guidance', async t => {
  const original = [first, second, { ...first, Name: '센터', Order: 3, Time: '07:45' }].map((s, i) => ({
    ...s, Latitude: String(37 + i / 100), Longitude: i === 1 ? '12' : '127',
    'Distance (km)': 9000, 'Naver Map': 'old', Remarks: '현실 불가능한 속도 (시속 9000km/h 예상)',
  }));
  const repaired = [...original];
  repaired[1] = { ...original[1], Longitude: '127', Remarks: '참고 위치 · 안내를 확인하세요.' };
  const official = original.map(s => ({ ...s, 'Naver Map': 'new' }));
  const writes = await merge(t, original, official, repaired);
  const result = JSON.parse(writes['shuttle_data.json']).FC.shifts.주간조.노선;
  assert.deepEqual(result.map(s => s['Distance (km)']), [0, 1.11, 1.11]);
  assert.equal(result[1].Remarks, repaired[1].Remarks);
  assert.ok(result[1]['Naver Map'].endsWith('37.01,127'));
  assert.doesNotMatch(result[2].Remarks, /속도/);
});

test('deployment status and retries require editor authentication and a well-formed receipt id', async t => {
  const writes = fakeRepository(t);
  for (const type of ['deployment','retry']) {
    const anonymous = await POST(new Request('https://example.test/api/save-data', {
      method: 'POST', body: JSON.stringify({type, id: 'invalid'}),
    }));
    assert.equal(anonymous.status, 401);
    assert.equal((await admin({type, id: 'invalid'})).status, 400);
    const id = '2026-12-23T12-27-01-000Z-7f8242df-7836-4526-a73d-4872ab727672';
    assert.equal((await admin({type, id})).status, 500);
  }
  assert.deepEqual(writes, {});
});

test('invalid batches are rejected without issuing queue writes', async t => {
  const writes = fakeRepository(t);
  const patch = { fc: 'FC', shift: '주간조', route: '노선', previousStops: [first], stops: [] };
  assert.equal((await admin({type: 'manual', changes: [patch, patch]})).status, 400);
  assert.equal((await admin({type: 'manual', changes: [patch], note: '가'.repeat(210000)})).status, 413);
  assert.deepEqual(writes, {});
});
