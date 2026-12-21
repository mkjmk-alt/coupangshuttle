'use client';

import { useEffect, useState } from 'react';
import { changesForRoute } from './routeChanges.mjs';
import './saved-changes.css';

interface Entry {
  id: string;
  timestamp: string;
}

export function useRouteChanges(needed: boolean, base = '') {
  const [entries, setEntries] = useState<Entry[] | null>();
  useEffect(() => {
    if (!needed) return;
    const controller = new AbortController();
    fetch(base.replace(/\/$/, '') + '/data/shuttle_changelog.json', { cache: 'no-cache', signal: controller.signal })
      .then(response => {
        if (!response.ok) throw new Error('Updates unavailable');
        return response.json();
      })
      .then(data => {
        if (!controller.signal.aborted) setEntries(Array.isArray(data?.entries) ? data.entries : null);
      })
      .catch(() => { if (!controller.signal.aborted) setEntries(null); });
    return () => controller.abort();
  }, [base, needed]);
  return entries;
}

interface Props {
  entries: Entry[] | null | undefined;
  center: string;
  shift: string;
  route: string;
  seenId?: string;
  onRead: (id: string) => void;
  onDetails: (href: string) => void;
}

export function SavedChanges({ entries, center, shift, route, seenId, onRead, onDetails }: Props) {
  if (!entries?.length) return null;
  const { known, rows } = changesForRoute(entries, center, shift, route, seenId);
  const params = new URLSearchParams({ center, route });
  if (shift) params.set('shift', shift);
  const first = rows[0];
  return <div className="saved-changes">
    {first && <>
      <strong>{known ? '지난 확인 이후' : '최근 변경'} · {rows.length}건</strong>
      <span>{first.boarding ? '승차 안내' : '시각'} · {first.label}</span>
      <span>{first.previous} → {first.current}</span>
      <small>{first.timestamp} 자료 기준</small>
    </>}
    <div>
      <button type="button" onClick={() => onDetails('/updates?' + params.toString())}>노선 변경 이력</button>
      {first && <button type="button" onClick={() => onRead(entries[0].id)}>확인 완료</button>}
    </div>
  </div>;
}
