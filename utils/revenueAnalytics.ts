import { summarize, type Income, type MetricRow, type Report } from '@/utils/insights';

export const revenueSources = ['partners', 'adsense', 'sponsorship'] as const;
export type RevenueSource = (typeof revenueSources)[number];

function ratio(numerator: number, denominator: number) {
  return denominator > 0 && numerator <= denominator ? numerator / denominator : null;
}

// Input dates already use KST. Page-only views do not establish a visit.
function visitsByDay(rows: MetricRow[]) {
  const views = new Map<string, MetricRow[]>();
  for (const row of rows) {
    if (row.kind !== 'view') continue;
    const day = views.get(row.day) ?? [];
    day.push(row);
    views.set(row.day, day);
  }
  return new Map(Array.from(views, ([day, events]) => [day, summarize(events, []).sessions]));
}

function matchRevenue(income: Income[], visits: Map<string, number>, channels: readonly RevenueSource[]) {
  let sessions = 0;
  let amount = 0;
  let days = 0;
  for (const entry of income) {
    const count = visits.get(entry.date);
    const amounts = channels.map((field) => entry[field]);
    if (!count || !amounts.length || !amounts.every((value) => value !== null)) continue;
    amount += amounts.reduce((sum, value) => sum + value, 0);
    sessions += count;
    days++;
  }
  return {
    days,
    sessions,
    amount: days ? amount : null,
    perThousand: sessions ? Math.round((amount * 1000) / sessions) : null,
  };
}

export function revenueAnalytics({ rows, income, from, to }: Pick<Report, 'rows' | 'income' | 'from' | 'to'>) {
  const periodDays = 1 + (Date.parse(to) - Date.parse(from)) / 86400000;
  const visits = visitsByDay(rows);
  const stats = summarize(rows, income);
  const channels = revenueSources.map((field) => {
    const days = income.filter((entry) => entry[field] !== null).length;
    return { field, days, total: days ? stats[field] : null, matched: matchRevenue(income, visits, [field]) };
  });
  const active = channels.filter((item) => item.days).map((item) => item.field);
  const recorded = income.filter((entry) => active.some((field) => entry[field] !== null));
  const pairedOrders = income.filter((entry) => entry.clicks !== null && entry.orders !== null);
  const { reportClicks, orders } = summarize([], pairedOrders);
  const { requested = 0, filled = 0, unfilled = 0, error = 0 } = stats.ad;
  return {
    periodDays,
    recordedDays: recorded.length,
    total: recorded.length ? stats.total : null,
    channels,
    // Never add together channel RPMs computed from different sets of dates.
    matched: matchRevenue(recorded, visits, active),
    purchases: {
      days: pairedOrders.length,
      clicks: reportClicks,
      orders,
      rate: ratio(orders, reportClicks),
    },
    affiliate: {
      impressions: stats.measuredImpressions,
      firstClicks: stats.firstClicks,
      rate: ratio(stats.firstClicks, stats.measuredImpressions),
    },
    // A script load error can happen before a request, or an outcome can arrive on a later day.
    ads: { requested, filled, unfilled, error, rate: ratio(filled, filled + unfilled) },
  };
}
