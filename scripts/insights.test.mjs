import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { readFileSync } from 'node:fs';

const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (specifier === '@cloudflare/next-on-pages') {
      return {
        shortCircuit: true,
        url: 'data:text/javascript,export function getRequestContext(){return {env:globalThis.testBindings}}',
      };
    }
    if (specifier.startsWith('@/utils/'))
      return next(new URL('../' + specifier.slice(2) + '.ts', import.meta.url).href, context);
    return next(specifier, context);
  },
});
const api = await import('../app/api/insights/route.ts');
const admin = await import('../app/api/editor/insights/route.ts');
const { kstDay, addDays, visitKind, summarize, rankOffers, productInfo, periodSummary } = await import('../utils/insights.ts');
hooks.deregister();

const url = 'https://example.test';
const key = 'only-for-local-tests';
function request(method, data, auth = false, origin = url) {
  return new Request(url + '/api/insights', {
    method,
    headers: { 'content-type': 'application/json', origin, ...(auth ? { 'x-editor-key': key } : {}) },
    body: data ? JSON.stringify(data) : undefined,
  });
}
const read = () =>
  admin.GET(new Request(url + '/api/editor/insights?days=14', { headers: { 'x-editor-key': key } }));
const save = (payload) => admin.PUT(request('PUT', payload, true));
const send = (payload) => api.POST(request('POST', payload));

function testDatabase() {
  const db = new DatabaseSync(':memory:');
  return {
    prepare(sql) {
      const stmt = db.prepare(sql);
      let params = [];
      return {
        bind(...args) {
          params = args;
          return this;
        },
        async all() {
          return { results: stmt.all(...params), success: true };
        },
        async run() {
          return { meta: stmt.run(...params), success: true };
        },
      };
    },
    batch(queries) {
      return Promise.all(queries.map((q) => q.all()));
    },
  };
}

test('comparison works without a timer, local storage, external visit or ad messages', () => {
  const home = readFileSync('components/ShuttleExplorer.tsx', 'utf8');
  assert.doesNotMatch(
    home,
    /compare_unlocked_until|handleAdSuccess|showAdModal|link\.coupang\.com|SHOW_REWARD_AD/,
  );
  assert.match(home, /setCompareMode\(true\)/);
  assert.doesNotMatch(readFileSync('app/privacy/page.tsx', 'utf8'), /비교 기능의 일시 해제/);
});

test('Korean days and anonymous visits distinguish page, session and returning browser', () => {
  const now = Date.parse('2026-12-18T15:00:00Z');
  assert.equal(kstDay(now), '2026-12-19');
  assert.equal(addDays('2024-03-01', -1), '2024-02-29');
  assert.equal(visitKind(now, null), 'first');
  assert.equal(visitKind(now, now - 1), 'return');
  assert.equal(visitKind(now + 60000, now), 'page');
  assert.equal(visitKind(now + 1800000, now), 'session');
  assert.equal(visitKind(now, now - 31 * 86400000), 'first');
});

test('only valid events, separate private settings and real amounts, no writes without auth', async (t) => {
  const old = process.env;
  process.env = { ...old, NODE_ENV: 'production', EDITOR_KEY: key, SHUTTLE_CENTER_CODES: 'KKW1,ANS4' };
  globalThis.testBindings = {};
  t.after(() => {
    process.env = old;
    delete globalThis.testBindings;
  });
  assert.equal((await admin.GET(request('GET'))).status, 401);
  assert.equal((await admin.PUT(request('PUT', {}))).status, 401);
  assert.equal((await read()).status, 503);
  assert.equal((await send({ kind: 'start' })).status, 503);
  const fallback = await (await api.GET()).json();
  assert.equal(fallback.offers.length, 0, 'fail closed when the operator settings cannot be checked');
  assert.equal(fallback.slot, '');
  process.env.NODE_ENV = 'development';
  const preview = await (await api.GET()).json();
  assert.deepEqual(
    preview.offers.slice(0, 6).map((o) => o.id),
    ['snack', 'battery', 'socks', 'winter', 'summer', 'rest'],
  );
  assert.equal(preview.slot, '');
  process.env.NODE_ENV = 'production';
  globalThis.testBindings.SKIP_DB = testDatabase();
  const { offers } = await (await api.GET()).json();
  assert.equal(offers.length, 70);
  assert.equal(new Set(offers.map((o) => o.url)).size, 70);
  assert.equal(new Set(offers.map((o) => o.id)).size, 70);
  assert.equal(new Set(offers.map((o) => o.title)).size, 70);
  assert.ok(offers.every((o) => o.title.length <= 24 && o.description.length <= 56));
  for (const offer of offers) assert.match(offer.url, /^https:\/\/link\.coupang\.com\/a\/[A-Za-z0-9_-]+$/);
  assert.equal(rankOffers(offers, '주간조', 12)[0].id, 'winter');
  assert.equal(rankOffers(offers, '주간조', 7)[0].id, 'summer');
  assert.equal(rankOffers(offers, '야간조', 12)[1].id, 'battery');
  const group = (name) => offers.filter((o) => productInfo[o.id].group === name);
  assert.equal(group('한입 간식').length, 17);
  assert.deepEqual(group('KCs 안전화').map((o) => [o.title, o.description.split('KCs ')[1]]), [
    ['K2-36 안전화', '17-AV4CR-0141'],
    ['K2-14 안전화', '17-AV4CR-0140'],
    ['K2-11 안전화', '17-AV4CR-0139'],
  ]);
  const initial = await (await read()).json();
  const oldConfig = structuredClone(initial.settings);
  oldConfig.offers = oldConfig.offers.filter((o) =>
    ['snack', 'battery', 'socks', 'winter', 'summer', 'rest', 'extra'].includes(o.id),
  );
  oldConfig.offers[0].title = '기존 제목';
  oldConfig.offers[1].enabled = false;
  const originalDb = globalThis.testBindings.SKIP_DB;
  const legacyDb = testDatabase();
  await legacyDb.prepare('CREATE TABLE shuttle_daily (day TEXT, kind TEXT, dimension TEXT, count INTEGER)').run();
  await legacyDb
    .prepare('CREATE TABLE shuttle_reports (id TEXT PRIMARY KEY,revision INTEGER,value TEXT,updated TEXT)')
    .run();
  await legacyDb
    .prepare("INSERT INTO shuttle_reports VALUES ('settings',1,?,'')")
    .bind(JSON.stringify(oldConfig))
    .run();
  globalThis.testBindings.SKIP_DB = legacyDb;
  const expanded = await (await read()).json();
  assert.equal(expanded.settings.offers.length, 71);
  assert.equal(expanded.settings.offers[0].title, '기존 제목');
  assert.equal(expanded.settings.offers[1].enabled, false);
  assert.equal((await save({ settings: expanded.settings, revision: 1 })).status, 200);
  const existing = structuredClone(initial.settings);
  existing.offers = existing.offers.filter((o) => !['한입 간식', 'KCs 안전화'].includes(productInfo[o.id].group));
  assert.equal(existing.offers.length, 51);
  existing.offers[10].enabled = false;
  existing.offers[20].title = '수정된 기존 상품';
  await legacyDb.prepare("UPDATE shuttle_reports SET value=? WHERE id='settings'").bind(JSON.stringify(existing)).run();
  const upgraded = await (await read()).json();
  assert.deepEqual(upgraded.settings.offers.slice(0, 51), existing.offers);
  assert.equal(upgraded.settings.offers.filter((o) => o.enabled).length, 69);
  assert.equal((await save({ settings: upgraded.settings, revision: upgraded.revision })).status, 200);
  assert.deepEqual((await (await read()).json()).settings.offers, upgraded.settings.offers);
  globalThis.testBindings.SKIP_DB = originalDb;
  const settings = initial.settings;
  const allEnabled = structuredClone(settings);
  allEnabled.offers.forEach((o) => (o.enabled = true));
  assert.equal((await save({ settings: allEnabled, revision: 0 })).status, 400);
  const update = () => save({ settings, revision: initial.revision });
  assert.equal(initial.rows.length, 0);
  assert.equal(initial.income.length, 0);
  assert.equal((await api.POST(request('POST', { kind: 'center', key: 'x'.repeat(600) }))).status, 400);
  assert.equal(
    (await admin.GET(new Request(url + '/api/editor/insights?days=365', { headers: { 'x-editor-key': key } })))
      .status,
    400,
  );
  assert.equal(
    (
      await admin.GET(
        new Request(url + '/api/editor/insights?to=' + addDays(kstDay(), 1), { headers: { 'x-editor-key': key } }),
      )
    ).status,
    400,
  );
  assert.equal((await api.GET()).headers.get('cache-control'), 'private, no-store');
  assert.equal((await api.POST(request('POST', { kind: 'start' }, false, 'https://other.test'))).status, 403);
  for (const bad of [
    { kind: 'center', key: 'INVENTED' },
    { kind: 'view', key: 'user@example.org' },
    { kind: 'click', key: 'https://example.org' },
    { kind: 'click', key: 'toString' },
    { kind: 'start', count: 5000 },
    { kind: 'income' },
    { kind: 'center', key: 'KKW1', route: 'private' },
    { kind: 'view', key: 'page', ip: 'address' },
  ]) {
    assert.equal((await send(bad)).status, 400);
  }
  for (const event of [
    { kind: 'view', key: 'first' },
    { kind: 'view', key: 'return' },
    { kind: 'view', key: 'page' },
    { kind: 'view', key: 'session' },
    { kind: 'center', key: 'KKW1' },
    { kind: 'center', key: 'KKW1' },
    { kind: 'start' },
    { kind: 'compare' },
    { kind: 'impression', key: 'snack' },
    { kind: 'click', key: 'snack' },
  ]) {
    assert.equal((await send(event)).status, 204, JSON.stringify(event));
  }
  const second = settings.offers.find((item) => item.id === 'battery');
  second.enabled = true;
  for (const invalid of [
    '',
    'javascript:alert(0)',
    'https://link.coupang.com.bad.com/a/ad',
    'https://other@link.coupang.com/a/a',
    'https://link.coupang.com/invalid',
    'https://link.coupang.com/a/a?url=bad',
  ]) {
    second.url = invalid;
    assert.equal((await update()).status, 400);
  }
  second.url = 'https://link.coupang.com/a/exampleBattery';
  settings.offers.find((item) => item.id === 'winter').enabled = false;
  settings.adsense = true;
  assert.equal((await update()).status, 400, 'missing approval and slot');
  settings.approval = 'ready';
  settings.slot = '1234567890';
  assert.equal((await update()).status, 200);
  assert.equal((await update()).status, 409, 'stale editor cannot overwrite another editor');
  const published = await (await api.GET()).json();
  assert.deepEqual(Object.keys(published).sort(), ['offers', 'slot']);
  assert.equal(published.slot, '1234567890');
  assert.equal(published.offers.length, 69);
  assert.ok(!published.offers.some((o) => o.id === 'winter' || o.id === 'extra'));
  assert.equal(published.offers.find((o) => o.id === 'battery').url, second.url);
  assert.equal(rankOffers(published.offers, '야간조', 12)[0].id, 'battery');
  const date = kstDay();
  const day = { date, orders: 2, clicks: 20, partners: 2100, adsense: 1000 };
  for (const bad of [
    { date: '2026-02-31' },
    { date: addDays(date, 1) },
    { partners: -1 },
    { orders: 1.5 },
    { adsense: '1000' },
  ]) {
    assert.equal((await save({ income: { ...day, ...bad }, revision: 0 })).status, 400);
  }
  assert.equal((await save({ income: day, revision: 0 })).status, 200);
  assert.equal((await save({ income: day, revision: 0 })).status, 409);
  const result = await (await read()).json();
  assert.equal(result.income.length, 1);
  const totals = summarize(result.rows, result.income);
  assert.equal(totals.sessions, 3);
  assert.equal(totals.views, 4);
  assert.equal(totals.visitors, 2);
  assert.equal(totals.returning, 1);
  assert.equal(totals.centers.KKW1, 2);
  assert.equal(totals.partners, 2100);
  assert.equal(totals.total, 3100);
  assert.equal(totals.orders, 2);
  assert.equal(totals.clicks, 1);
  assert.equal(totals.reportClicks, 20);
  assert.equal(totals.compared, 1);
  assert.equal(totals.started, 1);
  assert.equal((await save({ income: { ...day, partners: 0 }, revision: result.income[0].revision })).status, 200);
  assert.equal((await (await read()).json()).income[0].partners, 0);
  const settingsAfter = result.settings;
  settingsAfter.enabled = false;
  assert.equal((await save({ settings: settingsAfter, revision: result.revision })).status, 200);
  assert.deepEqual((await (await api.GET()).json()).offers, []);
  const previous = await (await read()).json();
  const trial = previous.settings;
  assert.equal(trial.survey, false);
  assert.equal(trial.sponsor.enabled, false);
  assert.equal((await send({ kind: 'survey', key: 'yes' })).status, 400);
  assert.equal((await send({ kind: 'coupon', key: 'KKW1' })).status, 400);
  trial.survey = true;
  trial.sponsor = {
    enabled: true,
    center: 'KKW1',
    name: '테스트 가게',
    detail: '아침 할인',
    code: '아침 21',
    from: date,
    to: addDays(date, 3),
  };
  const change = (patch) =>
    save({ settings: { ...trial, sponsor: { ...trial.sponsor, ...patch } }, revision: previous.revision });
  for (const invalid of [
    { center: 'UNKNOWN' },
    { name: '' },
    { to: addDays(date, -1) },
    { code: 'http://invalid' },
    { from: '2024-02-31' },
  ]) {
    assert.equal((await change(invalid)).status, 400);
  }
  assert.equal((await change({})).status, 200);
  const exposed = await (await api.GET()).json();
  assert.equal(exposed.survey, true);
  assert.equal(exposed.sponsor.code, '아침 21');
  assert.equal((await send({ kind: 'survey', key: 'yes' })).status, 204);
  assert.equal((await send({ kind: 'survey', key: 'email@example.com' })).status, 400);
  assert.equal((await send({ kind: 'coupon', key: 'ANS4' })).status, 400);
  assert.equal((await send({ kind: 'coupon', key: 'KKW1' })).status, 204);
  const before = await (await read()).json();
  assert.equal(before.previous.from, addDays(date, -27));
  assert.equal(before.previous.to, addDays(date, -14));
  trial.sponsor.from = addDays(date, 1);
  assert.equal((await save({ settings: trial, revision: before.revision })).status, 200);
  assert.equal((await (await api.GET()).json()).sponsor, undefined);
  assert.equal((await send({ kind: 'coupon', key: 'KKW1' })).status, 400);
  assert.equal(
    (await save({ income: { ...day, sponsorship: 2300, redemptions: 3 }, revision: before.income[0].revision }))
      .status,
    200,
  );
  assert.equal((await save({ income: { ...day, date: addDays(date, -14) }, revision: 0 })).status, 200);
  const after = await (await read()).json();
  const sums = summarize(after.rows, after.income);
  assert.equal(sums.total, 5400);
  assert.equal(sums.redemptions, 3);
  assert.equal(sums.survey.yes, 1);
  assert.equal(sums.coupons.KKW1, 1);
  assert.equal(after.previous.stats.partners, 2100);
  assert.equal(periodSummary(after.rows, after.income).perThousand, 700000);
  assert.equal(periodSummary([], after.income).perThousand, null);
  assert.equal(periodSummary(after.rows, [{ ...day, partners: 0 }]).perThousand, 0);
  process.env.SHUTTLE_CENTER_CODES = 'ANS4';
  const removedCenter = await (await read()).json();
  assert.equal(removedCenter.settings.sponsor.enabled, false);
  assert.equal(removedCenter.settings.sponsor.center, '');
  assert.equal(removedCenter.settings.survey, true);
  assert.equal(removedCenter.income.length, 1);
});
