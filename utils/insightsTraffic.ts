import { campaigns, type Campaign } from '@/utils/campaigns';
import { addDays, kstDay, type MetricRow } from '@/utils/insights';

export const TRAFFIC_STORAGE = 'shuttle.traffic';
export const trafficSources = {
  google: '구글',
  naver: '네이버',
  search: '기타 검색',
  direct: '직접·출처 미확인',
  other: '기타 외부',
} as const;
export const trafficActions = {
  detail: '센터 상세',
  map: '지도 이동',
  stops: '정류장 이동',
  route: '노선 조회',
  affiliate: '제휴 클릭',
} as const;
export type TrafficSource = keyof typeof trafficSources;
export type TrafficAction = keyof typeof trafficActions;
export const sourceKeys = Object.keys(trafficSources) as TrafficSource[];
export const actionKeys = Object.keys(trafficActions) as TrafficAction[];

// Only this coarse classification survives the call. Never send the referring URL or its query.
export function classifyReferrer(referrer: string, ownOrigin: string): TrafficSource {
  try {
    const url = new URL(referrer);
    if (url.origin === ownOrigin || !['https:', 'http:'].includes(url.protocol)) return 'direct';
    const host = url.hostname.replace(/\.$/, '');
    if (/^(www\.)?google\.(com|co\.kr|co\.jp|co\.uk|com\.au|de|fr|ca|co\.in|com\.tw|com\.hk)$/.test(host)) return 'google';
    if (/^((m\.)?search\.|www\.|m\.)?naver\.com$/.test(host)) return 'naver';
    if (/^((m\.)?search\.daum\.net|((www|cn)\.)?bing\.com|(www\.)?duckduckgo\.com|search\.yahoo\.(com|co\.jp)|(www\.)?baidu\.com|search\.zum\.com)$/.test(host)) return 'search';
    return 'other';
  } catch {
    return 'direct';
  }
}

export const conversions = { save: 'saved', directions: 'directed', share: 'shared' } as const;
export type Behavior = keyof typeof conversions;
const behaviors = Object.keys(conversions) as Behavior[];
export type TrafficVisit = {
  campaign?: Campaign; source: TrafficSource; last: number; seen: TrafficAction[]; step: number; converted: Behavior[];
};

export function restoreTraffic(serialized: string | null): TrafficVisit | null {
  if (!serialized) return null;
  try {
    const { source, last, seen, step, converted = [], campaign } = JSON.parse(serialized);
    if (!sourceKeys.includes(source) || !Number.isFinite(last)
      || !Array.isArray(seen) || seen.length > actionKeys.length || !seen.every((item) => actionKeys.includes(item))
      || !Array.isArray(converted) || converted.length > behaviors.length || !converted.every(item => behaviors.includes(item))
      || !Number.isInteger(step) || step < 0 || step > 4) return null;
    if (campaign !== undefined && !campaigns.includes(campaign)) return null;
    return { source, last, seen, step, converted, ...(campaign ? { campaign } : {}) };
  } catch {
    return null;
  }
}

const stepFor = { detail: 1, map: 2, stops: 2, route: 3, affiliate: 4 };

// Separate reaching any screen from following the ordered path, e.g. a direct route then a center visit.
export function advanceTraffic(
  previous: TrafficVisit | null,
  now: number,
  source: TrafficSource,
  action?: TrafficAction | Behavior,
  campaign?: Campaign,
) {
  const keys: string[] = [];
  const campaignKeys: string[] = [];
  let visit: TrafficVisit;
  if (!previous || now < previous.last || now - previous.last >= 30 * 60000 || kstDay(now) !== kstDay(previous.last)) {
    visit = { source, last: now, seen: [], step: 0, converted: [] };
    keys.push(source + ':entry');
    // Only the first landing of a tab visit sets attribution. Never change it on an internal link or refresh.
    if (campaign) {
      visit.campaign = campaign;
      campaignKeys.push(campaign + ':entry');
    }
  } else {
    visit = { ...previous, last: now };
  }
  // A conversion belongs to a tab visit that has already displayed a timetable.
  // Count later actions too, without counting the same conversion twice.
  if (action === 'save' || action === 'directions' || action === 'share') {
    const converted = visit.seen.includes('route') && !visit.converted.includes(action);
    if (converted) visit.converted = [...visit.converted, action];
    if (converted && action === 'save' && visit.campaign) campaignKeys.push(visit.campaign + ':save');
    return { visit, keys, campaignKeys, behavior: converted ? conversions[action] : action };
  }
  if (action) {
    const repeat = visit.seen.includes(action);
    if (!repeat) {
      visit.seen = [...visit.seen, action];
      if (visit.campaign && (action === 'route' || action === 'affiliate')) campaignKeys.push(visit.campaign + ':' + action);
    }
    const advances = stepFor[action] === visit.step + 1;
    if (advances) visit.step += 1;
    keys.push([visit.source, action, repeat ? 'repeat' : 'first'].join(':') + (advances ? ':step' : ''));
  }
  return { visit, keys, campaignKeys };
}

// Bound all dimensions before D1 writes. A detail visit always starts the ordered path.
export function readTrafficKey(key: string) {
  const parts = key.split(':');
  const source = parts[0] as TrafficSource;
  if (!sourceKeys.includes(source)) return null;
  if (parts.length === 2 && parts[1] === 'entry') return { source, action: null };
  const action = parts[1] as TrafficAction;
  if (!actionKeys.includes(action) || !['first', 'repeat'].includes(parts[2])) return null;
  const step = parts.length === 4 && parts[3] === 'step';
  if (parts.length !== 3 && !step) return null;
  const first = parts[2] === 'first';
  if (action === 'detail' && step !== first) return null;
  return { source, action, first, step };
}

function actions() {
  return { detail: 0, map: 0, stops: 0, route: 0, affiliate: 0 };
}

function counts() {
  return { visits: 0, reached: actions(), events: actions(), steps: actions() };
}
export type TrafficCounts = ReturnType<typeof counts>;

function breakdown() {
  return { all: counts(), google: counts(), naver: counts(), search: counts(), direct: counts(), other: counts() };
}

export function trafficReport(rows: MetricRow[], from: string, to: string) {
  const totals = breakdown();
  const days = new Map<string, ReturnType<typeof breakdown>>();
  for (let day = from; day <= to; day = addDays(day, 1)) days.set(day, breakdown());
  for (const row of rows) {
    if (row.kind !== 'traffic') continue;
    const daily = days.get(row.day);
    const parsed = readTrafficKey(row.key);
    if (!daily || !parsed) continue;
    const { source, action } = parsed;
    for (const target of [totals.all, totals[source], daily.all, daily[source]]) {
      if (!action) target.visits += row.count;
      else {
        target.events[action] += row.count;
        if (parsed.first) target.reached[action] += row.count;
        if (parsed.step) target.steps[action] += row.count;
      }
    }
  }
  return { totals, days };
}

export function orderedCounts({ visits, steps }: TrafficCounts) {
  return [visits, steps.detail, steps.map + steps.stops, steps.route, steps.affiliate];
}

export function trafficCsv({ days }: ReturnType<typeof trafficReport>) {
  return [
    [
      '날짜(KST)', '유입 경로', '탭 방문',
      ...actionKeys.map((key) => trafficActions[key] + ' 방문 수'),
      ...actionKeys.map((key) => trafficActions[key] + ' 총 횟수'),
      '순차 센터 상세', '순차 지도·정류장 이동', '순차 노선 조회', '순차 제휴 클릭',
    ],
    ...Array.from(days, ([day, daily]) => sourceKeys.map((source) => {
      const counts = daily[source];
      return [
        day, trafficSources[source], counts.visits,
        ...actionKeys.map((key) => counts.reached[key]),
        ...actionKeys.map((key) => counts.events[key]),
        ...orderedCounts(counts).slice(1),
      ];
    })).flat(),
  ];
}
