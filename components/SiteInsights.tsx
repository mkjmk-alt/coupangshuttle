'use client';

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { visitKind, type Metric, type PublicOffers } from '@/utils/insights';
import {
  advanceTraffic,
  classifyReferrer,
  restoreTraffic,
  TRAFFIC_STORAGE,
  type TrafficAction,
  type TrafficVisit,
} from '@/utils/insightsTraffic';

export const LAST_VIEW = 'shuttle.lastView';
export const SURVEY_ANSWERED = 'shuttle.alertSurveyAnswered';
type Track = (kind: Metric, key?: string) => Promise<boolean>;
type Context = PublicOffers & { track: Track; stats: boolean; traffic: (action: TrafficAction) => void };
const Context = createContext<Context>({
  offers: [], slot: '', stats: false, track: async () => false, traffic: () => {},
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

export function useRouteView(resultKey: string) {
  useTrafficView('route', resultKey);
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
        headers: { 'Content-Type': 'application/json' },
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

  const traffic = useCallback((action?: TrafficAction) => {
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
    const next = advanceTraffic(previous, Date.now(), source, action);
    visit.current = next.visit;
    try {
      sessionStorage.setItem(TRAFFIC_STORAGE, JSON.stringify(next.visit));
    } catch {
      /* Storage availability never gates route access or link activation. */
    }
    for (const key of next.keys) void track('traffic', key);
  }, [stats, track]);

  useEffect(() => {
    if (!stats) {
      lastPage.current = '';
      visit.current = null;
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
    <Context.Provider value={{ ...publicData, slot: ads ? publicData.slot : '', stats, track, traffic }}>
      {children}
    </Context.Provider>
  );
}
