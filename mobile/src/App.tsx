import { useEffect, useMemo, useRef, useState } from 'react';
import { App as CapacitorApp } from '@capacitor/app';
import { Icon, type IconName } from './Icon';
import { RoutePicker, Search } from './RoutePicker';
import { ShuttleMap } from './ShuttleMap';
import { Timetable, StopSheet, filterStops } from './Timetable';
import { shuttleCoordinates } from './services/mapProvider.mjs';
import { displayName, locationFailureMessage } from './services/routeView.mjs';
import type { CenterCard, DisplayStop, SavedRoute, Selection, ShuttleIndex, TabId } from './types';
import { DataRepository, LatestRequestTracker } from './services/dataRepository.mjs';
import { copyText, getCurrentLocation, openExternal, shareContent } from './services/device';
import { deviceStorage } from './services/storage';
import { sortStopsByDistance } from './services/nearbyStops';
import { buildWebUrl } from './services/shuttleLinks.mjs';

const DATA_BASE_URL = import.meta.env.VITE_DATA_BASE_URL || 'https://coupangshuttle.pages.dev';
const SAVED_ROUTES_KEY = 'mobile-saved-routes-v1';
const LAST_SELECTION_KEY = 'mobile-last-selection-v1';
const EMPTY_SELECTION: Selection = { centerCode: '', shift: '', route: '' };
type Source = 'network' | 'cache';
type CenterRequest = { code: string; version: string };
type CenterResult =
  | { request: CenterRequest; status: 'ready'; card: CenterCard; source: Source; syncedAt: string }
  | { request: CenterRequest; status: 'error' };
type SavedRoutesState = { routes: SavedRoute[]; needsWrite: boolean };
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
      routeStops.forEach((stop, index) => stops.push({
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

function routeKey(selection: Selection) {
  return `${selection.centerCode}::${selection.shift}::${selection.route}`;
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
  const [index, setIndex] = useState<ShuttleIndex | null>(null);
  const [indexSource, setIndexSource] = useState<Source | null>(null);
  const [indexRequest, setIndexRequest] = useState(0);
  const [settledIndexRequest, setSettledIndexRequest] = useState<number | null>(null);
  const [indexFailed, setIndexFailed] = useState(false);
  const [centerResult, setCenterResult] = useState<CenterResult | null>(null);
  const [centerCache, setCenterCache] = useState<Record<string, CenterCard>>({});
  const [selection, setSelection] = useState<Selection | null>(null);
  const [savedRoutesState, setSavedRoutesState] = useState<SavedRoutesState | null>(null);
  const [savedRoutesFailed, setSavedRoutesFailed] = useState(false);
  const savedRoutesWrite = useRef(Promise.resolve());
  const [compareList, setCompareList] = useState<CompareItem[]>([]);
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

  const indexLoading = settledIndexRequest !== indexRequest;
  const selected = selection && index && Object.prototype.hasOwnProperty.call(index.centers, selection.centerCode) ? selection : EMPTY_SELECTION;
  const centerCode = selected.centerCode;
  const centerRequest = useMemo<CenterRequest | null>(() => {
    return index && centerCode ? { code: centerCode, version: index.version } : null;
  }, [centerCode, index]);
  const currentCenterResult = centerResult?.request === centerRequest ? centerResult : null;
  const availableCenter = currentCenterResult?.status === 'ready' ? currentCenterResult : null;
  const center = availableCenter?.card ?? null;
  const centerLoading = centerRequest !== null && currentCenterResult === null;
  const error = currentCenterResult?.status === 'error'
    ? '선택한 센터 정보를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.'
    : !index && indexFailed && !indexLoading
      ? '셔틀 자료를 불러오지 못했습니다. 인터넷 연결을 확인한 뒤 새로고침해 주세요.'
      : '';
  const savedRoutes = savedRoutesState?.routes ?? [];

  useEffect(() => {
    const controller = new AbortController();
    repository.loadIndex(controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        setIndex(result.data as ShuttleIndex);
        setIndexSource(result.source as Source);
        setIndexFailed(false);
        setSettledIndexRequest(indexRequest);
        if (indexRequest > 0) setMessage(result.source === 'network' ? '최신 자료를 확인했습니다.' : '오프라인 저장 자료를 표시하고 있습니다.');
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setIndexFailed(true);
        setSettledIndexRequest(indexRequest);
        if (indexRequest > 0) setMessage('새 자료를 확인하지 못했습니다.');
      });
    return () => controller.abort();
  }, [indexRequest, repository]);

  useEffect(() => {
    let cancelled = false;
    void readJson<SavedRoute[]>(SAVED_ROUTES_KEY, [])
      .then((routes) => {
        if (!Array.isArray(routes)) throw new Error('저장한 노선 자료 형식을 확인할 수 없습니다.');
        if (!cancelled) setSavedRoutesState({ routes, needsWrite: false });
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
    if (!centerRequest) return;
    const controller = new AbortController();
    repository.loadCenter(centerRequest.code, centerRequest.version, controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        const card = result.data as CenterCard;
        setCenterResult({
          request: centerRequest,
          status: 'ready',
          card,
          source: result.source as Source,
          syncedAt: result.savedAt || new Date().toISOString(),
        });
        setCenterCache((current) => ({ ...current, [centerRequest.code]: card }));
      })
      .catch(() => {
        if (!controller.signal.aborted) setCenterResult({ request: centerRequest, status: 'error' });
      });
    return () => controller.abort();
  }, [centerRequest, repository]);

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
    const listener = CapacitorApp.addListener('backButton', () => {
      const sheet = document.querySelector('dialog[open]');
      if (sheet) {
        sheet.dispatchEvent(new Event('cancel', { cancelable: true }));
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
      }
      else if (window.history.length > 1) window.history.back();
    });
    return () => { void listener.then((handle) => handle.remove()); };
  }, [activeTab, tracker]);

  const stops = useMemo(() => flattenStops(center, selected.shift, selected.route), [center, selected.route, selected.shift]);
  const compareStops = useMemo<DisplayStop[]>(() => {
    if (!compareMode) return stops;
    return compareList.flatMap((item, i) => {
      const card = centerCache[item.centerCode] ?? null;
      return flattenStops(card, item.shift, item.route).map((stop) => ({ ...stop, compare: item, color: ROUTE_COLORS[i] }));
    }).sort((a, b) => (a.Time || '99:99').padStart(5, '0').localeCompare((b.Time || '99:99').padStart(5, '0')));
  }, [centerCache, compareList, compareMode, stops]);
  const displayStops: DisplayStop[] = compareMode ? compareStops : stops;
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
    setCompareMode(false);
    setPicked([]);
    setQuery('');
    setSelection(next);
    resetNearby();
  };

  const updateSavedRoutes = (update: (routes: SavedRoute[]) => SavedRoute[]) => {
    setSavedRoutesState((current) => {
      if (!current) return current;
      const routes = update(current.routes);
      return routes === current.routes ? current : { routes, needsWrite: true };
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

  const addToCompare = () => {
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
    setCompareList((current) => [...current, item]);
    setMessage('비교함에 노선을 추가했습니다.');
  };

  const routeExists = (item: CompareItem) => {
    if (index && !Object.hasOwn(index.centers, item.centerCode)) return false;
    const card = centerCache[item.centerCode] ?? index?.centers[item.centerCode];
    if (!card?.shifts) return null;
    if (item.shift) return Boolean(card.shifts[item.shift]?.[item.route]);
    return Object.values(card.shifts).some((routes) => Boolean(routes[item.route]));
  };

  const openSavedRoute = (item: SavedRoute) => {
    setEditing(false);
    const status = routeExists(item);
    if (status === false) {
      setMessage('노선이 변경됐습니다. 센터와 노선을 다시 선택해 주세요.');
      updateSelection({ centerCode: item.centerCode, shift: '', route: '' });
      setActiveTab('map');
      return;
    }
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
    const detail = stop ? `${stop.Name} · ${stop.Time || '시간 미정'}\n${stop.Address || ''}` : `${currentCenterName} · ${routeSummary}`;
    try {
      await shareContent('물류센터 셔틀맵', detail, buildWebUrl(DATA_BASE_URL, sharedSelection));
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

  const refresh = () => {
    setMessage('자료를 새로 확인하고 있습니다.');
    setIndexRequest((current) => current + 1);
    resetNearby();
  };

  const offline = indexFailed || indexSource === 'cache' || availableCenter?.source === 'cache';
  useEffect(() => {
    if (!offline && !error) return;
    const retry = () => setIndexRequest(current => current + 1);
    window.addEventListener('online', retry);
    return () => window.removeEventListener('online', retry);
  }, [offline, error]);
  const lastSyncedAt = availableCenter?.syncedAt;

  const go = (tab: TabId) => {
    resetNearby();
    setEditing(false);
    setPicked([]);
    if (tab !== 'stops') setQuery('');
    if (tab === activeTab) window.scrollTo({ top: 0, behavior: 'instant' });
    setActiveTab(tab);
  };
  const comparing = compareMode && compareList.length >= 2;
  const single = !comparing && Boolean(selected.route && selected.shift);
  const isSaved = savedRoutes.some(item => item.id === routeKey(selected));
  const inCompare = compareList.some(item => item.id === routeKey(selected));
  const synced = lastSyncedAt ? new Date(lastSyncedAt).toLocaleString('ko-KR', {
    month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit',
  }) : '';

  function changeComparison(value: boolean) {
    resetNearby();
    setQuery('');
    setCompareMode(value);
  }

  const picker = comparing ? null : (
    <RoutePicker index={index} center={center} selected={selected} onSelect={updateSelection} />
  );

  const nearbyButton = (
    <button className="nearby" disabled={locating || !displayStops.length}
      aria-pressed={!!nearby} onClick={() => nearby ? resetNearby() : void findNearby()}>
      <Icon name="near" />{locating ? '위치 확인 중' : nearby ? '거리순 해제' : '내 주변 정류장'}
    </button>
  );

  const locationNote = unmapped.length > 0 && (
    <button className="location-note" aria-pressed={unmappedOnly} onClick={() => {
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
            setCompareList(current => current.filter(saved => saved.id !== item.id));
            if (compareList.length <= 2) changeComparison(false);
          }}><Icon name="close" /></button>
        </div>
      ))}
      {comparing ? <button className="secondary" onClick={() => changeComparison(false)}>비교 종료</button>
        : compareList.length < 2 ? <p>다른 노선을 선택하고 ‘비교’를 한 번 더 눌러 주세요.</p>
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
    <div className="mobile-app">
      <header className="app-header">
        <div><Brand />
          <button className="sync" onClick={refresh} disabled={indexLoading} aria-label="자료 새로고침">
            <span>{indexLoading ? '확인 중' : offline && index ? '저장 자료' : '새로고침'}</span>
            <Icon name="refresh" />
          </button>
        </div>
      </header>
      <main>
        {error && <div className="error" role="alert"><span>{error}</span><button onClick={refresh}>다시 시도</button></div>}
        {offline && index && <p className="offline">저장 자료를 표시하고 있어요. 운행 정보가 달라졌을 수 있습니다.</p>}
        {activeTab === 'map' && <>
          <div className={centerCode ? 'hero compact' : 'hero'}>
            <p><Icon name="bus" />쿠팡 물류센터</p>
            <h1>오늘의 <em>셔틀 노선</em></h1>
          </div>
          {picker}
          {comparison}
          {centerLoading || (!index && indexLoading) ? loading : !centerCode ? <>
            {!!savedRoutes.length && <>
              <div className="line-title"><h2>내 셔틀</h2><button className="link" onClick={() => go('saved')}>전체 보기 <Icon name="right" /></button></div>
              {savedCards(2)}
            </>}
            <div className="shortcut-grid">
              <button className="card" onClick={() => go('stops')}>
                <div className="art shelter" /><strong>정류장 안내</strong><small>주소와 탑승 시각</small>
              </button>
              <button className="card" onClick={() => openExternal(`${DATA_BASE_URL}/guide`)}>
                <div className="art guide" /><strong>이용 가이드</strong><small>처음 타는 셔틀 <Icon name="external" /></small>
              </button>
            </div>
          </> : center && <>
            <div className="line-title map-heading">
              <h2>{comparing ? '비교 지도' : selected.route ? '노선 지도' : '전체 노선'} <em>{displayStops.length - unmapped.length}곳</em></h2>
              {!comparing && <div className="route-actions">
                {selected.route && <>
                  <button disabled={!savedRoutesState || !stops.length} aria-pressed={isSaved}
                    aria-label={isSaved ? '내 셔틀에서 보기' : '노선 저장'} onClick={() => isSaved ? go('saved') : saveCurrent()}>
                    <Icon name="heart" />{isSaved ? '저장됨' : '저장'}
                  </button>
                  <button onClick={addToCompare} aria-pressed={inCompare} aria-label="노선 비교함에 추가">
                    <Icon name="compare" />비교
                  </button>
                </>}
                <button onClick={() => void shareSelection()} aria-label="노선 공유"><Icon name="share" /></button>
              </div>}
            </div>
            <section className="map-panel card">
              <ShuttleMap key={routeKey(selected)} stops={displayStops} single={single} onPick={setPicked} />
              <div className="map-links">
                {nearbyButton}
                <button onClick={() => go('stops')}><Icon name="list" />정류장 시간표<Icon name="right" /></button>
              </div>
            </section>
            {locationNote}
            {!displayStops.length ? <p className="inline-note">선택한 조건에 맞는 정류장이 없습니다. 근무조와 노선을 다시 선택해 주세요.</p>
              : single || comparing ? <>
                {single && !unmapped.length && displayStops.length > 1 && <p className="inline-note">점선은 정류장 순서를 표시하며 실제 주행 경로와 다를 수 있어요.</p>}
                <div className="line-title"><h2>{comparing ? '시간순 비교' : '탑승 순서'}</h2>
                  <button className="link" onClick={() => go('stops')}>전체 보기 <Icon name="right" /></button>
                </div>
                <div className="card"><Timetable stops={displayStops.slice(0, 3)} onPick={setPicked} showRoute={comparing} /></div>
              </> : <p className="inline-note">원 안의 숫자는 모여 있는 정류장 수예요. 근무조와 노선을 고르면 탑승 순서를 볼 수 있어요.</p>}
          </>}
          <p className="disclaimer"><Icon name="info" />탑승 전 소속 센터의 최신 공지를 확인하세요.</p>
        </>}
        {activeTab === 'stops' && <>
          <div className="page-title"><h1>정류장 시간표</h1>{!!center && nearbyButton}</div>
          {picker}
          {comparison}
          {centerLoading || (!index && indexLoading) ? loading : !centerCode ?
            <div className="empty card"><div className="art shelter" /><h2>어디에서 타시나요?</h2>
              <p>센터를 고르면 노선명을 몰라도 정류장 이름이나 주소로 찾을 수 있어요.</p>
            </div> : center && <>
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
          {savedRoutesFailed ? <p className="error">기기에 저장한 노선을 읽을 수 없습니다.</p>
            : !savedRoutesState ? <p role="status">저장한 노선을 불러오고 있습니다.</p>
            : !savedRoutes.length ? <div className="empty card">
              <div className="art guide" /><h2>자주 타는 셔틀을 모아 보세요</h2>
              <p>지도에서 노선을 선택하고 하트 버튼을 누르면 다음부터 바로 열 수 있어요.</p>
              <button className="primary" onClick={() => go('map')}><Icon name="search" />노선 찾아보기</button>
            </div> : <>
              <p className="hint">{editing ? '화살표로 순서를 바꾸거나 휴지통을 눌러 삭제하세요.' : '노선을 누르면 지도와 시간표가 열립니다.'}</p>
              {savedCards()}
            </>}
        </>}
        {activeTab === 'more' && <More synced={synced} offline={offline} canClear={!!savedRoutesState}
          onClear={async () => {
            if (!window.confirm('저장한 시간표와 즐겨찾기를 모두 삭제할까요?')) return;
            try {
              await repository.clearAllCaches(Object.keys(index?.centers || {}));
              updateSavedRoutes(() => []);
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
      {message && <div className="toast" role="status">{message}<button aria-label="안내 닫기" onClick={() => setMessage('')}><Icon name="close" /></button></div>}
      <nav className="bottom-nav" aria-label="앱 메뉴">
        <div>{TABS.map(([tab, label, icon]) => <button key={tab} aria-current={activeTab === tab ? 'page' : undefined} onClick={() => go(tab)}>
          <Icon name={icon} /><span>{label}</span>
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
          <button key={path} onClick={() => openExternal(`${DATA_BASE_URL}/${path}`)}>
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
