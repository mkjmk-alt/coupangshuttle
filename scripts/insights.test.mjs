import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { campaignFrom, campaignReport, readCampaign } from '../utils/campaigns.ts';
import { mapHealth, mapWarnings, mapSite } from '../utils/mapHealth.ts';
import { completedSessions, deviceGroup, hourlyKey, visitTrends } from '../utils/visitAnalytics.ts';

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
const {
  kstDay, addDays, visitKind, summarize, rankOffers, featuredOffers, filterOffers, offerGroups,
  productInfo, periodSummary, createOfferTracker,
} = await import('../utils/insights.ts');
const {
  classifyReferrer, advanceTraffic, restoreTraffic, readTrafficKey, trafficReport, orderedCounts, trafficCsv,
} = await import('../utils/insightsTraffic.ts');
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

test('the timetable offers a snack and work shoes, filling missing slots from the active catalog', () => {
  const product = (id, enabled = true) => ({ id, enabled, url: 'https://example.test/' + id });
  const preview = (...offers) => featuredOffers(rankOffers(offers, '야간조', 12), '야간조', '2026-12-01').map((o) => o.id);
  assert.deepEqual(preview(product('winter'), product('battery'), product('k236'), product('choco')), ['choco', 'k236']);
  assert.deepEqual(preview(product('choco', false), product('k236', false), product('twist'), product('k214')), ['twist', 'k214']);
  assert.deepEqual(preview(product('winter'), product('choco'), { ...product('k236'), url: '' }), ['choco', 'winter']);
  assert.deepEqual(preview(product('battery'), product('winter'), product('socks')), ['winter', 'battery']);
  assert.deepEqual(preview(product('k214')), ['k214']);
  assert.deepEqual(preview(product('twist', false)), []);
});

test('first clicks use only seen products in the same placement and KST day, preserving legacy totals', () => {
  const tracker = createOfferTracker();
  const day = '2026-12-21';
  const key = 'featured:choco';
  assert.equal(tracker.click(key, day), 'click', 'below the visibility threshold');
  assert.equal(tracker.impression(key, day), true);
  assert.equal(tracker.click(key, day), 'firstClick');
  assert.equal(tracker.impression(key, day), false, 'same card after filtering or reopening');
  assert.equal(tracker.click(key, day), 'click');
  assert.equal(tracker.impression('catalog:choco', day), true);
  assert.equal(tracker.click('catalog:choco', day), 'firstClick');
  assert.equal(tracker.impression(key, addDays(day, 1)), true);
  assert.equal(tracker.click(key, addDays(day, 1)), 'firstClick');
  const legacy = [
    { day, kind: 'click', key: 'choco', count: 7 },
    { day, kind: 'impression', key: 'choco', count: 5 },
  ];
  assert.equal(periodSummary(legacy, []).measuredImpressions, 0);
  const rows = [
    ...legacy,
    { day, kind: 'impression', key, count: 1 },
    { day, kind: 'firstClick', key, count: 1 },
    { day, kind: 'click', key, count: 1 },
    { day, kind: 'impression', key: 'catalog:choco', count: 3 },
    { day, kind: 'firstClick', key: 'catalog:choco', count: 2 },
  ];
  const s = summarize(rows, []);
  assert.deepEqual(s.offers.choco, { impressions: 9, clicks: 11, measuredImpressions: 4, firstClicks: 3 });
  assert.deepEqual(s.placements.featured, { impressions: 1, clicks: 2, measuredImpressions: 1, firstClicks: 1 });
  const period = periodSummary(rows, []);
  assert.equal(period.clicks, 11);
  assert.equal(period.firstClicks / period.measuredImpressions, 0.75);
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

test('traffic origin is a coarse allowlisted label, never a URL or keyword', () => {
  const own = 'https://example.test';
  for (const [referrer, source] of [
    ['https://www.google.co.kr/search?q=test-private', 'google'],
    ['https://www.google.com/', 'google'],
    ['https://m.search.naver.com/search.naver?query=test-private', 'naver'],
    ['https://search.naver.com/', 'naver'],
    ['https://m.search.daum.net/', 'search'],
    ['https://www.bing.com/search?q=test-private', 'search'],
    ['https://duckduckgo.com/', 'search'],
    ['https://www.google.com.example.org/', 'other'],
    ['https://mail.google.com/', 'other'],
    ['https://blog.naver.com/', 'other'],
    ['https://notnaver.com/', 'other'],
    ['https://example.test/centers/CODE', 'direct'],
    ['not a url', 'direct'],
    ['', 'direct'],
  ]) {
    const label = classifyReferrer(referrer, own);
    assert.equal(label, source);
    const displayed = advanceTraffic(null, Date.now(), label, 'detail');
    assert.doesNotMatch(JSON.stringify(displayed), /private|example|https|query|CODE/);
    assert.ok(displayed.keys.every((key) => readTrafficKey(key)));
  }
});

test('one tab follows independent actions and the ordered path without counting repeat visits', () => {
  const now = Date.parse('2026-12-21T10:00:00+09:00');
  const day = kstDay(now);
  const rows = [];
  let visit = null;
  function add(action, at = now, source = 'direct') {
    const next = advanceTraffic(restoreTraffic(JSON.stringify(visit)), at, source, action);
    visit = next.visit;
    for (const key of next.keys) {
      assert.ok(readTrafficKey(key));
      rows.push({ day: kstDay(at), kind: 'traffic', key, count: 1 });
    }
    return next.keys;
  }
  assert.deepEqual(add(undefined, now, 'google'), ['google:entry']);
  assert.deepEqual(add(undefined), []);
  for (const stage of ['route', 'affiliate', 'detail', 'detail', 'map', 'map', 'stops', 'route', 'affiliate', 'affiliate']) add(stage);
  const continuous = trafficReport(rows, day, day).totals.google;
  assert.equal(continuous.visits, 1);
  assert.deepEqual(continuous.reached, { detail: 1, map: 1, stops: 1, route: 1, affiliate: 1 });
  assert.deepEqual(continuous.events, { detail: 2, map: 2, stops: 1, route: 2, affiliate: 3 });
  assert.deepEqual(orderedCounts(continuous), [1, 1, 1, 1, 1]);
  assert.equal(continuous.steps.map, 1);
  assert.equal(continuous.steps.stops, 0);
  assert.deepEqual(add('route', now + 30 * 60000), ['direct:entry', 'direct:route:first']);
  assert.equal(visit.source, 'direct');
  const beforeMidnight = Date.parse('2026-12-21T23:59:59+09:00');
  add('detail', beforeMidnight, 'naver');
  add('stops', beforeMidnight);
  assert.deepEqual(add('affiliate', beforeMidnight + 1000), ['direct:entry', 'direct:affiliate:first']);
  const report = trafficReport([...rows,
    { day, kind: 'view', key: 'first', count: 50 },
    { day, kind: 'traffic', key: 'other-unknown:entry', count: 20 },
  ], day, addDays(day, 1));
  assert.deepEqual(orderedCounts(report.totals.naver), [1, 1, 1, 0, 0]);
  assert.deepEqual(orderedCounts(report.totals.all), [4, 2, 2, 1, 1]);
  assert.equal(report.days.get(day).all.visits, 3);
  assert.equal(report.days.get(addDays(day, 1)).direct.events.affiliate, 1);
  const csv = trafficCsv(report);
  assert.equal(csv.length, 11);
  assert.ok(csv.every((line) => line.length === csv[0].length));
  assert.deepEqual(csv[1], [day, '구글', 1, 1, 1, 1, 1, 1, 2, 2, 1, 2, 3, 1, 1, 1, 1]);
  assert.equal(restoreTraffic('invalid'), null);
  assert.equal(restoreTraffic(JSON.stringify({ ...visit, seen: ['private'] })), null);
  assert.equal(restoreTraffic(JSON.stringify({ ...visit, source: 'https://example.org/' })), null);
  assert.deepEqual(restoreTraffic(JSON.stringify({ ...visit, extra: 'unwanted' })), visit);
});

test('a behavior only converts once after a result, independently per action, with inactivity and midnight resets', () => {
  const at = Date.parse('2026-12-20T20:12:00+09:00');
  let state;
  const action = (name, time = at) => {
    const result = advanceTraffic(restoreTraffic(JSON.stringify(state)), time, 'google', name);
    state = result.visit;
    return result.behavior;
  };
  assert.equal(action('share'), 'share');
  action('route');
  for (const [name, key] of [['save', 'saved'], ['directions', 'directed'], ['share', 'shared']]) {
    assert.equal(action(name), key);
    action('route');
    assert.equal(action(name), name);
  }
  assert.equal(action('share', at + 1800000), 'share');
  const midnight = Date.parse('2026-12-21T00:00:00+09:00');
  action('route', midnight - 1);
  assert.equal(action('directions', midnight), 'directions');
  assert.equal(restoreTraffic(JSON.stringify({ ...state, converted: ['address'] })), null);
  assert.deepEqual(restoreTraffic(JSON.stringify({ ...state, converted: undefined })).converted, []);
});

test('visit hours, weekdays and device categories stay coarse and use Korea time', () => {
  const midnight = Date.parse('2026-12-20T15:00:00Z');
  assert.equal(hourlyKey(midnight, 'desktop'), '00:desktop');
  assert.equal(hourlyKey(midnight - 1, 'mobile'), '23:mobile');
  for (const [headers, expected] of [
    [{ 'sec-ch-ua-mobile': '?1' }, 'mobile'], [{ 'user-agent': 'iPad Macintosh' }, 'mobile'],
    [{ 'user-agent': 'X11 Linux' }, 'desktop'], [{}, 'other'],
  ]) assert.equal(deviceGroup(new Headers(headers)), expected);
  const stats = visitTrends([
    {day:'2026-12-21', kind:'entryHour',key:'00:desktop',count:5},
    {day:'2026-12-21', kind:'entryHour',key:'24:desktop',count:7},
    {day:'2026-12-20', kind:'entryHour',key:'23:mobile',count:4},
    {day:'2026-12-20', kind:'view',key:'session',count:4},
    {day:'2026-12-20', kind:'view',key:'page',count:50},
    {day:'2026-12-14', kind:'view',key:'return',count:2},
  ]);
  assert.deepEqual(stats.byDevice, {mobile:4,desktop:5,other:0});
  assert.equal(stats.grid[0][0], 5);
  assert.equal(stats.grid[6][23], 4);
  assert.equal(stats.measured, 9);
  assert.deepEqual(stats.days, [2,0,0,0,0,0,4]);
});

test('same weekday comparisons skip the current hour, partial coverage and midnight', () => {
  const date = '2026-12-21';
  const rows = [
    {day:date, kind:'entryHour',key:'08:mobile',count:4},
    {day:date, kind:'entryHour',key:'09:desktop',count:1},
    {day:date, kind:'entryHour',key:'18:other',count:3},
  ];
  const now = Date.parse(date + 'T09:53:20+09:00');
  assert.equal(completedSessions(rows, 8, now), 4);
  assert.equal(completedSessions(rows, 10, now), null);
  assert.equal(completedSessions(rows, 8, Date.parse(date + 'T00:30:00+09:00')), null);
  assert.equal(completedSessions(rows, 8, Date.parse(date + 'T19:00:00+09:00')), 8);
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
  process.env.PARTNERS_SITE_HOST = 'example.test';
  const fallback = await (await api.GET(request('GET'))).json();
  assert.equal(fallback.offers.length, 0, 'fail closed when the operator settings cannot be checked');
  assert.equal(fallback.slot, '');
  process.env.NODE_ENV = 'development';
  const preview = await (await api.GET(request('GET'))).json();
  assert.deepEqual(
    preview.offers.slice(0, 6).map((o) => o.id),
    ['snack', 'battery', 'socks', 'winter', 'summer', 'rest'],
  );
  assert.equal(preview.slot, '');
  process.env.NODE_ENV = 'production';
  globalThis.testBindings.SKIP_DB = testDatabase();
  const retired = new Request('https://coupangshuttle.pages.dev/api/insights');
  assert.deepEqual((await (await api.GET(retired)).json()).offers, []);
  delete process.env.PARTNERS_SITE_HOST;
  assert.deepEqual((await (await api.GET(request('GET'))).json()).offers, []);
  process.env.PARTNERS_SITE_HOST = 'example.test';
  const { offers } = await (await api.GET(request('GET'))).json();
  assert.equal(offers.length, 70);
  assert.equal(new Set(offers.map((o) => o.url)).size, 70);
  assert.equal(new Set(offers.map((o) => o.id)).size, 70);
  assert.equal(new Set(offers.map((o) => o.title)).size, 70);
  assert.ok(offers.every((o) => o.title.length <= 24 && o.description.length <= 56));
  for (const offer of offers) assert.match(offer.url, /^https:\/\/link\.coupang\.com\/a\/[A-Za-z0-9_-]+$/);
  assert.equal(rankOffers(offers, '주간조', 12)[0].id, 'winter');
  assert.equal(rankOffers(offers, '주간조', 7)[0].id, 'summer');
  assert.equal(rankOffers(offers, '야간조', 12)[1].id, 'battery');
  const ranked = rankOffers(offers, '주간조', 12);
  const picks = (day, shift = '주간조') => featuredOffers(ranked, shift, day).map((offer) => offer.id);
  assert.deepEqual(picks('2026-12-01'), ['choco', 'k236']);
  assert.deepEqual(picks('2026-12-01', '야간조'), ['twist', 'k214']);
  assert.deepEqual(picks('2026-07-01'), ['crunky', 'k211']);
  const rotation = Array.from({ length: 18 }, (_, i) => picks(addDays('2026-12-01', i)));
  assert.equal(new Set(rotation.map(([snack]) => snack)).size, 18);
  assert.equal(new Set(rotation.map(([, shoes]) => shoes)).size, 3);
  assert.equal(ranked.length, 70);
  assert.deepEqual(offerGroups('choco'), ['간식', '한입 간식']);
  assert.equal(filterOffers(offers, '한입 간식', '').length, 18);
  assert.equal(filterOffers(offers, '', '한입 간식').length, 18);
  for (const category of ['간식', '한입 간식', '']) {
    assert.deepEqual(filterOffers(offers, category, '자유 시간 미니').map((offer) => offer.id), ['choco']);
  }
  assert.deepEqual(filterOffers(offers, 'KCs 안전화', 'k236').map((offer) => offer.id), ['k236']);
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
  assert.equal((await api.GET(request('GET'))).headers.get('cache-control'), 'private, no-store');
  assert.equal((await api.POST(request('POST', { kind: 'start' }, false, 'https://other.test'))).status, 403);
  for (const bad of [
    { kind: 'center', key: 'INVENTED' },
    { kind: 'view', key: 'user@example.org' },
    { kind: 'traffic', key: 'https://www.google.com:entry' },
    { kind: 'traffic', key: 'google:entry', route: 'private' },
    { kind: 'traffic', key: 'google:entry:extra' },
    { kind: 'traffic', key: 'google:detail:repeat:step' },
    { kind: 'traffic', key: 'naver:route:first:step:extra' },
    { kind: 'traffic', key: 'other:private:first' },
    { kind: 'traffic', key: 'constructor:entry' },
    { kind: 'click', key: 'https://example.org' },
    { kind: 'click', key: 'toString' },
    { kind: 'click', key: 'featured:toString' },
    { kind: 'impression', key: 'featured:choco:private' },
    { kind: 'firstClick', key: 'choco' },
    { kind: 'firstClick', key: 'unknown:choco' },
    { kind: 'firstClick', key: 'catalog:choco', shift: '주간조' },
    { kind: 'catalogOpen', key: 'private' },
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
  const published = await (await api.GET(request('GET'))).json();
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
  for (const event of [
    { kind: 'impression', key: 'featured:choco' },
    { kind: 'firstClick', key: 'featured:choco' },
    { kind: 'click', key: 'featured:choco' },
    { kind: 'catalogOpen' },
    { kind: 'impression', key: 'catalog:choco' },
  ]) {
    assert.equal((await send(event)).status, 204, JSON.stringify(event));
  }
  const measured = summarize((await (await read()).json()).rows, []);
  assert.equal(measured.catalogOpens, 1);
  assert.equal(measured.impressions, 3);
  assert.equal(measured.clicks, 3);
  assert.equal(measured.measuredImpressions, 2);
  assert.equal(measured.firstClicks, 1);
  assert.equal(measured.placements.featured.clicks, 2);
  assert.equal(measured.placements.catalog.impressions, 1);
  for (const key of ['naver:entry', 'naver:detail:first:step', 'naver:map:first:step',
    'naver:route:first:step', 'naver:affiliate:first:step', 'naver:affiliate:repeat']) {
    assert.equal((await send({ kind: 'traffic', key })).status, 204, key);
  }
  const tracked = await (await read()).json();
  const traffic = trafficReport(tracked.rows, tracked.from, tracked.to).totals;
  assert.deepEqual(orderedCounts(traffic.naver), [1, 1, 1, 1, 1]);
  assert.equal(traffic.naver.events.affiliate, 2);
  assert.equal(traffic.naver.reached.affiliate, 1);
  assert.deepEqual(summarize(tracked.rows, []), measured, 'source breakdown does not change legacy metrics');
  assert.equal((await save({ income: { ...day, partners: 0 }, revision: result.income[0].revision })).status, 200);
  assert.equal((await (await read()).json()).income[0].partners, 0);
  const settingsAfter = result.settings;
  settingsAfter.enabled = false;
  assert.equal((await save({ settings: settingsAfter, revision: result.revision })).status, 200);
  assert.deepEqual((await (await api.GET(request('GET'))).json()).offers, []);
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
  const exposed = await (await api.GET(request('GET'))).json();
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
  assert.equal((await (await api.GET(request('GET'))).json()).sponsor, undefined);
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

  await t.test('expanded stats require fresh opt-in, public route tuples and fixed dimensions', async () => {
    process.env.SHUTTLE_ROUTE_NAMES = JSON.stringify({ ANS4: { 주간조: ['군자'], 오후조: ['구로/사당'] } });
    const body = (kind, key) => ({ kind, key });
    const post = async (kind, key) => {
      const req = request('POST', body(kind, key));
      req.headers.set('x-shuttle-stats', 'usage');
      req.headers.set('user-agent', 'Mobile example-model');
      return (await api.POST(req)).status;
    };
    const getLive = (auth = true) => admin.GET(new Request(url + '/api/editor/insights?live=1', {
      headers: auth ? { 'x-editor-key': key } : {},
    }));
    const live = async () => (await getLive()).json();
    assert.equal((await getLive(false)).status, 401);
    assert.equal((await getLive()).headers.get('cache-control'), 'private, no-store');
    assert.ok((await live()).minutes.every(m => !m.sessions && !m.views && !m.routes));
    const route = JSON.stringify(['ANS4','주간조','군자']);
    assert.equal((await send(body('routeRank', route))).status, 400);
    assert.equal((await send(body('mapHealth', 'missing'))).status, 400);
    assert.equal(await post('mapHealth', 'example.test:ready'), 400);
    assert.equal(await post('mapHealth', 'private'), 400);
    assert.equal((await send(body('campaign', 'qr:entry'))).status, 400);
    for (const bad of ['custom:entry','qr:share','blog:entry:private','__proto__:save','qr:save '])
      assert.equal(await post('campaign', bad), 400);
    for (const [kind, value] of [
      ['entryHour', '02:mobile'], ['search','stop:address'], ['behavior','viewed'],
      ['behavior','private'], ['routeRank','군자'], ['routeRank', ' ' + route],
      ...[['ANS4','주간조','미등록'], ['ANS4','오후조','군자'], ['OTHER','주간조','군자'],
        ['ANS4','toString','군자'], ['ANS4','all','미등록'], ['ANS4','주간조','군자','extra']]
        .map(tuple => ['routeRank', JSON.stringify(tuple)]),
    ]) assert.equal(await post(kind, value), 400, kind + value);
    let now = Date.parse('2027-03-01T23:59:02+09:00');
    const clock = t.mock.method(Date, 'now', () => now);
    try {
      for (const [kind, value] of [
        ['view','first'], ['view','page'], ['traffic','naver:route:first'], ['traffic','naver:route:repeat'],
        ['search','stop:miss'], ['search','boarding:hit'], ['routeRank',route],
        ['behavior','saved'], ['behavior','save'], ['behavior','shared'], ['behavior','directed'],
      ]) assert.equal(await post(kind, value), 204, kind + value);
      for (const state of ['ready','timeout','error','ready','ready']) assert.equal(await post('mapHealth', state), 204);
      for (const event of ['started','retried','recovered','error']) assert.equal(await post('search', 'center:' + event), 204);
      for (const event of ['entry','route','save','affiliate']) assert.equal(await post('campaign', 'blog:' + event), 204);
      const a = await live();
      assert.equal(a.mapWarnings[0].host, 'other');
      assert.equal(a.mapWarnings[0].rate, 0.4);
      assert.deepEqual(a.minutes.at(-1), { minute: Math.floor(now / 60000), sessions:1, views:2, routes:2 });
      assert.equal(a.today.visitors, 1);
      now += 60000;
      await post('view','return');
      assert.equal(await post('routeRank',route), 204);
      assert.equal(await post('routeRank', JSON.stringify(['ANS4','all','군자'])), 204);
      const b = await live();
      assert.equal(b.minutes.at(-2).views, 2);
      assert.equal(b.today.views, 1);
      assert.deepEqual(b.mapWarnings, []);
      const {rows} = await (await read()).json();
      const count = (kind, key) => rows.find(r => r.kind === kind && r.key === key)?.count;
      assert.equal(count('routeRank',route), 2);
      assert.equal(count('search','center:recovered'), 1);
      assert.equal(count('search','center:error'), 1);
      assert.deepEqual(campaignReport(rows).blog, {entry:1,route:1,save:1,affiliate:1});
      assert.equal(count('behavior','save'), 2);
      for (const k of ['viewed','saved','shared','share','directions','directed']) assert.equal(count('behavior',k), 1);
      assert.equal(count('entryHour','23:mobile'), 1);
      assert.equal(count('entryHour','00:mobile'), 1);
      assert.doesNotMatch(JSON.stringify(rows), /example-model|미등록|address/);
      now += 4 * 60000;
      assert.equal((await live()).minutes.reduce((n,m) => n + m.views, 0), 1);
      await post('view','page');
      assert.equal((await live()).minutes.at(-1).views, 1);
      now += 7 * 86400000;
      const later = await live();
      assert.equal(later.lastWeek.views, 2);
      assert.ok(later.minutes.every(m => !m.views && !m.routes));
    } finally { clock.mock.restore(); }
  });
});

test('map health separates sites, startup and later failures, and requires a sufficient sample', () => {
  const today = '2026-12-23';
  const host = 'shuttlemap.pages.dev';
  assert.equal(mapSite(host, 'new.example'), host);
  assert.equal(mapSite('new.example', 'new.example'), 'new.example');
  assert.equal(mapSite('preview.' + host, host), 'other');
  const sample = (key, count, day=today) => ({kind:'mapHealth', key:host+':'+key, count, day});
  const partial = [sample('error', 1), sample('ready', 3), sample('runtime', 1), sample('ready:private', 10)];
  assert.deepEqual(mapWarnings(partial, today), []);
  const rows = [...partial, sample('ready', 1), sample('ready', 9, '2026-12-22'), sample('timeout', 1, '2026-12-22')];
  assert.equal(mapWarnings(rows, today)[0].rate, 0.2);
  assert.equal(mapWarnings(rows, today)[0].priorRate, 0.1);
  assert.equal(mapHealth(rows)[0].runtime, 1);
  assert.equal(mapHealth(rows)[0].loads, 15);
  assert.deepEqual(mapWarnings([...rows, sample('timeout', 1, '2026-12-22')], today), []);
  assert.equal(mapWarnings([sample('missing', 1)], today).length, 1);
});

test('campaign attribution is allowlisted, first-touch, once per visit and independent of referral', () => {
  assert.equal(campaignFrom('?via=chat&center=private'), 'chat');
  for (const query of ['?via=blog&via=qr', '?via=private', '?via=toString', '?ref=qr', '?via='])
    assert.equal(campaignFrom(query), undefined);
  const now = Date.parse('2026-12-21T08:00:00+09:00');
  const first = advanceTraffic(null, now, 'naver', 'route', 'chat');
  assert.deepEqual(first.campaignKeys, ['chat:entry','chat:route']);
  assert.deepEqual(first.keys, ['naver:entry','naver:route:first']);
  assert.equal(restoreTraffic(JSON.stringify({...first.visit,campaign:'unsafe'})), null);
  let state = first.visit;
  const events = [];
  for (const action of ['route', 'save', 'save', 'affiliate', 'affiliate', 'directions']) {
    const next = advanceTraffic(restoreTraffic(JSON.stringify(state)), now, 'direct', action, 'qr');
    events.push(...next.campaignKeys);
    state = next.visit;
  }
  assert.deepEqual(events, ['chat:save','chat:affiliate']);
  assert.ok(events.every(readCampaign));
  assert.deepEqual(advanceTraffic(state, now+1800000, 'direct', 'route').campaignKeys, []);
  assert.deepEqual(advanceTraffic(state, now+1800000, 'direct', 'route','qr').campaignKeys, ['qr:entry','qr:route']);
  assert.deepEqual(advanceTraffic(null, now, 'direct','save','blog').campaignKeys, ['blog:entry']);
});
