'use client';

import { useEffect, useState } from 'react';
import type { Watch } from './RouteAlerts';
import { unreadChanges } from './alertSummary.mjs';
import { changesForRoute } from './routeChanges.mjs';
import './saved-changes.css';

interface Entry {
  id: string;
  timestamp: string;
}

export function useRouteChanges(needed: boolean, base = '', watch = false) {
  const [entries, setEntries] = useState<Entry[] | null>();
  useEffect(() => {
    if (!needed) return;
    let pending: AbortController | undefined;
    let disposed = false;
    async function check() {
      if (disposed || pending || document.hidden) return;
      const controller = new AbortController();
      pending = controller;
      const timeout = window.setTimeout(() => controller.abort(), 18000);
      try {
        const response = await fetch(base.replace(/\/$/, '') + '/data/shuttle_changelog.json', {
          cache: 'no-cache', signal: controller.signal,
        });
        if (!response.ok) throw new Error('Updates unavailable');
        const data = await response.json();
        const valid = Array.isArray(data?.entries) && data.entries.every((entry: Entry) =>
          typeof entry?.id === 'string' && typeof entry?.timestamp === 'string');
        if (!disposed) setEntries(valid ? data.entries : null);
      } catch {
        if (!disposed) setEntries(null);
      } finally {
        window.clearTimeout(timeout);
        pending = undefined;
      }
    }
    void check();
    const timer = watch ? window.setInterval(check, 5 * 60 * 1000) : undefined;
    document.addEventListener('visibilitychange', check);
    window.addEventListener('online', check);
    window.addEventListener('shuttle:refresh-changes', check);
    return () => {
      disposed = true;
      pending?.abort();
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', check);
      window.removeEventListener('online', check);
      window.removeEventListener('shuttle:refresh-changes', check);
    };
  }, [base, needed, watch]);
  return entries;
}

interface Props {
  entries: Entry[] | null | undefined;
  center: string;
  shift: string;
  route: string;
  seenId?: string;
  watch?: Watch;
  onRead: (id: string) => void;
  onDetails: (href: string) => void;
}

export function SavedChanges({ entries, center, shift, route, seenId, watch, onRead, onDetails }: Props) {
  if (!entries?.length) return null;
  const { known, rows } = watch?.alertAfter
    ? { known: true, rows: unreadChanges(entries, { ...watch, center, shift, route, seenId }) }
    : changesForRoute(entries, center, shift, route, seenId);
  const params = new URLSearchParams({ center, route });
  if (shift) params.set('shift', shift);
  const first = rows[0];
  const change = (row: typeof first, index: number) => (
    <span className="saved-change-row" key={row.entryId + '-' + index}>
      <span>{row.boarding ? '승차 안내' : '시각'} · {row.label}</span>
      <span>{row.previous} → {row.current}</span>
      <small>{row.timestamp} 자료 기준</small>
    </span>
  );
  return <div className="saved-changes">
    {first && <>
      <strong>{watch?.alertAfter ? '새 변경' : known ? '지난 확인 이후' : '최근 변경'} · {rows.length}건</strong>
      {rows.slice(0, 2).map(change)}
      {rows.length > 2 && <details>
        <summary>나머지 {rows.length - 2}건 보기</summary>
        {rows.slice(2).map(change)}
      </details>}
    </>}
    <div>
      <button type="button" onClick={() => onDetails('/updates?' + params.toString())}>노선 변경 이력</button>
      {first && <button type="button" onClick={() => onRead(entries[0].id)}>확인 완료</button>}
    </div>
  </div>;
}
