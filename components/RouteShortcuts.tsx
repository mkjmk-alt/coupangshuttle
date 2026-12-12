'use client';

import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { getCenterRouteUrl, formatCenterName } from '@/utils/centerDisplay';

export interface RouteChoice {
  center: string;
  shift: string;
  route: string;
}

const STORAGE_KEY = 'shuttle.saved-routes';
const CHANGE_EVENT = 'shuttle:saved-routes';

function readSaved() {
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

function subscribe(refresh: () => void) {
  window.addEventListener('storage', refresh);
  window.addEventListener(CHANGE_EVENT, refresh);
  return () => {
    window.removeEventListener('storage', refresh);
    window.removeEventListener(CHANGE_EVENT, refresh);
  };
}

function parseSaved(raw: string | null): RouteChoice[] {
  try {
    const items = JSON.parse(raw || '[]');
    return Array.isArray(items) ? items.filter((item) =>
      item && typeof item.center === 'string' && typeof item.shift === 'string' &&
      typeof item.route === 'string' && item.center && item.shift && item.route,
    ) : [];
  } catch {
    return [];
  }
}

function sameRoute(a: RouteChoice, b: RouteChoice) {
  return a.center === b.center && a.shift === b.shift && a.route === b.route;
}

interface Props {
  centers: Record<string, { center?: { name?: string }; shifts?: Record<string, object> }>;
  current?: RouteChoice;
  onSelect: (choice: RouteChoice) => void;
}

export default function RouteShortcuts({ centers, current, onSelect }: Props) {
  const raw = useSyncExternalStore(subscribe, readSaved, () => null);
  const saved = useMemo(() => parseSaved(raw), [raw]);
  const [expanded, setExpanded] = useState(false);
  const [notice, setNotice] = useState('');
  const active = current && saved.some((item) => sameRoute(item, current));

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(''), 2400);
    return () => window.clearTimeout(timer);
  }, [notice]);

  function toggle(choice: RouteChoice) {
    const existing = parseSaved(readSaved());
    const remove = existing.some((item) => sameRoute(item, choice));
    const next = remove ? existing.filter((item) => !sameRoute(item, choice)) : [choice, ...existing];
    try {
      if (next.length) localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      else localStorage.removeItem(STORAGE_KEY);
      window.dispatchEvent(new Event(CHANGE_EVENT));
      setNotice(remove ? '저장 목록에서 삭제했습니다.' : '이 브라우저에 노선을 저장했습니다.');
    } catch {
      setNotice('브라우저 저장이 차단되어 있습니다. 노선 링크를 복사해 주세요.');
    }
  }

  async function copyLink(choice: RouteChoice) {
    const url = new URL(getCenterRouteUrl(choice.center, choice.shift, choice.route), location.origin).href;
    try {
      await navigator.clipboard.writeText(url);
      setNotice('시간표 링크를 복사했습니다.');
    } catch {
      window.prompt('시간표 링크를 복사해 주세요.', url);
    }
  }

  if (!current && !saved.length && !notice) return null;

  return (
    <div className="route-shortcuts">
      <div className="route-shortcut-actions">
        {current && <>
          <button type="button" aria-pressed={active} onClick={() => toggle(current)}>
            {active ? '★ 저장 해제' : '☆ 노선 저장'}
          </button>
          <button type="button" onClick={() => copyLink(current)}>링크 복사</button>
        </>}
        {saved.length > 0 && (
          <button type="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
            저장한 노선 {saved.length} {expanded ? '▴' : '▾'}
          </button>
        )}
      </div>
      {notice && <p role="status">{notice}</p>}
      {expanded && saved.length > 0 && (
        <ul>
          {saved.map((item) => {
            const card = centers[item.center];
            const available = Object.hasOwn(card?.shifts?.[item.shift] ?? {}, item.route);
            const name = formatCenterName(card?.center?.name || item.center, item.center);
            const label = `${name} · ${item.shift} · ${item.route}`;
            return (
              <li key={getCenterRouteUrl(item.center, item.shift, item.route)}>
                <button type="button" disabled={!available} onClick={() => {
                  setExpanded(false);
                  setNotice('');
                  onSelect(item);
                }}>{label}{!available && ' (운행 정보 없음)'}</button>
                <button type="button" aria-label={`${label} 저장 목록에서 삭제`} onClick={() => toggle(item)}>삭제</button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
