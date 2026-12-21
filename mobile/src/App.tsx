import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import { App as CapacitorApp } from '@capacitor/app';
import { Icon, type IconName } from './Icon';
import { RoutePicker, Search, Sheet } from './RoutePicker';
import { ShuttleMap } from './ShuttleMap';
import { Timetable, TimetablePanel, StopSheet, filterStops } from './Timetable';
import { shuttleCoordinates } from './services/mapProvider.mjs';
import { displayName, locationFailureMessage, resolveSavedRoutes, restoreSavedRoutes, routeKey, stopNotice } from './services/routeView.mjs';
import { useShuttleData, hasRoute } from './services/useShuttleData';
import { RouteAlertBanner, useRouteAlerts, WatchControls, clearAlertDeliveries } from '../../shared/RouteAlerts';
import { watchSettings } from '../../shared/alertSummary.mjs';
import { deviceAlerts, onAlertTap } from './services/routeAlerts';
import { useRouteChanges, SavedChanges } from '../../shared/SavedChanges';
import { BoardingFinder } from '../../shared/BoardingFinder';
import { passengerStops } from '../../shared/passengerStops.mjs';
import type { CenterCard, DisplayStop, SavedRoute, Selection, TabId } from './types';
import { DataRepository, LatestRequestTracker } from './services/dataRepository.mjs';
import { copyText, getCurrentLocation, openExternal, shareContent } from './services/device';
import { deviceStorage } from './services/storage';
import { sortStopsByDistance } from './services/nearbyStops';
import { buildWebUrl } from './services/shuttleLinks.mjs';

const DATA_BASE_URL = import.meta.env.VITE_DATA_BASE_URL || 'https://coupangshuttle.pages.dev';
const WEB_BASE_URL = (import.meta.env.VITE_SITE_URL || DATA_BASE_URL).replace(/\/$/, '');
const SAVED_ROUTES_KEY = 'mobile-saved-routes-v1';
const LAST_SELECTION_KEY = 'mobile-last-selection-v1';
type SavedRoutesState = { routes: SavedRoute[]; needsWrite: boolean; skipped?: boolean };
type CompareItem = SavedRoute;
const ROUTE_COLORS = ['#007a67', '#6e4db5', '#bb4d29', '#205ab1', '#a43868'];
const TABS: [TabId, string, IconName][] = [
  ['map', '지도', 'map'], ['stops', '정류장', 'pin'], ['saved', '내 셔틀', 'heart'], ['more', '더보기', 'more'],
];

function centerName(card: CenterCard | undefined, code: string) {
  return card?.center?.name || code;
}

function flattenStops(card: CenterCard | null, shift: string, route: string) {
  if (!card?.shifts) return [] as DisplayStop[];
  const stops: DisplayStop[] = [];
  Object.entries(card.shifts).forEach(([shiftName, routes]) => {
    if (shift && shiftName !== shift) return;
    Object.entries(routes).forEach(([routeName, routeStops]) => {
      if (route && routeName !== route) return;
      passengerStops(shiftName, routeStops, routeName).forEach((stop, index) => stops.push({
        ...stop,
        Shift: shiftName,
        'Route Name': routeName,
        Order: index + 1,
        Time: /^(?:[01]?\d|2[0-3]):[0-5]\d$/.test(stop.Time) ? stop.Time : '',
      }));
    });
  });
  return stops;
}

async function readJson<T>(key: string, fallback: T): Promise<T> {
  const raw = await deviceStorage.get(key);
  return raw === null ? fallback : (JSON.parse(raw) as T);
}

function Brand() {
  return (
    <div className="brand-lockup">
      <span className="brand-image" aria-hidden="true" />
      <div><strong>물류센터</strong> <em>셔틀맵</em></div>
    </div>
  );
}

export default function App() {
  const repository = useMemo(() => new DataRepository({ baseUrl: DATA_BASE_URL, storage: deviceStorage }), []);
  const tracker = useMemo(() => new LatestRequestTracker(), []);
  const [activeTab, setActiveTab] = useState<TabId>('map');
  const [mapSheet, setMapSheet] = useState<'routes' | 'timetable' | null>(null);
  const [selection, setSelection] = useState<Selection | null>(null);
  const [savedRoutesState, setSavedRoutesState] = useState<SavedRoutesState | null>(null);
  const [savedRoutesFailed, setSavedRoutesFailed] = useState(false);
  const savedRoutesWrite = useRef(Promise.resolve());
  const [compareItems, setCompareList] = useState<CompareItem[]>([]);
  const [compareMode, setCompareMode] = useState(false);
  const [query, setQuery] = useState('');
  const [nearbyResult, setNearbyResult] = useState<{ stops: DisplayStop[]; rows: DisplayStop[] } | null>(null);
  const [unmappedOnly, setUnmappedOnly] = useState(false);
  const [locating, setLocating] = useState(false);
  const [editing, setEditing] = useState(false);
  const [picked, setPicked] = useState<DisplayStop[]>([]);
  const [message, setMessage] = useState('');
  useEffect(() => {
    if (!message) return;
    const timer = window.setTimeout(() => setMessage(''), 3000);
    return () => window.clearTimeout(timer);
  }, [message]);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, [activeTab]);

  const {
    index, selected, center, centers, error, indexLoading, centerLoading, refreshing,
    offlineNote, writeFailed, needsReselection, synced, reload, compareList, comparing,
  } = useShuttleData(repository, selection, compareItems, compareMode, setMessage);
  const offline = !!offlineNote;
  const centerCode = selected.centerCode;
  const mapActive = activeTab === 'map' && (!!centerCode || comparing);
  const savedRoutes = useMemo(() => resolveSavedRoutes(index, savedRoutesState?.routes ?? []), [index, savedRoutesState]);

  const watching = savedRoutes.some(item => !!item.alertAfter);
  const savedChanges = useRouteChanges(watching || (!!savedRoutes.length && (activeTab === 'saved' ||
    (activeTab === 'map' && !mapActive))), DATA_BASE_URL, watching);
  const routeAlerts = useRouteAlerts(savedChanges, savedRoutes, deviceAlerts);

  useEffect(() => {
    let cancelled = false;
    void deviceStorage.get(SAVED_ROUTES_KEY)
      .then((raw) => {
        if (!cancelled) setSavedRoutesState({ ...restoreSavedRoutes(raw), needsWrite: false });
      })
      .catch(() => {
        if (!cancelled) setSavedRoutesFailed(true);
      });
    void readJson<Selection | null>(LAST_SELECTION_KEY, null)
      .then((stored) => {
        if (cancelled || !stored || typeof stored.centerCode !== 'string'
          || typeof stored.shift !== 'string' || typeof stored.route !== 'string') return;
        setSelection((current) => current ?? stored);
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (!selection) return;
    void deviceStorage.set(LAST_SELECTION_KEY, JSON.stringify(selection)).catch(() => {});
  }, [selection]);

  useEffect(() => {
    if (!savedRoutesState?.needsWrite) return;
    const serialized = JSON.stringify(savedRoutesState.routes);
    savedRoutesWrite.current = savedRoutesWrite.current
      .then(() => deviceStorage.set(SAVED_ROUTES_KEY, serialized))
      .catch(() => { setMessage('기기에 노선을 저장하지 못했습니다.'); });
  }, [savedRoutesState]);

  useEffect(() => {
    const listener = CapacitorApp.addListener('backButton', ({ canGoBack }) => {
      // The photo viewer opens inside the stop detail dialog.
      const dialogs = document.querySelectorAll('dialog[open]');
      const sheet = dialogs[dialogs.length - 1];
      if (sheet) {
        sheet.dispatchEvent(new Event('cancel', { cancelable: true }));
        return;
      }
      if (activeTab === 'map' && mapSheet) {
        setMapSheet(null);
        return;
      }
      if (activeTab !== 'map') {
        tracker.begin('nearby');
        setLocating(false);
        setEditing(false);
        setNearbyResult(null);
        setUnmappedOnly(false);
        setQuery('');
        setActiveTab('map');
      } else if (canGoBack) {
        window.history.back();
      } else {
        void CapacitorApp.minimizeApp();
      }
    });
    return () => { void listener.then((handle) => handle.remove()); };
  }, [activeTab, mapSheet, tracker]);

  const stops = useMemo(() => flattenStops(center, selected.shift, selected.route), [center, selected.route, selected.shift]);
  const displayStops = useMemo<DisplayStop[]>(() => {
    if (!comparing) return needsReselection ? [] : stops;
    return compareList.flatMap((item, i) => {
      const card = centers[item.centerCode]?.data ?? null;
      if (!hasRoute(index?.centers[item.centerCode], item)) return [];
      return flattenStops(card, item.shift, item.route).filter(stop => !stop.timeNeedsCheck).map((stop) => ({ ...stop, compare: item, color: ROUTE_COLORS[i] }));
    }).sort((a, b) => (a.Time || '99:99').padStart(5, '0').localeCompare((b.Time || '99:99').padStart(5, '0')));
  }, [centers, index, compareList, comparing, stops, needsReselection]);
  const hasTimetable = displayStops.length > 0;
  const hasPlanned = displayStops.some(stop => stopNotice(stop).startsWith('운행 예정'));
  const hasUnconfirmed = displayStops.some(stop => stopNotice(stop) === '운행 확인 필요');
  const checkReturnTime = displayStops.some(stop => stop.timeNeedsCheck);
  const nearby = nearbyResult?.stops === displayStops ? nearbyResult.rows : null;
  const unmapped = useMemo(() => displayStops.filter(stop =>
    !shuttleCoordinates(stop.Latitude, stop.Longitude)), [displayStops]);
  const list = unmappedOnly && unmapped.length ? unmapped : nearby ?? displayStops;
  const visible = useMemo(() => filterStops(list, query), [list, query]);
  const currentCenterName = centerName(center || index?.centers[selected.centerCode], selected.centerCode);
  const routeSummary = selected.route || '전체 노선';

  const resetNearby = () => {
    tracker.begin('nearby');
    setUnmappedOnly(false);
    setNearbyResult(null);
    setLocating(false);
  };

  const updateSelection = (next: Selection) => {
    setMessage('');
    if (mapSheet !== 'routes') setMapSheet(null);
    setCompareMode(false);
    setPicked([]);
    setQuery('');
    setSelection(next);
    resetNearby();
  };

  const updateSavedRoutes = (update: (routes: SavedRoute[]) => SavedRoute[]) => {
    setSavedRoutesState((current) => {
      if (!current) return current;
      const resolved = resolveSavedRoutes(index, current.routes);
      const routes = update(resolved);
      return routes === resolved ? current : { routes, needsWrite: true };
    });
  };

  const saveCurrent = () => {
    if (!savedRoutesState) return;
    if (!center || !selected.route) {
      setMessage('센터와 노선을 먼저 선택해 주세요.');
      return;
    }
    const item: SavedRoute = { id: routeKey(selected), centerCode: selected.centerCode, centerName: currentCenterName, shift: selected.shift, route: selected.route, savedAt: new Date().toISOString() };
    updateSavedRoutes((current) => [item, ...current.filter((saved) => saved.id !== item.id)]);
    setMessage('내 셔틀에 저장했습니다.');
  };

  const canCompare = stops.some(stop => !!stop.Time);
  const addToCompare = () => {
    if (stops.length && !canCompare) {
      setMessage('시각이 확인된 노선만 비교할 수 있습니다.');
      return;
    }
    if (!center || !selected.route) {
      setMessage('센터와 노선을 먼저 선택해 주세요.');
      return;
    }
    const item: CompareItem = { id: routeKey(selected), centerCode: selected.centerCode, centerName: currentCenterName, shift: selected.shift, route: selected.route, savedAt: new Date().toISOString() };
    if (compareList.some((saved) => saved.centerCode === item.centerCode && saved.route === item.route &&
      (!item.shift || !saved.shift || item.shift === saved.shift))) {
      setMessage('이미 비교함에 담긴 노선입니다.');
      return;
    }
    if (compareList.length >= 5) {
      setMessage('비교함에는 최대 5개 노선까지 담을 수 있습니다.');
      return;
    }
    setCompareList((current) => [...resolveSavedRoutes(index, current), item]);
    setMessage('비교함에 노선을 추가했습니다.');
  };

  const routeExists = (item: CompareItem) => index
    ? hasRoute(index.centers[item.centerCode], item) : null;

  const markRead = (item: SavedRoute, seenId: string) => {
    if (!seenId || item.seenId === seenId) return;
    updateSavedRoutes(current => current.map(row => row.id === item.id ? { ...row, seenId } : row));
  };

  const openSavedRoute = (item: SavedRoute) => {
    setEditing(false);
    const status = routeExists(item);
    if (status === false) {
      updateSelection({ centerCode: item.centerCode, shift: '', route: '' });
      setMessage('노선이 변경됐습니다. 센터와 노선을 다시 선택해 주세요.');
      setActiveTab('map');
      return;
    }
    if (status && savedChanges?.[0]) markRead(item, savedChanges[0].id);
    updateSelection({ centerCode: item.centerCode, shift: item.shift, route: item.route });
    setActiveTab('map');
  };

  const moveSavedRoute = (indexToMove: number, direction: -1 | 1) => {
    updateSavedRoutes((current) => {
      const target = indexToMove + direction;
      if (target < 0 || target >= current.length) return current;
      const next = [...current];
      [next[indexToMove], next[target]] = [next[target], next[indexToMove]];
      return next;
    });
  };

  const shareSelection = async (stop?: DisplayStop) => {
    const source = stop?.compare ?? selected;
    const sharedSelection = stop ? {
      centerCode: source.centerCode,
      shift: String(stop.Shift || source.shift),
      route: String(stop['Route Name'] || source.route),
    } : source;
    if (!sharedSelection.centerCode) {
      setMessage('공유할 센터와 노선을 먼저 선택해 주세요.');
      return;
    }
    const notice = [
      stop ? stopNotice(stop) : hasUnconfirmed ? '운행 확인 필요' : hasPlanned ? '운행 예정' : '',
      (stop ? stop.timeNeedsCheck : checkReturnTime) && '퇴근 시각은 센터 공지를 확인해 주세요.',
    ].filter(Boolean).join(' · ');
    const detail = stop ? `${stop.Name} · ${stop.Time || '시간 미정'}\n${stop.Address || ''}` : `${currentCenterName} · ${routeSummary}`;
    try {
      await shareContent('물류센터 셔틀맵', [notice, detail].filter(Boolean).join('\n'), buildWebUrl(WEB_BASE_URL, sharedSelection));
      setMessage('셔틀 정보를 공유했습니다.');
    } catch {
      setMessage('공유를 취소했거나 사용할 수 없습니다.');
    }
  };

  const findNearby = async () => {
    if (!displayStops.length) {
      setMessage('먼저 센터와 노선을 선택해 주세요.');
      return;
    }
    setLocating(true);
    const token = tracker.begin('nearby');
    try {
      const location = await getCurrentLocation();
      if (!tracker.isCurrent('nearby', token)) return;
      const rows = sortStopsByDistance(displayStops, location) as DisplayStop[];
      if (!rows.length) {
        setMessage('주변을 검색할 수 있는 좌표가 없습니다.');
        return;
      }
      setQuery('');
      setUnmappedOnly(false);
      setMapSheet(null);
      setNearbyResult({ stops: displayStops, rows });
      setActiveTab('stops');
      setMessage('현재 위치에서 가까운 정류장 순으로 정렬했습니다.');
    } catch (cause) {
      const code = cause && typeof cause === 'object' && 'code' in cause ? cause.code : undefined;
      if (tracker.isCurrent('nearby', token)) setMessage(locationFailureMessage(code));
    } finally {
      if (tracker.isCurrent('nearby', token)) setLocating(false);
    }
  };

  const refreshChanges = () => window.dispatchEvent(new Event('shuttle:refresh-changes'));
  const refresh = () => {
    refreshChanges();
    setMessage('자료를 새로 확인하고 있습니다.');
    reload();
    resetNearby();
  };

  const go = (tab: TabId) => {
    if (tab === 'saved') refreshChanges();
    setMapSheet(null);
    resetNearby();
    setEditing(false);
    setPicked([]);
    if (tab !== 'stops') setQuery('');
    if (tab === activeTab) window.scrollTo({ top: 0, behavior: 'instant' });
    setActiveTab(tab);
  };
  const openFromAlert = useEffectEvent(() => go('saved'));
  useEffect(() => {
    const listener = onAlertTap(() => openFromAlert());
    const resume = CapacitorApp.addListener('resume', refreshChanges);
    return () => {
      void listener.then(handle => handle?.remove());
      void resume.then(handle => handle.remove());
    };
  }, []);
  const single = !comparing && Boolean(selected.route && selected.shift);
  const isSaved = savedRoutes.some(item => item.id === routeKey(selected));
  const inCompare = compareList.some(item => item.id === routeKey(selected));
  function changeComparison(value: boolean) {
    resetNearby();
    setQuery('');
    setCompareMode(value);
    if (value || comparing) setMapSheet(null);
  }

  const picker = comparing ? null : (
    <RoutePicker index={index} center={center} selected={selected} onSelect={next => {
      updateSelection(next);
      if (activeTab === 'map' && !centerCode) setMapSheet('routes');
    }} />
  );

  const finder = index && !comparing && <BoardingFinder base={DATA_BASE_URL}
    version={index.version} centers={index.centers} onSelect={row => {
      updateSelection({ centerCode: row.center, shift: row.shift, route: row.route });
      setMapSheet(null);
      if (activeTab === 'stops') setQuery(row.name);
    }} />;

  const nearbyButton = (
    <button className="nearby" disabled={locating || !displayStops.length}
      aria-pressed={!!nearby} onClick={() => nearby ? resetNearby() : void findNearby()}>
      <Icon name="near" />{locating ? '위치 확인 중' : nearby ? '거리순 해제' : '내 주변 정류장'}
    </button>
  );

  const locationNote = unmapped.length > 0 && (
    <button className="location-note" aria-pressed={unmappedOnly} onClick={() => {
      setMapSheet(null);
      resetNearby();
      setQuery('');
      setUnmappedOnly(!unmappedOnly);
      setActiveTab('stops');
    }}>
      <Icon name="info" />
      {unmappedOnly ? '위치 확인이 필요한 정류장만 표시 중' : `지도에 표시할 수 없는 정류장 ${unmapped.length}곳`}
      {unmappedOnly ? <span>해제</span> : <Icon name="right" />}
    </button>
  );

  const comparison = compareList.length > 0 && (activeTab === 'map' || comparing) && (
    <section className="comparison card">
      <div className="line-title">
        <h2>노선 비교 <em>{compareList.length} / 5</em></h2>
        <button className="link" onClick={() => { setCompareList([]); changeComparison(false); }}>비교함 비우기</button>
      </div>
      {compareList.map((item, i) => (
        <div key={item.id} className="compare-row">
          <i style={{ background: ROUTE_COLORS[i] }} />
          <span>{displayName(item.centerName, item.centerCode)} · {item.shift || '모든 근무조'} · <strong>{item.route}</strong></span>
          <button aria-label={`${item.route} 비교에서 삭제`} onClick={() => {
            setCompareList(current => resolveSavedRoutes(index, current).filter(saved => saved.id !== item.id));
            if (compareList.length <= 2) changeComparison(false);
          }}><Icon name="close" /></button>
        </div>
      ))}
      {comparing ? <button className="secondary" onClick={() => changeComparison(false)}>비교 종료</button>
        : compareList.length < 2 ? <p>다른 노선을 선택하고 ‘비교함에 추가’를 한 번 더 눌러 주세요.</p>
        : <button className="primary" onClick={() => changeComparison(true)}>선택한 노선 비교</button>}
    </section>
  );
  const loading = <div className="loading card" role="status"><i />{centerLoading ? '정류장을 불러오고 있어요' : '센터를 불러오고 있어요'}</div>;
  const savedCards = (limit?: number) => savedRoutes.slice(0, limit).map((item, i) => {
    const check = routeExists(item) === false;
    return <article key={item.id} className="saved-item card">
      <button className="saved-open" onClick={() => openSavedRoute(item)} disabled={editing}>
        {!editing && <span className="tile"><Icon name="bus" /></span>}
        <span>
          <small>{displayName(item.centerName, item.centerCode)} · {item.shift || '모든 근무조'}</small>
          <strong>{item.route}</strong>
          {check && <small className="warning">노선 변경 · 다시 선택해 주세요</small>}
        </span>
        {!editing && <Icon name="right" />}
      </button>
      {!editing && !check && <SavedChanges entries={savedChanges} center={item.centerCode} shift={item.shift}
        route={item.route} watch={item} seenId={item.seenId} onRead={id => markRead(item, id)}
        onDetails={href => openExternal(WEB_BASE_URL + href)} />}
      {!editing && (!check || item.alertAfter) && <WatchControls driver={deviceAlerts} item={item}
        enabled={!!savedChanges?.[0] && !check} onChange={(active, device) => {
          const config = active && item.alertAfter ? { deviceAlert: device }
            : watchSettings(active ? savedChanges?.[0] : undefined, device);
          updateSavedRoutes(current => current.map(row => row.id === item.id ? { ...row, ...config } : row));
        }} />}
      {editing && <div className="reorder">
        <button aria-label={`${item.route} 위로 이동`} disabled={i === 0} onClick={() => moveSavedRoute(i, -1)}><Icon name="up" /></button>
        <button aria-label={`${item.route} 아래로 이동`} disabled={i === savedRoutes.length - 1} onClick={() => moveSavedRoute(i, 1)}><Icon name="down" /></button>
        <button className="danger" aria-label={`${item.route} 삭제`} onClick={() => {
          if (!window.confirm(`${item.route} 노선을 내 셔틀에서 삭제할까요?`)) return;
          updateSavedRoutes(current => current.filter(saved => saved.id !== item.id));
          if (savedRoutes.length === 1) setEditing(false);
          setMessage('내 셔틀에서 삭제했습니다.');
        }}><Icon name="trash" /></button>
      </div>}
    </article>;
  });

  return (
    <div className={mapActive ? 'mobile-app map-mode' : 'mobile-app'}>
      {mapActive ? <header className="map-header">
        <button className="map-selector" aria-haspopup="dialog" onClick={() => setMapSheet('routes')}>
          <span className="brand-image" aria-hidden="true" />
          <span className="map-selection">
            <span className="center-identity">
              <strong>{comparing ? '노선 비교' : displayName(currentCenterName, centerCode)}</strong>
              <b>{comparing ? compareList.length + '개' : centerCode}</b>
            </span>
            <small>{comparing ? '비교할 노선 변경' : (selected.shift || '모든 근무조') + ' · ' + (selected.route || '모든 노선')}</small>
          </span>
          <Icon name="chevron" />
        </button>
        {!comparing && selected.route && <button className="map-save" aria-pressed={isSaved}
          disabled={!savedRoutesState || !stops.length} aria-label={isSaved ? '내 셔틀에서 보기' : '노선 저장'}
          onClick={() => isSaved ? go('saved') : saveCurrent()}>
          <Icon name="heart" />
        </button>}
      </header> : <header className="app-header">
        <div><Brand />
          <button className="sync" onClick={refresh} disabled={refreshing} aria-label="자료 새로고침">
            <span>{refreshing ? '확인 중' : offline && index ? '저장 자료' : '새로고침'}</span>
            <Icon name="refresh" />
          </button>
        </div>
      </header>}
      <main>
        {error && <div className="error" role="alert"><span>{error}</span>
          {needsReselection ? <button onClick={() => {
            updateSelection({ centerCode, shift: '', route: '' });
            go('stops');
          }}>다시 선택</button> : <button onClick={refresh}>다시 시도</button>}
        </div>}
        {offlineNote && <p className="offline" role="status">{offlineNote} · 운행 정보를 다시 확인해 주세요.</p>}
        {writeFailed && <p className="offline">기기에 자료를 저장하지 못했습니다. 저장 공간을 확인해 주세요.</p>}
        {(mapActive || activeTab === 'stops') && hasPlanned &&
          <p className="offline">운행 예정 · 지도 위치는 참고용입니다. 운행 시작일과 탑승지는 센터 공지를 확인해 주세요.</p>}
        {(mapActive || activeTab === 'stops') && hasUnconfirmed &&
          <p className="offline">운행 확인 필요 · 시간과 위치가 불완전합니다. 센터 공지를 확인해 주세요.</p>}
        {(mapActive || activeTab === 'stops') && checkReturnTime &&
          <p className="offline">미확인으로 표시된 퇴근 시각은 센터 공지에서 확인해 주세요.</p>}
        {mapActive && <>
          {mapSheet === 'routes' && <Sheet title={comparing ? '노선 비교' : '센터와 노선 변경'} onDismiss={() => setMapSheet(null)}>
            <div className="sheet-scroll map-options">
              {picker}
              {finder}
              {error && <p role="alert" className="inline-note">{error}</p>}
              <div className="map-tools">
                {!comparing && <>
                  <button onClick={addToCompare} disabled={!selected.route || !canCompare || inCompare}>
                    <Icon name="compare" />{inCompare ? '비교함에 담김' : '비교함에 추가'}
                  </button>
                  <button disabled={!center} onClick={() => { setMapSheet(null); void shareSelection(); }}><Icon name="share" />노선 공유</button>
                </>}
                {nearbyButton}
                <button onClick={() => { setMapSheet(null); refresh(); }} disabled={refreshing}><Icon name="refresh" />자료 새로고침</button>
              </div>
              {comparison}
              {message && <p className="inline-note" role="status">{message}</p>}
              {!single && !comparing && <p className="inline-note">지도에서 원 안의 숫자는 모여 있는 정류장 수예요. 근무조와 노선을 고르면 탑승 순서를 볼 수 있어요.</p>}
            </div>
            <div className="map-apply">
              <button className={!comparing && compareList.length > 1 ? 'secondary' : 'primary'} onClick={() => setMapSheet(null)}>
                {comparing ? '비교 지도로 돌아가기' : centerLoading ? '정류장 불러오는 중' : compareList.length > 1 ? '현재 노선만 보기' : '지도 보기'}
              </button>
            </div>
          </Sheet>}
          {centerLoading ? loading : hasTimetable && <div className="map-stage">
            <ShuttleMap stops={displayStops} single={single} onPick={setPicked} />
            {displayStops.length > 0 && <TimetablePanel key={comparing ? 'comparison' : routeKey(selected)}
              stops={displayStops} single={single} comparing={comparing} locationNote={locationNote}
              open={mapSheet === 'timetable'} onChange={open => setMapSheet(open ? 'timetable' : null)} onPick={setPicked} />}
          </div>}
        </>}
        {activeTab === 'map' && !mapActive && <>
          <div className="hero">
            <p><Icon name="bus" />쿠팡 물류센터</p>
            <h1>오늘의 <em>셔틀 노선</em></h1>
          </div>
          {picker}
          {finder}
          {!index && indexLoading ? loading : <>
            {!!savedRoutes.length && <>
              <div className="line-title"><h2>내 셔틀</h2><button className="link" onClick={() => go('saved')}>전체 보기 <Icon name="right" /></button></div>
              {savedCards(2)}
            </>}
            <div className="shortcut-grid">
              <button className="card" onClick={() => go('stops')}>
                <div className="art shelter" /><strong>정류장 안내</strong><small>주소와 탑승 시각</small>
              </button>
              <button className="card" onClick={() => openExternal(`${WEB_BASE_URL}/guide`)}>
                <div className="art guide" /><strong>이용 가이드</strong><small>처음 타는 셔틀 <Icon name="external" /></small>
              </button>
            </div>
          </>}
          <p className="disclaimer"><Icon name="info" />탑승 전 소속 센터의 최신 공지를 확인하세요.</p>
        </>}
        {activeTab === 'stops' && <>
          <div className="page-title"><h1>정류장 시간표</h1>{hasTimetable && nearbyButton}</div>
          {picker}
          {finder}
          {comparison}
          {centerLoading || (!index && indexLoading) ? loading : !centerCode && !comparing ?
            <div className="empty card"><div className="art shelter" /><h2>어디에서 타시나요?</h2>
              <p>센터를 고르면 노선명을 몰라도 정류장 이름이나 주소로 찾을 수 있어요.</p>
            </div> : hasTimetable && <>
              {locationNote}
              <Search label="정류장·주소·노선 검색" value={query} onChange={setQuery} />
              <div className="line-title">
                <h2>{query ? '검색 결과' : '정류장'} <em aria-live="polite">{visible.length}곳</em></h2>
                <small>{unmappedOnly && unmapped.length ? '위치 확인 필요' : nearby ? '가까운 순' : comparing ? '시간순' : single ? '탑승 순서' : '노선별 탑승 순서'}</small>
              </div>
              {visible.length ? <section className="card">
                <Timetable key={`${routeKey(selected)}-${query}-${comparing}`} stops={visible}
                  showRoute={!single || !!nearby || unmappedOnly || !!query} onPick={setPicked} />
              </section> : <div className="empty card">
                <Icon name="search" /><h2>일치하는 정류장이 없어요</h2><p>검색어를 줄이거나 노선 선택을 바꿔 보세요.</p>
                {query && <button className="secondary" onClick={() => setQuery('')}>검색어 지우기</button>}
              </div>}
            </>}
        </>}
        {activeTab === 'saved' && <>
          <div className="page-title"><h1>내 셔틀 <em>{savedRoutes.length}</em></h1>
            {!!savedRoutes.length && <button className="edit" onClick={() => setEditing(!editing)}>{editing ? '완료' : '편집'}</button>}
          </div>
          {savedRoutesState?.skipped && <p className="offline">읽을 수 없거나 중복된 노선을 제외했습니다. 필요한 노선을 다시 저장해 주세요.</p>}
          {savedRoutesFailed ? <p className="error">기기에 저장한 노선을 읽을 수 없습니다.</p>
            : !savedRoutesState ? <p role="status">저장한 노선을 불러오고 있습니다.</p>
            : !savedRoutes.length ? <div className="empty card">
              <div className="art guide" /><h2>자주 타는 셔틀을 모아 보세요</h2>
              <p>지도에서 노선을 선택하고 하트 버튼을 누르면 다음부터 바로 열 수 있어요.</p>
              <button className="primary" onClick={() => go('map')}><Icon name="search" />노선 찾아보기</button>
            </div> : <>
              <p className="hint">{editing ? '화살표로 순서를 바꾸거나 휴지통을 눌러 삭제하세요.' : '노선을 누르면 지도와 시간표가 열립니다.'}</p>
              {!!routeAlerts.count && <p role="status">새 변경 · {routeAlerts.text}</p>}
              {routeAlerts.failed && <p role="alert">기기 알림을 보내지 못했습니다. 알림 권한을 확인하세요.</p>}
              {savedChanges === null && <p role="status">변경 이력을 불러오지 못했습니다. 센터 공지를 확인하세요.</p>}
              {savedCards()}
            </>}
        </>}
        {activeTab === 'more' && <More synced={synced} offline={offline} canClear={!!savedRoutesState}
          onClear={async () => {
            if (!window.confirm('저장한 시간표와 즐겨찾기를 모두 삭제할까요?')) return;
            try {
              await repository.clearAllCaches(Object.keys(index?.centers || {}));
              updateSavedRoutes(() => []);
              clearAlertDeliveries();
              setMessage('저장한 자료를 삭제했습니다.');
            } catch { setMessage('일부 저장 자료를 삭제하지 못했습니다.'); }
          }} />}
      </main>
      {picked.length > 0 && <StopSheet items={picked} onDismiss={() => setPicked([])} onSelect={setPicked}
        onRoute={stop => {
          updateSelection({ centerCode: stop.compare?.centerCode ?? centerCode, shift: stop.Shift || '', route: stop['Route Name'] || '' });
          go('map');
        }}
        onCopy={stop => {
          setPicked([]);
          void copyText(stop.Address).then(() => setMessage('정류장 주소를 복사했습니다.')).catch(() => setMessage('주소를 복사하지 못했습니다.'));
        }}
        onShare={stop => { setPicked([]); void shareSelection(stop); }} />}
      {message && mapSheet !== 'routes' && <div className="toast" role="status">{message}<button aria-label="안내 닫기" onClick={() => setMessage('')}><Icon name="close" /></button></div>}
      {activeTab !== 'saved' && !message && !picked.length && !mapSheet &&
        <RouteAlertBanner summary={routeAlerts} onOpen={() => go('saved')} />}
      <nav className="bottom-nav" aria-label="앱 메뉴">
        <div>{TABS.map(([tab, label, icon]) => <button key={tab} aria-current={activeTab === tab ? 'page' : undefined} onClick={() => go(tab)}>
          <Icon name={icon} /><span>{label}{tab === 'saved' && !!routeAlerts.count &&
            <b className="shuttle-alert-count" aria-label={`변경 ${routeAlerts.count}건`}>{routeAlerts.count}</b>}</span>
        </button>)}</div>
      </nav>
    </div>
  );
}

const sections: { title: string; links: [string, string, IconName][] }[] = [
  { title: '셔틀 이용 안내', links: [
    ['centers', '센터 안내', 'center'], ['guide', '셔틀 이용 가이드', 'route'],
    ['faq', '자주 묻는 질문', 'help'], ['contact', '문의·데이터 제보', 'chat'],
  ] },
  { title: '자료 및 정책', links: [
    ['updates', '데이터 변경 이력', 'clock'], ['operations', '운영 및 데이터 정책', 'info'],
    ['privacy', '개인정보처리방침', 'privacy'], ['terms', '이용약관', 'list'],
  ] },
];

function More({ synced, offline, canClear, onClear }: { synced: string; offline: boolean; canClear: boolean; onClear: () => void }) {
  return <>
    <div className="page-title"><h1>더보기</h1></div>
    <div className="info-hero">
      <div><strong>물류센터 셔틀맵</strong><p>{offline ? '기기의 저장 자료 사용 중' : synced ? `센터 동기화 · ${synced}` : '비공식 셔틀 안내 서비스'}</p></div>
      <div className="art chat" />
    </div>
    {sections.map(({ title, links }) => <section key={title}>
      <h2 className="group-label">{title}</h2>
      <div className="card menu">
        {links.map(([path, text, icon]) =>
          <button key={path} onClick={() => openExternal(`${WEB_BASE_URL}/${path}`)}>
            <Icon name={icon} />{text}<Icon name="external" />
          </button>)}
      </div>
    </section>)}
    <div className="card settings">
      <div><strong>저장 자료 관리</strong><small>오프라인 시간표와 즐겨찾기</small></div>
      <button className="danger" disabled={!canClear} onClick={onClear}>모두 삭제</button>
    </div>
    <p className="disclaimer">이 앱은 비공식 참고 서비스입니다. 실제 운행 정보는 소속 센터의 최신 공식 공지를 확인해 주세요.</p>
  </>;
}
