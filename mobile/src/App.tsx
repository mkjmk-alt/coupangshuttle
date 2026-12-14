import { useEffect, useMemo, useRef, useState } from 'react';
import { App as CapacitorApp } from '@capacitor/app';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { CenterCard, NearbyStop, SavedRoute, ShuttleIndex, ShuttleStop, TabId } from './types';
import { DataRepository, LatestRequestTracker } from './services/dataRepository.mjs';
import { copyText, getCurrentLocation, openDirections, openExternal, shareContent } from './services/device';
import { deviceStorage } from './services/storage';
import { formatDistance, sortStopsByDistance } from './services/nearbyStops';
import { chooseMapProvider, createKakaoMapsLoader, locateStops, shuttleCoordinates } from './services/mapProvider.mjs';
import { buildWebUrl } from './services/shuttleLinks.mjs';

const DATA_BASE_URL = import.meta.env.VITE_DATA_BASE_URL || 'https://coupangshuttle.pages.dev';
const SAVED_ROUTES_KEY = 'mobile-saved-routes-v1';
const LAST_SELECTION_KEY = 'mobile-last-selection-v1';
const KAKAO_API_KEY = (import.meta.env.VITE_KAKAO_APP_KEY || '').trim();
const loadKakaoMaps = createKakaoMapsLoader(window, document);

type Selection = { centerCode: string; shift: string; route: string };
const EMPTY_SELECTION: Selection = { centerCode: '', shift: '', route: '' };
type Source = 'network' | 'cache';
type CenterRequest = { code: string; version: string };
type CenterResult =
  | { request: CenterRequest; status: 'ready'; card: CenterCard; source: Source; syncedAt: string }
  | { request: CenterRequest; status: 'error' };
type SavedRoutesState = { routes: SavedRoute[]; needsWrite: boolean };
type CompareItem = SavedRoute;
type DisplayStop = ShuttleStop & { compare?: CompareItem };

type MapPoint = { lat: number; lng: number };
type MappedStop = MapPoint & { stop: ShuttleStop };
type KakaoBounds = { extend(position: object): void };
type KakaoMap = { setBounds(bounds: KakaoBounds, top: number, right: number, bottom: number, left: number): void };
type KakaoMarker = { setMap(map: KakaoMap | null): void };
type KakaoMaps = {
  Map: new (element: HTMLElement, options: { center: object; level: number }) => KakaoMap;
  LatLng: new (latitude: number, longitude: number) => object;
  LatLngBounds: new () => KakaoBounds;
  Marker: new (options: { map: KakaoMap; position: object }) => KakaoMarker;
};

function centerName(card: CenterCard | undefined, code: string) {
  return card?.center?.name || code;
}

function centerPoint(card: CenterCard | undefined): MapPoint {
  const coordinates = shuttleCoordinates(card?.center?.lat, card?.center?.lng);
  return coordinates ? { lat: coordinates.latitude, lng: coordinates.longitude } : { lat: 36.5, lng: 127.5 };
}

function flattenStops(card: CenterCard | null, shift: string, route: string) {
  if (!card?.shifts) return [] as ShuttleStop[];
  const stops: ShuttleStop[] = [];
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

function Icon({ name }: { name: 'map' | 'pin' | 'heart' | 'more' | 'search' | 'share' | 'refresh' | 'external' | 'copy' | 'chevron' }) {
  const paths = {
    map: 'M3 5.4 8.5 3l7 2.2L21 3v15.8l-5.5 2.2-7-2.2L3 21Z M8.5 3v15.8M15.5 5.2V21 M11 10.8c0-.8.5-1.4 1.3-1.4s1.3.6 1.3 1.4c0 .9-1.3 2-1.3 2s-1.3-1.1-1.3-2Z',
    pin: 'M12 21s6-5.2 6-11a6 6 0 1 0-12 0c0 5.8 6 11 6 11Z M12 12.5a2.3 2.3 0 1 0 0-4.6 2.3 2.3 0 0 0 0 4.6Z',
    heart: 'M20.8 8.8c0 5-8.8 10-8.8 10s-8.8-5-8.8-10A4.7 4.7 0 0 1 12 6.2a4.7 4.7 0 0 1 8.8 2.6Z',
    more: 'M5 6h14M5 12h14M5 18h14',
    search: 'm20 20-4.2-4.2M10.8 17a6.2 6.2 0 1 1 0-12.4 6.2 6.2 0 0 1 0 12.4Z',
    share: 'M18 8a3 3 0 1 0-2.8-4A3 3 0 0 0 18 8ZM6 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM18 22a3 3 0 1 0-2.8-4A3 3 0 0 0 18 22ZM8.6 10.4l6.7-3.1M8.6 13.6l6.7 3.1',
    refresh: 'M20 11a8 8 0 0 0-14.8-3L3 11m0 0V5m0 6h6M4 13a8 8 0 0 0 14.8 3L21 13m0 0v6m0-6h-6',
    external: 'M14 4h6v6M20 4l-9 9M18 14v5H5V6h5',
    copy: 'M8 8h11v12H8z M5 16H4V4h12v1',
    chevron: 'm6 9 6 6 6-6',
  } as const;
  return <svg className="icon" viewBox="0 0 24 24" aria-hidden="true"><path d={paths[name]} /></svg>;
}

function Brand() {
  return (
    <div className="brand-lockup">
      <span className="brand-image" aria-hidden="true" />
      <div><strong>물류센터</strong> <em>셔틀맵</em></div>
    </div>
  );
}

function LeafletMapView({ points, center, notice }: { points: MappedStop[]; center: MapPoint; notice?: string }) {
  const elementRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!elementRef.current) return;
    const map = L.map(elementRef.current, { zoomControl: true, attributionControl: true }).setView([center.lat, center.lng], points.length ? 12 : 7);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);
    const markerIcon = L.divIcon({
      className: 'leaflet-stop-marker',
      html: '<span></span>',
      iconSize: [18, 18],
      iconAnchor: [9, 9],
    });
    const bounds = L.latLngBounds([]);
    points.forEach(({ stop, lat, lng }) => {
      const marker = L.marker([lat, lng], { icon: markerIcon }).addTo(map);
      const detail = document.createElement('div');
      const name = document.createElement('strong');
      name.textContent = stop.Name;
      detail.append(name);
      if (stop.Time) detail.append(document.createElement('br'), stop.Time);
      marker.bindPopup(detail);
      bounds.extend([lat, lng]);
    });
    if (points.length > 1 && bounds.isValid()) map.fitBounds(bounds, { padding: [28, 28], maxZoom: 14 });
    if (points.length === 1) map.setView([points[0].lat, points[0].lng], 14);
    return () => { map.remove(); };
  }, [center.lat, center.lng, points]);

  return (
    <div className="map-leaflet-shell">
      <div ref={elementRef} className="map-canvas map-leaflet" aria-label="선택한 노선 지도" />
      <div className="map-provider-badge">
        <span>{notice || 'OpenStreetMap 지도'}</span>
        <small>{points.length ? `정류장 ${points.length}곳` : '정류장 좌표를 확인해 주세요'}</small>
      </div>
    </div>
  );
}

function KakaoMapView({ points, center }: { points: MappedStop[]; center: MapPoint }) {
  const elementRef = useRef<HTMLDivElement | null>(null);
  const [mapState, setMapState] = useState<'loading' | 'ready' | 'error'>('loading');

  const { lat, lng } = center;

  useEffect(() => {
    const element = elementRef.current;
    if (!element) return;
    let cancelled = false;
    const markers: KakaoMarker[] = [];
    void loadKakaoMaps(KAKAO_API_KEY).then((maps: KakaoMaps) => {
      if (cancelled) return;
      const focus = points.length === 1 ? points[0] : { lat, lng };
      const map = new maps.Map(element, {
        center: new maps.LatLng(focus.lat, focus.lng),
        level: points.length === 1 ? 5 : 7,
      });
      const bounds = new maps.LatLngBounds();
      for (const { lat, lng } of points) {
        const position = new maps.LatLng(lat, lng);
        markers.push(new maps.Marker({ map, position }));
        bounds.extend(position);
      }
      if (points.length > 1) map.setBounds(bounds, 70, 45, 70, 45);
      setMapState('ready');
    }).catch(() => {
      if (!cancelled) setMapState('error');
    });
    return () => {
      cancelled = true;
      markers.forEach((marker) => marker.setMap(null));
      element.replaceChildren();
    };
  }, [lat, lng, points]);

  if (mapState === 'error') return <LeafletMapView points={points} center={center} notice="카카오 지도 연결 실패 · 대체 지도" />;
  return (
    <div className="map-kakao-shell">
      <div ref={elementRef} className="map-canvas" aria-label="선택한 노선 지도" />
      {mapState === 'loading' && <div className="map-fallback" role="status">
        <div className="map-fallback-icon"><Icon name="map" /></div>
        <strong>지도를 불러오는 중입니다</strong>
        <p>잠시 후 다시 시도하거나 아래 정류장 목록을 확인해 주세요.</p>
        <div className="map-stop-strip">{points.slice(0, 4).map(({ stop }, index) => <span key={`${stop.Name}-${index}`}>{index + 1}. {stop.Name}</span>)}</div>
      </div>}
    </div>
  );
}

function ShuttleMap({ stops, center }: { stops: ShuttleStop[]; center: MapPoint }) {
  const points = useMemo(() => locateStops(stops, shuttleCoordinates), [stops]);
  if (points.length > 0 && chooseMapProvider(KAKAO_API_KEY) === 'kakao') return <KakaoMapView points={points} center={center} />;
  return <LeafletMapView points={points} center={center} />;
}

function SelectionControls({
  index,
  selected,
  center,
  onCenter,
  onShift,
  onRoute,
}: {
  index: ShuttleIndex | null;
  selected: Selection;
  center: CenterCard | null;
  onCenter: (value: string) => void;
  onShift: (value: string) => void;
  onRoute: (value: string) => void;
}) {
  const shifts = Object.keys(center?.shifts || {});
  const routes = useMemo(() => {
    if (!center?.shifts) return [];
    if (selected.shift) return Object.keys(center.shifts[selected.shift] || {});
    return [...new Set(Object.values(center.shifts).flatMap((items) => Object.keys(items)))];
  }, [center, selected.shift]);
  const centers = Object.entries(index?.centers || {}).sort(([, a], [, b]) => centerName(a, '').localeCompare(centerName(b, ''), 'ko-KR', { numeric: true }));
  return (
    <div className="selection-grid">
      <label><span>물류센터</span><div className="select-wrap"><select value={selected.centerCode} onChange={(event) => onCenter(event.target.value)}><option value="">센터 선택</option>{centers.map(([code, card]) => <option key={code} value={code}>{centerName(card, code)}</option>)}</select><Icon name="chevron" /></div></label>
      <label><span>근무조</span><div className="select-wrap"><select value={selected.shift} disabled={!center} onChange={(event) => onShift(event.target.value)}><option value="">모든 근무조</option>{shifts.map((shift) => <option key={shift} value={shift}>{shift}</option>)}</select><Icon name="chevron" /></div></label>
      <label><span>노선</span><div className="select-wrap"><select value={selected.route} disabled={!center} onChange={(event) => onRoute(event.target.value)}><option value="">모든 노선</option>{routes.map((route) => <option key={route} value={route}>{route}</option>)}</select><Icon name="chevron" /></div></label>
    </div>
  );
}

function StopList({ stops, query, onQuery, nearby, onShare, onCopy, onDirections }: { stops: DisplayStop[]; query: string; onQuery: (value: string) => void; nearby: NearbyStop[]; onShare: (stop?: DisplayStop) => void; onCopy: (stop: ShuttleStop) => void; onDirections: (stop: ShuttleStop) => void }) {
  const visible = useMemo(() => {
    const terms = query.normalize('NFKC').trim().toLowerCase().split(/\s+/);
    if (!terms[0]) return stops;
    return stops.filter((stop) => {
      const text = [stop.Name, stop.Address, stop.Remarks, stop.Info, stop.Shift, stop['Route Name']]
        .filter(Boolean).join('').normalize('NFKC').toLowerCase().replace(/\s+/g, '');
      return terms.every((term) => text.includes(term));
    });
  }, [query, stops]);
  const rows: DisplayStop[] = nearby.length > 0 ? nearby : visible;
  return (
    <div className="stop-list-wrap">
      <label className="search-field"><Icon name="search" /><input value={query} onChange={(event) => onQuery(event.target.value)} type="search" placeholder="정류장·주소·노선 검색" /></label>
      {nearby.length > 0 && <button className="text-button" onClick={() => onQuery('')}>검색 결과로 돌아가기</button>}
      {rows.length === 0 ? (
        <div className="empty-state">
          <Icon name="pin" /><strong>표시할 정류장이 없습니다</strong>
          <p>센터·근무조·노선을 바꾸거나 검색어를 확인해 주세요.</p>
        </div>
      ) : (
        <ol className="stop-list">
          {rows.map((stop, index) => {
            const distance = typeof stop.distanceMeters === 'number' ? stop.distanceMeters : null;
            const photo = stop['Image URL'];
            const label = [stop.compare?.centerName, stop.Shift, stop['Route Name']].filter(Boolean).join(' · ');
            const validPoint = shuttleCoordinates(stop.Latitude, stop.Longitude);
            return (
              <li key={`${stop.Name}-${stop.Time}-${index}`}>
                <div className="stop-number">{String(stop.Order ?? index + 1).padStart(2, '0')}</div>
                <div className="stop-detail">
                  <strong>{stop.Name}</strong>
                  <small className="compare-label">{label}</small>
                  <span>{stop.Address || '주소 정보 없음'}</span>
                  {(stop.Remarks || stop.Info) && <small>{stop.Remarks || stop.Info}</small>}
                  {!validPoint && <small>위치 확인 필요</small>}
                </div>
                <time>{stop.Time || '미확인'}</time>
                {distance !== null && <b className="distance">{formatDistance(distance)}</b>}
                <div className="stop-actions">
                  {typeof photo === 'string' && photo.startsWith('https://coufc.coupang.com/api/file/') && (
                    <button className="text-button" onClick={() => openExternal(photo)}>정류장 사진</button>
                  )}
                  {stop.Address && <button className="icon-button" aria-label={`${stop.Name} 주소 복사`} onClick={() => onCopy(stop)}><Icon name="copy" /></button>}
                  <button className="icon-button" aria-label={`${stop.Name} ${validPoint ? '지도 열기' : '지도 검색'}`} onClick={() => onDirections(stop)}><Icon name="external" /></button>
                  <button className="icon-button" aria-label={`${stop.Name} 공유`} onClick={() => onShare(stop)}><Icon name="share" /></button>
                </div>
              </li>
            );
          })}
        </ol>
      )}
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
  const [nearbyResult, setNearbyResult] = useState<{ stops: ShuttleStop[]; rows: NearbyStop[] } | null>(null);
  const [message, setMessage] = useState('');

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
      if (activeTab !== 'map') setActiveTab('map');
      else if (window.history.length > 1) window.history.back();
    });
    return () => { void listener.then((handle) => handle.remove()); };
  }, [activeTab]);

  const stops = useMemo(() => flattenStops(center, selected.shift, selected.route), [center, selected.route, selected.shift]);
  const compareStops = useMemo<DisplayStop[]>(() => {
    if (!compareMode) return stops;
    return compareList.flatMap((item) => {
      const card = centerCache[item.centerCode] ?? null;
      return flattenStops(card, item.shift, item.route).map((stop) => ({ ...stop, compare: item }));
    }).sort((a, b) => String(a.Time || '99:99').localeCompare(String(b.Time || '99:99')));
  }, [centerCache, compareList, compareMode, stops]);
  const displayStops: DisplayStop[] = compareMode ? compareStops : stops;
  const nearby = nearbyResult?.stops === stops ? nearbyResult.rows : [];
  const currentCenterName = centerName(center || index?.centers[selected.centerCode], selected.centerCode);
  const routeSummary = selected.route || '전체 노선';

  const resetNearby = () => {
    tracker.begin('nearby');
    setNearbyResult(null);
  };

  const updateSelection = (next: Partial<Selection>) => {
    setQuery('');
    setSelection((current) => ({ ...(current ?? EMPTY_SELECTION), ...next }));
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
    const card = centerCache[item.centerCode];
    if (!card?.shifts) return null;
    if (item.shift) return Boolean(card.shifts[item.shift]?.[item.route]);
    return Object.values(card.shifts).some((routes) => Boolean(routes[item.route]));
  };

  const openSavedRoute = (item: SavedRoute) => {
    const status = routeExists(item);
    if (status === false) {
      setMessage('노선 확인 필요: 자료가 바뀌었으니 센터와 노선을 다시 선택해 주세요.');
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
    if (!stops.length) {
      setMessage('먼저 센터와 노선을 선택해 주세요.');
      return;
    }
    const token = tracker.begin('nearby');
    try {
      const location = await getCurrentLocation();
      if (!tracker.isCurrent('nearby', token)) return;
      setNearbyResult({ stops, rows: sortStopsByDistance(stops, location) });
      setActiveTab('stops');
      setMessage('현재 위치에서 가까운 정류장 순으로 정렬했습니다.');
    } catch {
      if (tracker.isCurrent('nearby', token)) setMessage('위치 권한을 허용하거나 정류장 검색을 이용해 주세요.');
    }
  };

  const refresh = () => {
    setMessage('자료를 새로 확인하고 있습니다.');
    setIndexRequest((current) => current + 1);
    resetNearby();
  };

  const offline = indexSource === 'cache' || availableCenter?.source === 'cache';
  const lastSyncedAt = availableCenter?.syncedAt;

  return (
    <div className="mobile-app">
      <header className="app-header"><Brand /><button className="icon-button" aria-label="자료 새로고침" onClick={refresh}><Icon name="refresh" /></button></header>
      <main className="app-main">
        <div className="status-row"><span className={`status-chip ${offline ? 'offline' : ''}`}><i />{indexLoading ? '자료 확인 중' : offline ? '저장 자료' : index ? '최신 자료 확인' : '자료 확인 실패'}</span><span className="status-time">{lastSyncedAt ? `센터 자료 ${lastSyncedAt.slice(0, 10).replaceAll('-', '.')}` : '탑승 전 공식 공지 확인'}</span></div>
        {error && <div className="notice error"><strong>자료를 확인할 수 없습니다</strong><span>{error}</span></div>}
        {message && <div className="notice"><span>{message}</span><button aria-label="안내 닫기" onClick={() => setMessage('')}>×</button></div>}

        {activeTab === 'map' && <section className="screen">
          <div className="app-hero">
            <p>쿠팡 물류센터</p>
            <h1>오늘의 <em>셔틀 노선</em></h1>
          </div>
          <SelectionControls index={index} selected={selected} center={center} onCenter={(centerCode) => updateSelection({ centerCode, shift: '', route: '' })} onShift={(shift) => updateSelection({ shift, route: '' })} onRoute={(route) => updateSelection({ route })} />
          <button type="button" className="find-route" onClick={() => {
            if (!selected.centerCode) {
              document.querySelector<HTMLSelectElement>('.selection-grid select')?.focus();
              return;
            }
            document.querySelector('.map-card')?.scrollIntoView({ block: 'center' });
          }}><Icon name="search" />노선 찾기</button>
          {center && selected.route && <button className="compare-add-button" onClick={addToCompare}>＋ 현재 노선을 비교함에 추가</button>}{compareList.length > 0 && <div className="compare-panel"><div><strong>노선 비교</strong><span>{compareList.length}개 선택 · 최대 5개</span></div><div className="compare-chips">{compareList.map((item) => <span className="compare-chip" key={item.id}>{item.route}<button aria-label={`${item.route} 비교에서 삭제`} onClick={() => setCompareList((current) => current.filter((saved) => saved.id !== item.id))}>×</button></span>)}</div><div className="compare-panel-actions">{compareMode ? <button className="secondary-button" onClick={() => setCompareMode(false)}>비교 종료</button> : <button className="primary-button" disabled={compareList.length < 2} onClick={() => setCompareMode(true)}>선택한 노선 비교</button>}<button className="text-button" onClick={() => { setCompareList([]); setCompareMode(false); }}>비교함 비우기</button></div></div>}{centerLoading && <div className="inline-loading">센터 노선 자료를 불러오는 중입니다…</div>}{selected.centerCode && <><div className="map-card"><ShuttleMap stops={displayStops} center={centerPoint(center || index?.centers[selected.centerCode])} /></div><div className="route-summary"><div><span>{compareMode ? '비교 중인 노선' : currentCenterName}</span><strong>{compareMode ? `${compareList.length}개 노선` : routeSummary}</strong><small>{compareMode ? '시간순으로 정류장을 표시합니다.' : `${selected.shift || '모든 근무조'} · 정류장 ${displayStops.length}곳`}</small></div><div className="summary-actions"><button className="secondary-button" onClick={saveCurrent} disabled={!savedRoutesState || !center}><Icon name="heart" />저장</button><button className="secondary-button" onClick={() => void shareSelection()}><Icon name="share" />공유</button></div></div><div className="quick-actions"><button onClick={() => void findNearby()}><Icon name="pin" /><span>내 주변 정류장</span><small>현재 위치 기준</small></button><button onClick={() => setActiveTab('stops')}><Icon name="search" /><span>{compareMode ? '비교 결과 글로 보기' : '글로 보기'}</span><small>주소·시간 확인</small></button></div></>}</section>}

        {activeTab === 'stops' && <section className="screen"><div className="screen-heading"><div className="heading-icon"><Icon name="pin" /></div><div><p className="eyebrow">정류장 안내</p><h1>정류장과 시간</h1><p>{compareMode ? '비교할 노선의 정류장을 시간순으로 확인합니다.' : selected.centerCode ? `${currentCenterName}의 정류장을 글로 확인합니다.` : '센터를 선택하면 정류장 목록을 볼 수 있습니다.'}</p></div></div><SelectionControls index={index} selected={selected} center={center} onCenter={(centerCode) => updateSelection({ centerCode, shift: '', route: '' })} onShift={(shift) => updateSelection({ shift, route: '' })} onRoute={(route) => updateSelection({ route })} />{selected.centerCode ? <StopList stops={displayStops} query={query} onQuery={(value) => { setQuery(value); resetNearby(); }} nearby={nearby} onShare={(stop) => void shareSelection(stop)} onCopy={(stop) => void copyText(stop.Address || stop.Name).then(() => setMessage('정류장 주소를 복사했습니다.')).catch(() => setMessage('주소를 복사하지 못했습니다.'))} onDirections={(stop) => openDirections(stop)} /> : <div className="empty-state large"><Icon name="pin" /><strong>센터를 먼저 선택해 주세요</strong><p>지도 메뉴에서 센터를 선택하면 정류장과 운행 시각을 확인할 수 있습니다.</p><button className="primary-button" onClick={() => setActiveTab('map')}>지도에서 선택하기</button></div>}</section>}

        {activeTab === 'saved' && <section className="screen"><div className="screen-heading"><div className="heading-icon"><Icon name="heart" /></div><div><p className="eyebrow">내 셔틀</p><h1>저장한 노선</h1><p>자주 이용하는 노선을 기기에 저장해 두세요.</p></div></div>{savedRoutesFailed ? <div className="notice error"><strong>기기에 저장한 노선을 읽을 수 없습니다</strong></div> : !savedRoutesState ? <div className="inline-loading">저장한 노선을 불러오는 중입니다…</div> : savedRoutes.length === 0 ? <div className="empty-state large"><Icon name="heart" /><strong>저장한 노선이 없습니다</strong><p>지도에서 센터와 노선을 선택한 뒤 저장 버튼을 눌러 주세요.</p><button className="primary-button" onClick={() => setActiveTab('map')}>노선 찾아보기</button></div> : <div className="saved-list">{savedRoutes.map((item, index) => { const status = routeExists(item); return <article className="saved-card" key={item.id}><button className="saved-open" onClick={() => openSavedRoute(item)}><span>{item.centerName}</span><strong>{item.route}</strong><small>{status === false ? '노선 확인 필요 · 다시 선택' : (item.shift || '모든 근무조')}</small></button><div className="saved-order"><button className="icon-button" aria-label={`${item.route} 위로 이동`} disabled={index === 0} onClick={() => moveSavedRoute(index, -1)}>↑</button><button className="icon-button" aria-label={`${item.route} 아래로 이동`} disabled={index === savedRoutes.length - 1} onClick={() => moveSavedRoute(index, 1)}>↓</button></div><button className="icon-button danger" aria-label={`${item.route} 삭제`} onClick={() => updateSavedRoutes((current) => current.filter((saved) => saved.id !== item.id))}>×</button></article>; })}</div>}</section>}

        {activeTab === 'more' && <section className="screen"><div className="screen-heading"><div className="heading-icon"><Icon name="more" /></div><div><p className="eyebrow">안내와 설정</p><h1>더보기</h1><p>셔틀 이용에 필요한 안내와 저장 자료를 관리합니다.</p></div></div><div className="more-grid"><button onClick={() => openExternal(`${DATA_BASE_URL}/centers`)}><strong>센터 안내</strong><span>센터별 위치와 기본 정보</span><Icon name="external" /></button><button onClick={() => openExternal(`${DATA_BASE_URL}/guide`)}><strong>셔틀 이용 가이드</strong><span>노선과 정류장 읽는 방법</span><Icon name="external" /></button><button onClick={() => openExternal(`${DATA_BASE_URL}/faq`)}><strong>자주 묻는 질문</strong><span>운행·정류장 관련 도움말</span><Icon name="external" /></button><button onClick={() => openExternal(`${DATA_BASE_URL}/contact`)}><strong>문의·데이터 제보</strong><span>오류나 변경 내용을 알려 주세요</span><Icon name="external" /></button><button onClick={() => openExternal(`${DATA_BASE_URL}/updates`)}><strong>데이터 변경 이력</strong><span>최근 자료 반영 내역</span><Icon name="external" /></button><button onClick={() => openExternal(`${DATA_BASE_URL}/privacy`)}><strong>개인정보처리방침</strong><span>앱 저장·권한 안내</span><Icon name="external" /></button><button onClick={() => openExternal(`${DATA_BASE_URL}/terms`)}><strong>이용약관</strong><span>서비스 이용 기준</span><Icon name="external" /></button></div><div className="settings-card"><div><strong>저장 자료 관리</strong><span>오프라인 시간표와 즐겨찾기를 삭제합니다.</span></div><button className="text-button danger-text" disabled={!savedRoutesState} onClick={async () => { if (!window.confirm('저장한 시간표와 즐겨찾기를 모두 삭제할까요?')) return; await repository.clearAllCaches(Object.keys(index?.centers || {})); updateSavedRoutes(() => []); setMessage('저장한 자료를 삭제했습니다.'); }}>모두 삭제</button></div><div className="app-disclaimer"><strong>비공식 참고 서비스</strong><p>실제 운행 여부와 변경 사항은 탑승 전 소속 센터의 최신 공식 공지를 확인해 주세요.</p><small>데이터 서버: {DATA_BASE_URL.replace('https://', '')}</small></div></section>}
      </main>
      <nav className="bottom-nav" aria-label="앱 메뉴">{([['map', '지도'], ['stops', '정류장'], ['saved', '내 셔틀'], ['more', '더보기']] as [TabId, string][]).map(([tab, label]) => <button key={tab} className={activeTab === tab ? 'active' : ''} onClick={() => { setActiveTab(tab); if (tab !== 'stops') resetNearby(); }}><Icon name={tab === 'saved' ? 'heart' : tab === 'more' ? 'more' : tab === 'stops' ? 'pin' : 'map'} /><span>{label}</span></button>)}</nav>
    </div>
  );
}
