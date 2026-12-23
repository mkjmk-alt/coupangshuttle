import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';

const hooks = registerHooks({
  resolve(specifier, context, next) {
    return next(specifier === '@/utils/insights' ? new URL('../utils/insights.ts', import.meta.url).href : specifier, context);
  },
});
const { revenueAnalytics } = await import('../utils/revenueAnalytics.ts');
const { periodSummary } = await import('../utils/insights.ts');
hooks.deregister();

const from = '2026-11-29';
const second = '2026-11-30';
const third = '2026-12-01';
const to = '2026-12-02';
const row = (day, kind, key, count) => ({ day, kind, key, count });
const entry = (date, values) => ({
  date, orders: null, clicks: null, partners: null, adsense: null, sponsorship: null, redemptions: null, ...values,
});
const report = (rows, income) => revenueAnalytics({ rows, income, from, to });

test('missing and cleared records do not become zero income or a conversion', () => {
  const empty = report([], [entry(from, {}), entry(second, { clicks: 7 })]);
  assert.equal(empty.periodDays, 4);
  assert.equal(empty.recordedDays, 0);
  assert.equal(empty.total, null);
  assert.equal(empty.matched.perThousand, null);
  assert.equal(empty.purchases.rate, null);
  assert.equal(empty.affiliate.rate, null);
  assert.equal(empty.ads.rate, null);
  assert.ok(empty.channels.every(({ total }) => total === null));
  const zero = report([row(from, 'view', 'first', 2)], [entry(from, { partners: 0, clicks: 1, orders: 0 })]);
  assert.equal(zero.total, 0);
  assert.equal(zero.matched.days, 1);
  assert.equal(zero.matched.perThousand, 0);
  assert.equal(zero.purchases.rate, 0);
});

test('all-channel RPM uses the same revenue dates and visits, respecting explicit zero and page-only events', () => {
  const rows = [
    row(from, 'view', 'first', 90), row(from, 'view', 'session', 10), row(from, 'view', 'page', 40),
    row(second, 'view', 'return', 50), row(third, 'view', 'first', 100), row(to, 'view', 'page', 25),
  ];
  const income = [
    entry(from, { partners: 10, adsense: 12 }),
    entry(second, { partners: 0, adsense: 5 }),
    entry(third, { partners: 40 }),
    entry(to, { partners: 100, adsense: 200 }),
  ];
  const data = report(rows, income);
  assert.equal(data.total, 367);
  assert.equal(data.recordedDays, 4);
  assert.deepEqual(data.matched, { days: 2, sessions: 150, amount: 27, perThousand: 180 });
  const { partners, adsense, sponsorship } = Object.fromEntries(data.channels.map((channel) => [channel.field, channel]));
  assert.equal(partners.total, 150);
  assert.equal(partners.days, 4);
  assert.equal(partners.matched.perThousand, periodSummary(rows, income).perThousand);
  assert.equal(partners.matched.days, 3);
  assert.equal(adsense.total, 217);
  assert.equal(adsense.matched.perThousand, 113);
  assert.equal(sponsorship.total, null);
  assert.equal(sponsorship.matched.perThousand, null);
});

test('disjoint sponsorship and commission dates retain separate coverage without a synthetic total RPM', () => {
  const data = report([row(from, 'view', 'first', 10), row(second, 'view', 'first', 20)], [
    entry(from, { partners: 20 }), entry(second, { sponsorship: 35 }),
  ]);
  assert.equal(data.total, 55);
  assert.equal(data.matched.perThousand, null);
  assert.deepEqual(data.channels.map(({ matched }) => matched.perThousand), [2000, null, 1750]);
});

test('purchase conversion uses paired manual reports, affiliate clicks use measured placements only', () => {
  const data = report([
    row(from, 'impression', 'choco', 300),
    row(from, 'impression', 'featured:choco', 12),
    row(from, 'click', 'featured:choco', 24),
    row(from, 'firstClick', 'featured:choco', 3),
  ], [entry(from, { clicks: 20, orders: 3 }), entry(second, { orders: 45 }), entry(to, { clicks: 99 })]);
  assert.deepEqual(data.purchases, { days: 1, clicks: 20, orders: 3, rate: 0.15 });
  assert.deepEqual(data.affiliate, { impressions: 12, firstClicks: 3, rate: 0.25 });
  const invalid = report([row(from, 'impression', 'featured:choco', 1), row(from, 'firstClick', 'featured:choco', 2)],
    [entry(from, { orders: 2, clicks: 1 })]);
  assert.equal(invalid.affiliate.rate, null);
  assert.equal(invalid.purchases.rate, null);
});

test('ad status counts and response rate keep script errors and unresolved requests separate', () => {
  const data = report([
    row(from, 'ad', 'requested', 21), row(from, 'ad', 'filled', 15),
    row(from, 'ad', 'unfilled', 5), row(from, 'ad', 'error', 4),
  ], []);
  assert.deepEqual(data.ads, { requested: 21, filled: 15, unfilled: 5, error: 4, rate: 0.75 });
  assert.equal(report([row(from, 'ad', 'error', 1)], []).ads.rate, null);
  assert.equal(report([row(from, 'ad', 'unfilled', 1)], []).ads.rate, 0);
});
