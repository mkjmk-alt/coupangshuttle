'use client';

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { campaignFrom } from '@/utils/campaigns';
import { kstDay, visitKind, type Metric, type PublicOffers } from '@/utils/insights';
import {
  advanceSearch, type SearchAction, type SearchRecovery, type SearchTarget, type SearchType,
} from '@/utils/searchRecovery';
import {
  advanceTraffic,
  classifyReferrer,
  restoreTraffic,
  TRAFFIC_STORAGE,
  type Behavior,
  type TrafficAction,
  type TrafficVisit,
} from '@/utils/insightsTraffic';

export const LAST_VIEW = 'shuttle.lastView';
export const SURVEY_ANSWERED = 'shuttle.alertSurveyAnswered';
type Track = (kind: Metric, key?: string) => Promise<boolean>;
type Context = PublicOffers & {
  track: Track; stats: boolean; traffic: (action: TrafficAction) => void; behavior: (action: Behavior) => void;
  search: (action: SearchAction) => void;
};
const Context = createContext<Context>({
  offers: [], slot: '', stats: false, track: async () => false, traffic: () => {}, behavior: () => {}, search: () => {},
});

export function useSiteInsights() {
  return useContext(Context);
}

export function useCenterView(center: string) {
  const { stats, track } = useSiteInsights();
  const previous = useRef('');
  useEffect(() => {
    const code = stats ? center : '';
    if (code && previous.current !== code) track('center', code);
    previous.current = code;
  }, [center, stats, track]);
}

// Result keys live only in this component ref. Only a fixed action is passed to the analytics client.
export function useTrafficView(action: 'route' | 'detail', resultKey: string) {
  const { stats, traffic } = useSiteInsights();
  const previous = useRef('');
  useEffect(() => {
    const current = stats ? resultKey : '';
    if (current && previous.current !== current) traffic(action);
    previous.current = current;
  }, [action, resultKey, stats, traffic]);
}

export function useRouteView(resultKey: string, route?: { center: string; shift: string; route: string }) {
  useTrafficView('route', resultKey);
  const { stats, track, search } = useSiteInsights();
  const previous = useRef('');
  const rank = stats && resultKey && route ? JSON.stringify([route.center, route.shift, route.route]) : '';
  useEffect(() => {
    if (rank && route && rank !== previous.current) {
      void track('routeRank', rank);
      search({ kind: 'open', target: route });
    }
    previous.current = rank;
  }, [rank, route, search, track]);
}

export function useSearchLoadError(type: SearchType, failed: boolean) {
  const { search } = useSiteInsights();
  const previous = useRef(false);
  useEffect(() => {
    if (failed && !previous.current) search({ kind: 'error', type });
    previous.current = failed;
  }, [failed, type, search]);
}

// Only the outcome leaves the browser. Count an intentional quick selection or a
// settled search once; never turn loading states or every keystroke into misses.
export function useSearchOutcome(type: SearchType, query: string, matched: boolean, ready = true) {
  const { stats, search } = useSiteInsights();
  const last = useRef('');
  const term = stats ? query.trim().toLowerCase() : '';
  const flush = useCallback((target?: SearchTarget) => {
    if (!ready || !term) return;
    const key = (matched ? 'hit:' : 'miss:') + term;
    if (last.current !== key) {
      last.current = key;
      search({ kind: matched ? 'hit' : 'miss', type });
    }
    if (target && matched) search({ kind: 'select', type, target });
  }, [matched, ready, term, search, type]);
  useEffect(() => {
    if (!term) last.current = '';
    if (!ready || !term) return;
    const timer = window.setTimeout(flush, 650);
    return () => window.clearTimeout(timer);
  }, [flush, ready, term]);
  return flush;
}

export default function SiteInsights({
  stats,
  ads,
  children,
}: {
  stats: boolean;
  ads: boolean;
  children: ReactNode;
}) {
  const path = usePathname();
  const [data, setPublicData] = useState<{ path: string; config: PublicOffers } | null>(null);
  const publicData = data?.path === path ? data.config : { offers: [], slot: '' };
  const lastPage = useRef('');
  const visit = useRef<TrafficVisit | null>(null);
  const eligible = path === '/' || path === '/guide' || path.startsWith('/centers/');

  useEffect(() => {
    if (!eligible) return;
    const controller = new AbortController();
    fetch('/api/insights', {
      cache: 'no-store',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      signal: controller.signal,
    })
      .then((response) => (response.ok ? response.json() : null))
      .then((value) => {
        if (!controller.signal.aborted) setPublicData(value ? { path, config: value } : null);
      })
      .catch(() => {
        if (!controller.signal.aborted) setPublicData(null);
      });
    return () => controller.abort();
  }, [eligible, path]);

  const track = useCallback<Track>(
    async (kind, key = '') => {
      if (!stats) return false;
      return fetch('/api/insights', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Shuttle-Stats': 'usage' },
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        keepalive: true,
        body: JSON.stringify({ kind, key }),
      })
        .then((response) => response.status === 204)
        .catch(() => false);
    },
    [stats],
  );

  const pendingSearch = useRef<SearchRecovery | null>(null);
  const search = useCallback((action: SearchAction) => {
    if (!stats) return;
    const now = Date.now();
    const next = advanceSearch(pendingSearch.current, action, now, kstDay(now));
    pendingSearch.current = next.pending;
    for (const key of next.keys) void track('search', key);
  }, [stats, track]);

  const traffic = useCallback((action?: TrafficAction | Behavior) => {
    if (!stats) return;
    let previous = visit.current;
    if (!previous) {
      try {
        previous = restoreTraffic(sessionStorage.getItem(TRAFFIC_STORAGE));
      } catch {
        /* Keep this visit in memory when storage is disabled. */
      }
    }
    // After inactivity inside an open document there is no new external referrer.
    const source = visit.current ? 'direct' : classifyReferrer(document.referrer, window.location.origin);
    const tag = visit.current ? undefined : campaignFrom(window.location.search);
    const next = advanceTraffic(previous, Date.now(), source, action, tag);
    visit.current = next.visit;
    try {
      sessionStorage.setItem(TRAFFIC_STORAGE, JSON.stringify(next.visit));
    } catch {
      /* Storage availability never gates route access or link activation. */
    }
    for (const key of next.keys) void track('traffic', key);
    for (const key of next.campaignKeys) void track('campaign', key);
    if (next.behavior) void track('behavior', next.behavior);
  }, [stats, track]);

  useEffect(() => {
    if (!stats) {
      lastPage.current = '';
      visit.current = null;
      pendingSearch.current = null;
      return;
    }
    if (lastPage.current === path) return;
    lastPage.current = path;
    const now = Date.now();
    let kind = 'page';
    try {
      const previous = Number(localStorage.getItem(LAST_VIEW));
      localStorage.setItem(LAST_VIEW, String(now));
      kind = visitKind(now, previous);
    } catch {
      /* Without browser storage, count only the page. */
    }
    track('view', kind);
    traffic();
    const match = /^\/centers\/([A-Za-z0-9_-]+)$/.exec(path);
    if (match) track('center', match[1]);
  }, [path, stats, track, traffic]);

  return (
    <Context.Provider value={{ ...publicData, slot: ads ? publicData.slot : '', stats, track, traffic, behavior: traffic, search }}>
      {children}
    </Context.Provider>
  );
}
