import type { MetricRow } from './insights';

type RouteCount = { center: string; shift: string; name: string; count: number };
type RankedRoute = RouteCount & { rank: number };

const searchLabels = {
  center: '센터 찾기',
  route: '노선 찾기',
  boarding: '정류장으로 센터 찾기',
  stop: '정류장 안내 내 검색',
};

const behaviors = [
  ['save', 'saved', '노선 저장'],
  ['directions', 'directed', '길찾기'],
  ['share', 'shared', '링크 복사'],
] as const;

const rate = (part: number, total: number) => total && part <= total ? part / total : null;

function recoveryCounts(started: number, retried: number, recovered: number, errors: number) {
  // Old rows only have hit/miss. Never use them as the denominator for this new funnel.
  return {
    started, retried, recovered, errors,
    rate: recovered <= retried && retried <= started ? rate(recovered, started) : null,
  };
}

function readRoute(key: string): RouteCount | null {
  try {
    const tuple = JSON.parse(key);
    if (Array.isArray(tuple) && tuple.length === 3 && tuple.every(v => typeof v === 'string' && v.trim())) {
      const [center, shift, name] = tuple;
      return { center, shift, name, count: 0 };
    }
  } catch {
    // Ignore legacy or damaged dimensions without breaking the rest of the report.
  }
  return null;
}

// Ranking rows may already be combined server-side for the full report period.
export function routeMetrics(rows: readonly MetricRow[]) {
  const ranks = new Map<string, RouteCount>();
  const search = new Map<string, number>();
  const behavior = new Map<string, number>();
  for (const { kind, key, count } of rows) {
    if (!Number.isSafeInteger(count) || count < 1) continue;
    if (kind === 'routeRank') {
      const route = ranks.get(key) ?? readRoute(key);
      if (route) {
        route.count += count;
        ranks.set(key, route);
      }
    } else if (kind === 'search' || kind === 'behavior') {
      const bucket = kind === 'search' ? search : behavior;
      bucket.set(key, (bucket.get(key) ?? 0) + count);
    }
  }
  const searches = Object.entries(searchLabels).map(([type, label]) => {
    const misses = search.get(type + ':miss') ?? 0;
    const searches = misses + (search.get(type + ':hit') ?? 0);
    const recovery = recoveryCounts(
      search.get(type + ':started') ?? 0, search.get(type + ':retried') ?? 0,
      search.get(type + ':recovered') ?? 0, search.get(type + ':error') ?? 0,
    );
    return { type, label, searches, misses, rate: rate(misses, searches), recovery };
  });
  const total = searches.reduce((sum, row) => sum + row.searches, 0);
  const misses = searches.reduce((sum, row) => sum + row.misses, 0);
  const sum = (key: 'started' | 'retried' | 'recovered' | 'errors') =>
    searches.reduce((n, row) => n + row.recovery[key], 0);
  const viewed = behavior.get('viewed') ?? 0;
  const actions = behaviors.map(([action, converted, label]) => {
    const count = behavior.get(action) ?? 0;
    const visits = behavior.get(converted) ?? 0;
    return { label, count, visits, rate: rate(visits, viewed) };
  });
  return {
    routes: Array.from(ranks.values()), searches, viewed, actions,
    searchTotal: { searches: total, misses, rate: rate(misses, total) },
    recovery: recoveryCounts(sum('started'), sum('retried'), sum('recovered'), sum('errors')),
  };
}

const normalize = (value: string) => value.normalize('NFKC').replace(/\s+/g, '').toLowerCase();
const collator = new Intl.Collator('ko-KR', { numeric: true });

export function rankRoutes(routes: readonly RouteCount[], center = '', shift = '', query = ''): RankedRoute[] {
  const term = normalize(query);
  let rank = 0;
  return routes
    .filter(item => (!center || center === item.center) && (!shift || shift === item.shift)
      && (!term || normalize(item.name).includes(term)))
    .sort((a, b) => b.count - a.count || collator.compare(a.center, b.center)
      || collator.compare(a.shift, b.shift) || collator.compare(a.name, b.name))
    .map((item, index, sorted) => {
      if (item.count !== sorted[index - 1]?.count) rank = index + 1;
      return { ...item, rank };
    });
}

export const shiftLabel = (shift: string) => shift === 'all' ? '근무조 통합 조회' : shift;

function csvField(value: string | number) {
  if (typeof value === 'number') return String(value);
  const text = value.replace(/[\r\n\t]/g, ' ').replaceAll('"', '""');
  // Quoting CSV fields alone does not prevent a spreadsheet from evaluating a formula.
  const prefix = /^[=+@-]/.test(text.normalize('NFKC').trimStart()) ? "'" : '';
  return '"' + prefix + text + '"';
}

export function routesCsv(
  ranked: readonly RankedRoute[], from: string, to: string, centerName: (code: string) => string,
) {
  const lines = [
    ['시작일(KST)', '종료일(KST)', '순위', '센터 코드', '센터명', '근무조', '노선명', '조회 수'],
    ...ranked.map(r => [from, to, r.rank, r.center, centerName(r.center), shiftLabel(r.shift), r.name, r.count]),
  ];
  return '\uFEFF' + lines.map(line => line.map(csvField).join(',')).join('\r\n');
}
