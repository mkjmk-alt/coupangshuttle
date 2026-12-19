export const PUBLISHER = 'ca-pub-7954802956462064';
export const products = {
  snack: '간식·음료',
  battery: '보조배터리',
  socks: '양말·깔창',
  winter: '핫팩·방한용품',
  summer: '여름용품',
  rest: '목베개·안대',
  extra: '자유 품목',
} as const;
export const approvals = {
  missing: '미등록',
  pending: '검토 중',
  attention: '조치 필요',
  ready: '준비됨',
} as const;
export const surveyOptions = { yes: '이용할 것 같아요', maybe: '더 고민해 볼게요', no: '필요 없어요' } as const;
export const surveyQuestion = '교대 일정과 저장한 노선의 변경을 앱에서 알려 드리면 월 1,900원에 이용하시겠어요?';
export type Sponsor = {
  enabled: boolean;
  center: string;
  name: string;
  detail: string;
  code: string;
  from: string;
  to: string;
};
export type ProductId = keyof typeof products;
export type Offer = { id: ProductId; enabled: boolean; title: string; description: string; url: string };
export type Settings = {
  sponsor: Sponsor;
  survey: boolean;
  enabled: boolean;
  offers: Offer[];
  approval: keyof typeof approvals;
  adsense: boolean;
  slot: string;
};
export type PublicOffers = { offers: Offer[]; slot: string; sponsor?: Sponsor; survey?: boolean };
export type Income = {
  date: string;
  orders: number | null;
  clicks: number | null;
  partners: number | null;
  adsense: number | null;
  sponsorship: number | null;
  redemptions: number | null;
};
export type DailyIncome = Income & { revision: number };
export type Metric = 'view' | 'center' | 'start' | 'compare' | 'impression' | 'click' | 'ad' | 'survey' | 'coupon';
export type MetricRow = { day: string; kind: Metric; key: string; count: number };
export type Report = {
  settings: Settings;
  revision: number;
  updated: string | null;
  from: string;
  to: string;
  rows: MetricRow[];
  income: DailyIncome[];
  previous: { from: string; to: string; stats: ReturnType<typeof periodSummary> };
};

const DAY = 86400000;
export function kstDay(time = Date.now()) {
  return new Date(time + 9 * 3600000).toISOString().slice(0, 10);
}

export function addDays(day: string, delta: number) {
  return new Date(Date.parse(day + 'T00:00:00Z') + delta * DAY).toISOString().slice(0, 10);
}

export function activeSponsor(sponsor: Sponsor, day = kstDay()) {
  return sponsor.enabled && sponsor.from <= day && sponsor.to >= day;
}

// Only this classification leaves the browser. No identifier is sent.
export function visitKind(now: number, previous: number | null) {
  if (!previous || !Number.isFinite(previous) || previous > now || now - previous > 30 * DAY) return 'first';
  if (kstDay(now) !== kstDay(previous)) return 'return';
  return now - previous >= 30 * 60000 ? 'session' : 'page';
}

export function rankOffers(offers: Offer[], shift: string, month: number) {
  const season = [12, 1, 2, 11].includes(month) ? 'winter' : [6, 7, 8].includes(month) ? 'summer' : '';
  const evening = /오후|야간|심야|새벽/.test(shift);
  const score = (offer: Offer) => (offer.id === season ? 2 : evening && offer.id === 'battery' ? 1 : 0);
  return offers.filter((offer) => offer.enabled && offer.url).sort((a, b) => score(b) - score(a));
}

export function summarize(rows: MetricRow[], income: Income[]) {
  const totals = {
    sessions: 0,
    views: 0,
    visitors: 0,
    returning: 0,
    started: 0,
    compared: 0,
    centers: {} as Record<string, number>,
    impressions: 0,
    clicks: 0,
    offers: {} as Record<string, { clicks: number; impressions: number }>,
    ad: {} as Record<string, number>,
    reportClicks: 0,
    orders: 0,
    partners: 0,
    adsense: 0,
    total: 0,
    coupons: {} as Record<string, number>,
    survey: {} as Record<string, number>,
    sponsorship: 0,
    redemptions: 0,
  };
  for (const { kind, key, count } of rows) {
    switch (kind) {
      case 'view':
        totals.views += count;
        if (key !== 'page') totals.sessions += count;
        if (key === 'first' || key === 'return') totals.visitors += count;
        if (key === 'return') totals.returning += count;
        break;
      case 'center':
        totals.centers[key] = (totals.centers[key] ?? 0) + count;
        break;
      case 'start':
        totals.started += count;
        break;
      case 'compare':
        totals.compared += count;
        break;
      case 'click':
      case 'impression': {
        const metric = kind === 'click' ? 'clicks' : 'impressions';
        const offer = (totals.offers[key] ??= { clicks: 0, impressions: 0 });
        offer[metric] += count;
        totals[metric] += count;
        break;
      }
      case 'ad':
        totals.ad[key] = (totals.ad[key] ?? 0) + count;
        break;
      case 'coupon':
        totals.coupons[key] = (totals.coupons[key] ?? 0) + count;
        break;
      case 'survey':
        totals.survey[key] = (totals.survey[key] ?? 0) + count;
        break;
    }
  }
  for (const day of income) {
    totals.partners += day.partners ?? 0;
    totals.adsense += day.adsense ?? 0;
    totals.orders += day.orders ?? 0;
    totals.reportClicks += day.clicks ?? 0;
    totals.sponsorship += day.sponsorship ?? 0;
    totals.redemptions += day.redemptions ?? 0;
  }
  totals.total = totals.partners + totals.adsense + totals.sponsorship;
  return totals;
}

// Only pair periods with matching source data. Blank reports are not zero revenue.
export function periodSummary(rows: MetricRow[], income: Income[]) {
  const { sessions, views, visitors, returning, started, compared, clicks, impressions, partners } = summarize(
    rows,
    income,
  );
  const withVisits = new Set(
    rows.filter((r) => r.kind === 'view' && r.key !== 'page' && r.count > 0).map((r) => r.day),
  );
  const fees = income.filter((d) => d.partners !== null);
  const matched = fees.filter((d) => withVisits.has(d.date));
  const dates = new Set(matched.map((d) => d.date));
  const paired = summarize(
    rows.filter((r) => dates.has(r.day)),
    matched,
  );
  const orders = summarize(
    [],
    income.filter((d) => d.orders !== null && d.clicks !== null),
  );
  return {
    sessions,
    views,
    visitors,
    returning,
    started,
    compared,
    clicks,
    impressions,
    partners: fees.length ? partners : null,
    pairedDays: matched.length,
    perThousand: paired.sessions ? Math.round((paired.partners * 1000) / paired.sessions) : null,
    purchases: orders.orders,
    reportClicks: orders.reportClicks,
  };
}
