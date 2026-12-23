import type { MetricRow } from './insights';

export type MapStatus = 'ready' | 'error' | 'timeout' | 'missing' | 'runtime';
export function isMapStatus(key: string): key is MapStatus {
  return ['ready', 'error', 'timeout', 'missing', 'runtime'].includes(key);
}

// Use only the serving site, never a URL, referrer, client-supplied label or random preview name.
export function mapSite(host: string, canonical: string) {
  if (host === 'shuttlemap.pages.dev' || host === 'coupangshuttle.pages.dev') return host;
  if (host === canonical || host === 'www.' + canonical) return host;
  return 'other';
}

function initialCounts() {
  return { ready: 0, error: 0, timeout: 0, missing: 0, runtime: 0 };
}

export function mapHealth(rows: MetricRow[]) {
  const sites = new Map<string, ReturnType<typeof initialCounts>>();
  for (const row of rows) {
    if (row.kind !== 'mapHealth') continue;
    const [host, status, ...extra] = row.key.split(':');
    if (!/^[a-z0-9][a-z0-9.-]*$/.test(host) || !isMapStatus(status) || extra.length) continue;
    const counts = sites.get(host) ?? initialCounts();
    counts[status] += row.count;
    sites.set(host, counts);
  }
  return [...sites].map(([host, counts]) => {
    const fallbacks = counts.error + counts.timeout + counts.missing;
    const loads = counts.ready + fallbacks;
    return { host, ...counts, loads, fallbacks, rate: loads ? fallbacks / loads : null };
  }).sort((a,b) => b.loads - a.loads || a.host.localeCompare(b.host));
}

export function mapWarnings(rows: MetricRow[], today: string) {
  const baseline = mapHealth(rows.filter(r => r.day < today));
  return mapHealth(rows.filter(r => r.day === today)).flatMap(site => {
    const previous = baseline.find(b => b.host === site.host);
    const priorRate = previous && previous.loads >= 5 ? previous.rate : null;
    const spike = site.loads >= 5 && site.rate !== null && site.rate >= 0.2
      && (priorRate === null || site.rate >= priorRate + 0.1 - Number.EPSILON);
    if (!spike && !site.missing && !(site.loads >= 5 && (site.rate ?? 0) >= 0.5)) return [];
    return [{ ...site, priorRate }];
  });
}
