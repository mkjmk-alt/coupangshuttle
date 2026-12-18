'use client';

import Link from 'next/link';
import ShuttleIcon from './ShuttleIcon';
import { useEffect, useRef, useMemo, useState, useSyncExternalStore } from 'react';
import { getCenterRouteUrl, formatCenterName } from '@/utils/centerDisplay';
import { resolveRouteName } from '@/shared/routeNames.mjs';

export interface RouteChoice {
  center: string;
  shift: string;
  route: string;
  name?: string;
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
  onCompare?: () => void;
  onSelect: (choice: RouteChoice) => void;
}

const OPEN_ROUTE = 'shuttle:open-route';

function useSavedRoutes() {
  const raw = useSyncExternalStore(subscribe, readSaved, () => null);
  const saved = useMemo(() => parseSaved(raw), [raw]);
  const [notice, setNotice] = useState('');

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

  return { saved, toggle, notice, setNotice };
}

export function SavedRoutesButton() {
  const { saved, toggle, notice } = useSavedRoutes();
  const panel = useRef<HTMLDivElement>(null);

  return (
    <div className="saved-control">
      <button type="button" popoverTarget="saved-routes" className="saved-trigger">
        <ShuttleIcon name="save" />저장한 노선{saved.length > 0 && ` ${saved.length}`}
      </button>
      <div id="saved-routes" popover="auto" ref={panel} className="mobile-more-panel">
        <div className="more-heading">
          <strong>저장한 노선</strong>
          <button type="button" popoverTarget="saved-routes" popoverTargetAction="hide">닫기</button>
        </div>
        {saved.length === 0 && <p>지도나 정류장 안내에서 근무조와 노선을 선택하고 ‘노선 저장’을 눌러 보세요.</p>}
        {saved.map((item) => {
          const url = getCenterRouteUrl(item.center, item.shift, item.route);
          const name = typeof item.name === 'string' ? item.name : item.center;
          const label = `${name} · ${item.shift} · ${item.route}`;
          return (
            <div key={url} className="saved-entry">
              <Link href={url} onClick={(event) => {
                if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                panel.current?.hidePopover();
                // Let a mounted explorer open the selection in place. Other pages use the timetable URL.
                if (!window.dispatchEvent(new CustomEvent(OPEN_ROUTE, { detail: item, cancelable: true }))) {
                  event.preventDefault();
                }
              }}>{label}</Link>
              <button type="button" aria-label={`${label} 저장 목록에서 삭제`} onClick={() => toggle(item)}>삭제</button>
            </div>
          );
        })}
        {notice && <p role="status">{notice}</p>}
      </div>
    </div>
  );
}

export default function RouteShortcuts({ centers, current, onSelect, onCompare }: Props) {
  const { saved, toggle, notice, setNotice } = useSavedRoutes();
  const active = current && saved.find(item => item.center === current.center && item.shift === current.shift
    && resolveRouteName(Object.keys(centers[item.center]?.shifts?.[item.shift] ?? {}), item.route) === current.route);

  useEffect(() => {
    function openSaved(event: Event) {
      const item = (event as CustomEvent<RouteChoice>).detail;
      const routes = Object.keys(centers[item.center]?.shifts?.[item.shift] ?? {});
      const route = resolveRouteName(routes, item.route);
      if (!route || !routes.includes(route)) return;
      event.preventDefault();
      setNotice('');
      onSelect({ ...item, route });
    }
    window.addEventListener(OPEN_ROUTE, openSaved);
    return () => window.removeEventListener(OPEN_ROUTE, openSaved);
  }, [centers, onSelect, setNotice]);

  async function copyLink(choice: RouteChoice) {
    const url = new URL(getCenterRouteUrl(choice.center, choice.shift, choice.route), location.origin).href;
    try {
      await navigator.clipboard.writeText(url);
      setNotice('시간표 링크를 복사했습니다.');
    } catch {
      window.prompt('시간표 링크를 복사해 주세요.', url);
    }
  }

  if (!current && !onCompare && !notice) return null;

  return (
    <div className="route-shortcuts">
      <div className="route-shortcut-actions">
        {current && (
          <button type="button" aria-pressed={!!active} aria-label={active ? '저장 해제' : '노선 저장'}
            onClick={() => toggle(active || { ...current, name: formatCenterName(centers[current.center]?.center?.name || current.center, current.center) })}>
            <ShuttleIcon name="save" /><span>{active ? '저장 해제' : '노선 저장'}</span>
          </button>
        )}
        {onCompare && (
          <button type="button" aria-label="노선 비교함에 추가" onClick={onCompare}>
            <ShuttleIcon name="compare" /><span>노선 비교</span>
          </button>
        )}
        {current && (
          <button className="copy-link" type="button" title="링크 복사" aria-label="링크 복사" onClick={() => copyLink(current)}>
            <ShuttleIcon name="share" /><span>링크 복사</span>
          </button>
        )}
      </div>
      {notice && <p role="status">{notice}</p>}
    </div>
  );
}
