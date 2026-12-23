'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { RouteAlertBanner, useRouteAlerts, WatchControls, type Watch } from '../shared/RouteAlerts';
import { watchSettings } from '../shared/alertSummary.mjs';
import { useRouteChanges, SavedChanges } from '../shared/SavedChanges';
import { exportRoutes, importRoutes } from '../utils/savedTransfer';
import { loadInitialShuttleData } from '../utils/shuttleDataLoader';
import ShuttleIcon from './ShuttleIcon';
import { useSiteInsights } from './SiteInsights';
import { useEffect, useRef, useMemo, useState, useSyncExternalStore } from 'react';
import { getCenterRouteUrl, formatCenterName } from '@/utils/centerDisplay';
import { resolveRouteName } from '@/shared/routeNames.mjs';

export interface RouteChoice extends Watch {
  center: string;
  shift: string;
  route: string;
  name?: string;
  seenId?: string;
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

  function writeSaved(next: RouteChoice[], message: string) {
    try {
      if (next.length) localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      else localStorage.removeItem(STORAGE_KEY);
      window.dispatchEvent(new Event(CHANGE_EVENT));
      setNotice(message);
      return true;
    } catch {
      setNotice('브라우저 저장이 차단되어 있습니다. 노선 링크를 복사해 주세요.');
      return false;
    }
  }

  function toggle(choice: RouteChoice) {
    const existing = parseSaved(readSaved());
    const remove = existing.some((item) => sameRoute(item, choice));
    const next = remove ? existing.filter((item) => !sameRoute(item, choice)) : [choice, ...existing];
    const written = writeSaved(next, remove ? '저장 목록에서 삭제했습니다.' : '이 브라우저에 노선을 저장했습니다.');
    return written && !remove;
  }

  return { saved, toggle, writeSaved, notice, setNotice };
}

export function SavedRoutesButton() {
  const router = useRouter();
  const { saved, toggle, notice, writeSaved } = useSavedRoutes();
  const [opened, setOpened] = useState(false);
  const watching = saved.some(row => !!row.alertAfter);
  const entries = useRouteChanges(watching || (opened && saved.length > 0), '', watching);
  const alerts = useRouteAlerts(entries, saved);
  const file = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<RouteChoice[]>([]);
  const [transfer, setTransfer] = useState('');
  const [reading, setReading] = useState(false);

  function markRead(item: RouteChoice, seenId: string) {
    if (!seenId || item.seenId === seenId) return;
    writeSaved(parseSaved(readSaved()).map(row => sameRoute(row, item) ? { ...row, seenId } : row), '변경 내용을 확인했습니다.');
  }

  function download() {
    const href = URL.createObjectURL(new Blob([exportRoutes(saved)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = href;
    link.download = 'shuttle-routes.json';
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(href), 30000);
  }

  async function preview(source: File) {
    setPending([]);
    setReading(true);
    setTransfer('현재 운행 목록과 대조하고 있습니다.');
    try {
      if (source.size > 4 * 1024 * 1024) throw new Error('File too large');
      const contents = await source.text();
      const { data } = await loadInitialShuttleData<Props['centers']>();
      const { pending, skipped } = importRoutes(contents, data, parseSaved(readSaved()));
      setPending(pending);
      setTransfer('추가할 노선 ' + pending.length + '개 · 중복 또는 조회 불가 ' + skipped + '개');
    } catch {
      setTransfer('파일을 확인할 수 없습니다. 내보낸 JSON 파일과 네트워크 연결을 확인하세요.');
    } finally {
      setReading(false);
    }
  }

  function merge() {
    const latest = parseSaved(readSaved());
    const additions = pending.filter(row => !latest.some(old => sameRoute(row, old)));
    if (!writeSaved([...latest, ...additions], '기존 노선을 유지하고 ' + additions.length + '개를 추가했습니다.')) return;
    setPending([]);
    setTransfer('');
  }

  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    function openFromNotification() {
      if (location.hash === '#saved-routes' && !panel.current?.matches(':popover-open')) panel.current?.showPopover();
    }
    openFromNotification();
    window.addEventListener('hashchange', openFromNotification);
    return () => window.removeEventListener('hashchange', openFromNotification);
  }, []);

  return (
    <div className="saved-control">
      {!opened && <RouteAlertBanner summary={alerts} onOpen={() => panel.current?.showPopover()} />}
      <button type="button" popoverTarget="saved-routes" className="saved-trigger">
        <ShuttleIcon name="save" />저장한 노선{saved.length > 0 && ` ${saved.length}`}
        {!!alerts.count && <span className="shuttle-alert-count" aria-label={`변경 ${alerts.count}건`}>{alerts.count}</span>}
      </button>
      <div id="saved-routes" popover="auto" ref={panel} className="mobile-more-panel"
        onToggle={event => {
          const open = event.newState === 'open';
          setOpened(open);
          if (open && watching) window.dispatchEvent(new Event('shuttle:refresh-changes'));
        }}>
        <div className="more-heading">
          <strong>저장한 노선</strong>
          <button type="button" popoverTarget="saved-routes" popoverTargetAction="hide">닫기</button>
        </div>
        {saved.length === 0 && <p>지도나 정류장 안내에서 근무조와 노선을 선택하고 ‘노선 저장’을 눌러 보세요.</p>}
        {!!alerts.count && <p className="route-alert-status" role="status">새 변경 · {alerts.text}</p>}
        {alerts.failed && <p role="alert">기기 알림을 보내지 못했습니다. 알림 권한을 확인하세요.</p>}
        {entries === null && <p role="status">변경 이력을 불러오지 못했습니다. 저장 노선은 그대로 사용할 수 있습니다.</p>}
        {saved.map((item) => {
          const url = getCenterRouteUrl(item.center, item.shift, item.route);
          const name = typeof item.name === 'string' ? item.name : item.center;
          const label = `${name} · ${item.shift} · ${item.route}`;
          return (
            <div key={url} className="saved-row">
              <div className="saved-entry">
                <Link href={url} onClick={(event) => {
                  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                  panel.current?.hidePopover();
                  if (entries?.[0]) markRead(item, entries[0].id);
                  // Let a mounted explorer open the selection in place. Other pages use the timetable URL.
                  if (!window.dispatchEvent(new CustomEvent(OPEN_ROUTE, { detail: item, cancelable: true }))) {
                    event.preventDefault();
                  }
                }}>{label}</Link>
                <button type="button" aria-label={`${label} 저장 목록에서 삭제`} onClick={() => toggle(item)}>삭제</button>
              </div>
              <SavedChanges entries={entries} center={item.center} shift={item.shift} route={item.route}
                watch={item} seenId={item.seenId} onRead={id => markRead(item, id)}
                onDetails={href => { panel.current?.hidePopover(); router.push(href); }} />
              <WatchControls item={item} enabled={!!entries?.[0]} onChange={(active, device) => {
                const config = active && item.alertAfter ? { deviceAlert: device }
                  : watchSettings(active ? entries?.[0] : undefined, device);
                writeSaved(parseSaved(readSaved()).map(row => sameRoute(row, item) ? { ...row, ...config } : row),
                  active ? '알림 설정을 저장했습니다.' : '이 노선의 변경 알림을 껐습니다.');
              }} />
            </div>
          );
        })}
        <div className="saved-transfer">
          <input ref={file} type="file" hidden accept=".json,application/json" aria-label="저장한 노선 파일"
            onChange={event => {
              const source = event.currentTarget.files?.[0];
              event.currentTarget.value = '';
              if (source) void preview(source);
            }} />
          <button type="button" disabled={!saved.length} onClick={download}>내보내기</button>
          <button type="button" disabled={reading} onClick={() => file.current?.click()}>가져오기</button>
        </div>
        {transfer && <p role="status">{transfer}</p>}
        {pending.length > 0 && <>
          <ul className="saved-preview">{pending.map(row =>
            <li key={getCenterRouteUrl(row.center, row.shift, row.route)}>{row.name} · {row.shift} · {row.route}</li>)}</ul>
          <div className="saved-transfer">
            <button type="button" onClick={() => { setPending([]); setTransfer(''); }}>취소</button>
            <button type="button" onClick={merge}>{pending.length}개 추가</button>
          </div>
        </>}
        {notice && <p role="status">{notice}</p>}
      </div>
    </div>
  );
}

export default function RouteShortcuts({ centers, current, onSelect, onCompare }: Props) {
  const { behavior } = useSiteInsights();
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
      return;
    }
    behavior('share');
  }

  if (!current && !onCompare && !notice) return null;

  return (
    <div className="route-shortcuts">
      <div className="route-shortcut-actions">
        {current && (
          <button type="button" aria-pressed={!!active} aria-label={active ? '저장 해제' : '노선 저장'}
            onClick={() => {
              const added = toggle(active || {
                ...current, name: formatCenterName(centers[current.center]?.center?.name || current.center, current.center),
              });
              if (added) behavior('save');
            }}>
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
