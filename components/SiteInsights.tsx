'use client';

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { visitKind, type Metric, type PublicOffers } from '@/utils/insights';

export const LAST_VIEW = 'shuttle.lastView';
export const SURVEY_ANSWERED = 'shuttle.alertSurveyAnswered';
type Track = (kind: Metric, key?: string) => Promise<boolean>;
type Context = PublicOffers & { track: Track; stats: boolean };
const Context = createContext<Context>({ offers: [], slot: '', stats: false, track: async () => false });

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

  useEffect(() => {
    if (!stats) {
      lastPage.current = '';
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
    const match = /^\/centers\/([A-Za-z0-9_-]+)$/.exec(path);
    if (match) track('center', match[1]);
  }, [path, stats, track]);

  return (
    <Context.Provider value={{ ...publicData, slot: ads ? publicData.slot : '', stats, track }}>
      {children}
    </Context.Provider>
  );
}
