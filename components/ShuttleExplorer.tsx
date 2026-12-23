'use client';

import { useRef, useState, useEffect, useMemo } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { DepartureClock, DepartureRemaining } from '../shared/DepartureClock';
import { StopDirections } from '../shared/StopDirections';
import { PinButton, PinnedStopCard, usePinnedStop } from './PinnedStop';
import { BoardingFinder } from './BoardingFinder';
import { DataUpdatePill } from './DataFreshness';
import ShuttleIcon from './ShuttleIcon';
import { formatCenterName, getCenterHomepage, getCenterRouteUrl } from '../utils/centerDisplay';
import './route-flow.css';
import { ShuttleStop } from '../types/shuttle';
import { getRouteColor } from '../utils/color';
import RouteShortcuts from './RouteShortcuts';
import RouteSelect from './RouteSelect';
import { getStopCoordinates, parseTime } from '../utils/dataSummary';
import { compareShifts, getTimetableNotice, readMapSelection } from '../utils/stopGuideData';
import { passengerStops, passengerStopName, passengerNote } from '../shared/passengerStops.mjs';
import { loadInitialShuttleData, loadShuttleCenter } from '../utils/shuttleDataLoader';
import CoupangBanner from './CoupangBanner';
import { AlertSurvey, LocalCoupon } from './CommuteOffers';
import { useRouteView, useCenterView, useSearchLoadError, useSiteInsights } from './SiteInsights';

const ROUTE_NOTICE =
  '노선과 운행 시각은 참고용이며 변경될 수 있습니다. 탑승 전 소속 센터의 최신 공식 공지를 확인해 주세요.';

// Dynamically import the map to ensure it stays client-side
const KakaoMapWrapper = dynamic(() => import('./KakaoMapWrapper'), {
  ssr: false,
  loading: () => <div className="w-full h-full bg-slate-50 animate-pulse flex items-center justify-center">
    <div className="flex flex-col items-center gap-3">
        <div className="w-12 h-12 border-4 border-indigo-600 border-t-transparent rounded-full animate-spin"></div>
        <span className="text-slate-400 font-medium">지도를 불러오는 중...</span>
    </div>
  </div>
});

interface Stop {
  Latitude: number | string | null;
  Longitude: number | string | null;
  Name: string;
  Time: string;
  Address: string;
  timeNeedsCheck?: boolean;
  sourceDeparture?: string;
  Info?: string;
  Remarks?: string;
}

interface RouteMap {
  [routeName: string]: Stop[];
}

interface ShiftMap {
  [shiftName: string]: RouteMap;
}

interface centerData {
  name: string;
  address: string;
  lat: string | number;
  lng: string | number;
}

interface FCCard {
  code: string;
  center: centerData;
  shifts: ShiftMap;
}

interface ShuttleData {
  [fcCode: string]: FCCard;
}

interface CompareItem {
  fcCode: string;
  fcName: string;
  shift: string;
  route: string;
}

export default function ShuttleExplorer({ reviewedAt, sourceStartedAt }: { reviewedAt: string; sourceStartedAt?: string }) {
  const [data, setData] = useState<ShuttleData | null>(null);
  const [loading, setLoading] = useState(true);
  const [attempt, setAttempt] = useState(0);
  const [wideMap, setWideMap] = useState(false);
  const [focus, setFocus] = useState<{ stops: ShuttleStop[]; number: number } | null>(null);
  const [dataVersion, setDataVersion] = useState('');
  const [usesCenterFiles, setUsesCenterFiles] = useState(false);
  const [failedCenter, setFailedCenter] = useState('');
  const [loadedCenters, setLoadedCenters] = useState(() => new Set<string>());
  const [selectedFC, setSelectedFC] = useState<string>('');
  const [requestedShift, setSelectedShift] = useState<string | null>(null);
  const [requestedRoute, setSelectedRoute] = useState('');
  const [unavailableLink, setUnavailableLink] = useState(false);
  const scrollToSelection = useRef(false);
  const [boardingPick, setBoardingPick] = useState<{ name: string; address: string; time: string } | null>(null);
  const pendingCenter = usesCenterFiles && !loadedCenters.has(selectedFC) ? selectedFC : '';
  const centerLoadError = pendingCenter && pendingCenter === failedCenter
    ? '센터 노선 정보를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.'
    : '';
  const centerLoading = Boolean(pendingCenter && !centerLoadError);
  const pin = usePinnedStop();
  const [failedPin, setFailedPin] = useState('');
  const pendingPin = pin && usesCenterFiles && data && Object.hasOwn(data, pin.center) &&
    !loadedCenters.has(pin.center) ? pin.center : '';
  const pinError = Boolean(pendingPin && (pendingPin === pendingCenter ? centerLoadError : pendingPin === failedPin));
  // Prioritize a selected route. Opening the home card reuses the same center file.
  const centerToLoad = centerLoading ? pendingCenter : pinError ? '' : pendingPin;

  // 비교 기능 관련 상태
  const [compareList, setCompareList] = useState<CompareItem[]>([]);
  const [compareMode, setCompareMode] = useState(false);
  const { stats, track, behavior } = useSiteInsights();
  const comparePending = useRef(false);
  useCenterView(!centerLoading && !centerLoadError ? selectedFC : '');
  useSearchLoadError('center', !loading && !data);
  useSearchLoadError('route', Boolean(centerLoadError));

  useEffect(() => {
    let cancelled = false;

    loadInitialShuttleData<ShuttleData>()
      .then((result) => {
        if (cancelled) return;
        const params = new URLSearchParams(window.location.search);
        const selection = readMapSelection(params, result.data);
        if (selection) {
          setSelectedFC(selection.center);
          setSelectedShift(selection.shift);
          setSelectedRoute(selection.route);
          scrollToSelection.current = true;
        } else if (params.has('center') || params.has('route')) {
          setUnavailableLink(true);
        }
        setData(result.data);
        setDataVersion(result.version);
        setUsesCenterFiles(result.usesCenterFiles);
        setLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        console.error('Error loading shuttle data:', err);
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [attempt]);

  useEffect(() => {
    if (!centerToLoad) return;

    const controller = new AbortController();

    loadShuttleCenter<FCCard>(centerToLoad, dataVersion, controller.signal)
      .then((center) => {
        if (controller.signal.aborted) return;
        if (!center?.shifts || (center.code && center.code !== centerToLoad) ||
            typeof center.shifts !== 'object' || Array.isArray(center.shifts)) {
          throw new Error('Invalid shuttle center data');
        }
        // A cached index may still name a route removed by a newer center file.
        // Never replace a passenger's requested route with the first bus.
        if (centerLoading && requestedRoute && requestedShift !== null) {
          const groups = requestedShift ? [center.shifts[requestedShift]] : Object.values(center.shifts);
          if (!groups.some(routes => routes && Object.hasOwn(routes, requestedRoute))) {
            scrollToSelection.current = false;
            setUnavailableLink(true);
            setSelectedFC('');
            setSelectedShift(null);
            setSelectedRoute('');
            setBoardingPick(null);
          }
        }
        setData((current) => current ? { ...current, [centerToLoad]: center } : current);
        setLoadedCenters((current) => new Set([...current, centerToLoad]));
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        console.error(`Error loading shuttle center ${centerToLoad}:`, err);
        if (centerLoading) setFailedCenter(centerToLoad);
        else setFailedPin(centerToLoad);
      });

    return () => controller.abort();
  }, [centerToLoad, dataVersion, centerLoading, requestedRoute, requestedShift]);

  const fcList = useMemo(() => {
    if (!data) return [];
    return Object.keys(data).map(code => ({
      value: code,
      code,
      label: formatCenterName(data[code].center?.name || code, code),
    })).sort((a, b) => a.label.localeCompare(b.label, 'ko-KR', { numeric: true }));
  }, [data]);

  const shiftList = useMemo(() => {
    if (!data || !selectedFC) return [];
    return Object.keys(data[selectedFC]?.shifts || {}).sort(compareShifts);
  }, [data, selectedFC]);

  const selectedShift = requestedShift !== null && (requestedShift === '' || shiftList.includes(requestedShift))
    ? requestedShift
    : shiftList[0] || '';

  const routeList = useMemo(() => {
    if (!data || !selectedFC) return [];
    const shifts = data[selectedFC]?.shifts;
    if (shifts && selectedShift) {
        return Object.keys(shifts[selectedShift] || {}).sort((a, b) => a.localeCompare(b, 'ko-KR', { numeric: true }));
    }
    if (!shifts) return [];
    const allRoutes = new Set<string>();
    Object.values(shifts).forEach(routes => {
        Object.keys(routes).forEach(r => allRoutes.add(r));
    });
    return Array.from(allRoutes).sort((a, b) => a.localeCompare(b, 'ko-KR', { numeric: true }));
  }, [data, selectedFC, selectedShift]);

  const selectedRoute = routeList.includes(requestedRoute) ? requestedRoute : routeList[0] || '';

  useEffect(() => {
    if (!data || loading || (unavailableLink && !selectedFC)) return;
    const url = new URL(window.location.href);
    if (selectedFC && selectedRoute) {
      url.searchParams.set('center', selectedFC);
      url.searchParams.set('shift', selectedShift || 'all');
      url.searchParams.set('route', selectedRoute);
    } else {
      for (const key of ['center', 'shift', 'route']) url.searchParams.delete(key);
      if (url.hash === '#route-results') url.hash = '';
    }
    if (url.href !== window.location.href) window.history.replaceState(null, '', url);
  }, [data, loading, unavailableLink, selectedFC, selectedShift, selectedRoute]);

  function selectRoute({ center, shift, route }: { center: string; shift: string; route: string }) {
    scrollToSelection.current = true;
    setBoardingPick(null);
    setFocus(null);
    setUnavailableLink(false);
    setCompareMode(false);
    setFailedCenter('');
    setSelectedFC(center);
    setSelectedShift(shift);
    setSelectedRoute(route);
  }

  // 비교함 추가 처리
  const handleAddToCompare = () => {
    if (!selectedFC || !selectedRoute) return;
    
    const fcName = data?.[selectedFC]?.center?.name || selectedFC;
    const isExist = compareList.some(
      item => item.fcCode === selectedFC && item.route === selectedRoute &&
        (!selectedShift || item.shift === '전체' || item.shift === selectedShift)
    );

    if (isExist) {
      alert('이미 비교함에 담긴 노선입니다.');
      return;
    }

    if (compareList.length >= 5) {
      alert('비교함에는 최대 5개 노선까지 추가할 수 있습니다.');
      return;
    }

    if (!compareList.length) {
      comparePending.current = stats;
      track('start');
    }
    setCompareList([
      ...compareList,
      {
        fcCode: selectedFC,
        fcName,
        shift: selectedShift || '전체',
        route: selectedRoute
      }
    ]);
  };

  // 비교함 개별 삭제
  const handleRemoveFromCompare = (index: number) => {
    const newList = [...compareList];
    newList.splice(index, 1);
    setCompareList(newList);
    if (newList.length < 2) {
      setCompareMode(false);
    }
  };

  const handleStartComparison = () => {
    if (compareList.length < 2) return;
    setCompareMode(true);
  };

  const stopsForResults = useMemo(() => {
    if (!data) return [];
    
    // 1. 비교 모드 활성화 시 다중 노선 데이터 병합
    if (compareMode && compareList.length > 0) {
      const stops: (Stop & { shift: string; route: string; fcCode: string; fcName: string })[] = [];
      
      compareList.forEach((item) => {
        const shifts = data[item.fcCode]?.shifts;
        if (!shifts) return;
        
        // 특정 근무조 노선 데이터 추출
        const extractStops = (shiftName: string, routeName: string) => {
          const routeStops = shifts[shiftName]?.[routeName];
          if (routeStops) {
            passengerStops(shiftName, routeStops, routeName).forEach((stop) => {
              if (stop.timeNeedsCheck) return;
              stops.push({
                ...stop,
                shift: shiftName,
                route: routeName,
                fcCode: item.fcCode,
                fcName: item.fcName
              });
            });
          }
        };

        if (item.shift === '전체') {
          Object.keys(shifts).forEach(shiftName => {
            extractStops(shiftName, item.route);
          });
        } else {
          extractStops(item.shift, item.route);
        }
      });

      // 비교 모드일 때는 시간순(오름차순)으로 전체 정렬하여 제공
      return stops.sort((a, b) => (parseTime(a.Time) ?? Infinity) - (parseTime(b.Time) ?? Infinity));
    }

    // 2. 일반 단일 노선 조회 모드
    if (!selectedFC) return [];
    const shifts = data[selectedFC]?.shifts;
    if (!shifts) return [];
    const stops: (Stop & { shift: string; route: string; fcCode: string; fcName: string })[] = [];

    Object.entries(shifts).forEach(([shiftName, routes]) => {
      if (selectedShift && shiftName !== selectedShift) return;
      Object.entries(routes).forEach(([routeName, routeStops]) => {
        if (!selectedRoute || routeName !== selectedRoute) return;
        passengerStops(shiftName, routeStops, routeName).forEach((stop) => {
          stops.push({
            ...stop,
            shift: shiftName,
            route: routeName,
            fcCode: selectedFC,
            fcName: data[selectedFC]?.center?.name || selectedFC
          });
        });
      });
    });
    return stops;
  }, [data, selectedFC, selectedShift, selectedRoute, compareMode, compareList]);

  const timetable = useMemo(() => stopsForResults.map((stop, index) => {
    const colorIndex = compareMode
      ? compareList.findIndex((item) => item.fcCode === stop.fcCode &&
          (item.shift === '전체' || item.shift === stop.shift) && item.route === stop.route)
      : 0;
    return {
      ...stop,
      number: index + 1,
      coordinates: getStopCoordinates(stop.Latitude, stop.Longitude),
      color: getRouteColor(stop.route, compareMode ? Math.max(colorIndex, 0) : 0),
    };
  }), [stopsForResults, compareMode, compareList]);

  useEffect(() => {
    if (!stats || !compareList.length) comparePending.current = false;
    if (compareMode && timetable.length && comparePending.current) {
      comparePending.current = false;
      void track('compare');
    }
  }, [stats, compareMode, compareList.length, timetable.length, track]);

  const resultKey = timetable.length && !centerLoading && !centerLoadError && (compareMode || selectedRoute)
    ? JSON.stringify(compareMode ? compareList : [selectedFC, selectedShift, selectedRoute]) : '';
  useRouteView(resultKey, resultKey && !compareMode && !unavailableLink &&
    requestedRoute === selectedRoute && (requestedShift === null || requestedShift === selectedShift)
    ? { center: selectedFC, shift: selectedShift || 'all', route: selectedRoute } : undefined);
  const comparable = timetable.some(stop => parseTime(stop.Time) !== null);
  const notice = getTimetableNotice(timetable);
  const mapStops = useMemo((): ShuttleStop[] => timetable.flatMap((stop) => {
    const coordinates = stop.coordinates;
    if (!coordinates) return [];
    return [{
      id: `${stop.fcCode}-${stop.route}-${stop.shift}-${stop.number}`,
      name: stop.Name,
      lat: coordinates.latitude,
      lng: coordinates.longitude,
      time: parseTime(stop.Time) === null ? '시각 확인 필요' : stop.Time,
      description: [(stop.Remarks || stop.Info)?.includes('위치 확인 필요') ? '하차 위치 확인 필요' : stop.Remarks?.includes('참고 위치') ? '참고 위치' : '', stop.Address].filter(Boolean).join(' · '),
      route: stop.route,
      index: stop.number,
      color: stop.color,
    }];
  }), [timetable]);

  const pickedStop = !compareMode && boardingPick ? timetable.find(stop =>
    stop.Name?.trim().replace(/\s+/g, ' ') === boardingPick.name &&
    (stop.Address || '').trim().replace(/\s+/g, ' ') === boardingPick.address &&
    (stop.Time ? stop.Time.trim().padStart(5, '0') : '') === boardingPick.time,
  ) : undefined;
  const focusedNumber = focus?.stops === mapStops ? focus.number : pickedStop?.number ?? null;

  useEffect(() => {
    if (!scrollToSelection.current || !timetable.length) return;
    scrollToSelection.current = false;
    if (pickedStop) {
      const row = document.getElementById('route-stop-' + pickedStop.number);
      row?.focus({ preventScroll: true });
      row?.scrollIntoView({ block: 'center' });
    } else {
      document.getElementById('route-results')?.scrollIntoView({ block: 'start' });
    }
  }, [timetable, pickedStop, boardingPick]);

  function focusOnMap(number: number) {
    setFocus({ stops: mapStops, number });
    document.querySelector('.route-map-canvas')?.scrollIntoView({ block: 'center' });
  }

  function focusInList(number: number | null) {
    setBoardingPick(null);
    setFocus(number === null ? null : { stops: mapStops, number });
    if (number === null) return;
    const row = document.getElementById(`route-stop-${number}`);
    row?.focus({ preventScroll: true });
    row?.scrollIntoView({ block: 'nearest' });
  }

  if (loading) {
    return (
      <div className="premium-card p-24 text-center border-none shadow-none bg-transparent">
        <div className="relative inline-block mb-6">
            <div className="absolute inset-0 bg-indigo-500 blur-2xl opacity-20 animate-pulse"></div>
            <div className="relative w-16 h-16 border-4 border-indigo-600 border-t-transparent rounded-full animate-spin mx-auto"></div>
        </div>
        <p className="text-xl font-bold text-slate-900 mb-2">셔틀 데이터를 불러오는 중</p>
        <p className="text-slate-400 font-medium">최신 셔틀 노선 정보를 준비하고 있습니다.</p>
        <p className="route-search-notice mt-5" role="note">{ROUTE_NOTICE}</p>
      </div>
    );
  }

  if (!data) {
    return <div className="route-problem" role="alert">
      센터 목록을 불러오지 못했습니다.
      <button className="route-retry" onClick={() => { setLoading(true); setAttempt(attempt + 1); }}>다시 시도</button>
    </div>;
  }

  return (
    <div className="route-explorer">
      {pin && <PinnedStopCard pin={pin} center={Object.hasOwn(data, pin.center) ? data[pin.center] : undefined}
        loading={Boolean(pendingPin && !pinError)} failed={pinError}
        retry={() => { setFailedPin(''); if (failedCenter === pin.center) setFailedCenter(''); }}
        open={stop => {
          selectRoute(pin);
          setBoardingPick({ name: pin.name, address: pin.address, time: stop.Time.trim().padStart(5, '0') });
        }}
        onDirections={() => behavior('directions')} />}
      {unavailableLink && !selectedFC && (
        <p role="alert" className="route-problem">링크의 노선을 찾을 수 없습니다. 센터와 노선을 다시 선택해 주세요.</p>
      )}
      <form className="route-search-card" aria-label="노선 찾기" onSubmit={(event) => {
        event.preventDefault();
        if (!selectedFC) {
          document.getElementById('shuttle-center')?.click();
          return;
        }
        setCompareMode(false);
        if (selectedRoute) setSelectedRoute(selectedRoute);
        document.getElementById('route-results')?.scrollIntoView({ block: 'start' });
      }}>
        <div className="route-search-fields">
          <RouteSelect id="shuttle-center" icon="center" label="물류센터" value={selectedFC}
            placeholder="센터 선택" searchLabel="센터명 또는 코드 검색"
            options={selectedFC ? [...fcList, { value: '', label: '센터 선택 해제' }] : fcList}
            onChange={code => {
              setBoardingPick(null);
              scrollToSelection.current = false;
              setUnavailableLink(false);
              setCompareMode(false);
              setSelectedFC(code);
              setFailedCenter('');
              setSelectedShift(null);
              setSelectedRoute('');
            }} />
          <RouteSelect id="shuttle-shift" icon="clock" label="근무조" value={selectedShift}
            placeholder="근무조 선택" disabled={!selectedFC || centerLoading || Boolean(centerLoadError)}
            options={selectedFC ? [...shiftList.map(shift => ({ value: shift, label: shift })),
              { value: '', label: '모든 근무조' }] : []}
            onChange={shift => {
              setBoardingPick(null);
              setCompareMode(false);
              setSelectedShift(shift);
              setSelectedRoute('');
            }} />
          <RouteSelect id="shuttle-route" icon="route" label="노선" value={selectedRoute}
            searchScope={{ center: selectedFC, shift: selectedShift || 'all' }}
            placeholder={selectedFC && !centerLoading ? '노선 없음' : '노선 선택'}
            searchLabel={routeList.length > 7 ? '노선명 검색' : undefined}
            disabled={!routeList.length || centerLoading || Boolean(centerLoadError)}
            options={routeList.map(route => ({ value: route, label: route }))}
            onChange={route => { setBoardingPick(null); setCompareMode(false); setSelectedRoute(route); }} />
        </div>
        <button className="route-submit" type="submit" tabIndex={0} disabled={centerLoading || Boolean(centerLoadError)}>
          <ShuttleIcon name="search" />노선 찾기
        </button>
      </form>
      <BoardingFinder version={dataVersion} centers={data} onSelect={row => {
        selectRoute(row);
        setBoardingPick({ name: row.name, address: row.address, time: row.time });
      }} />
      {(centerLoading || centerLoadError) && (
        <div
          className={`mt-5 rounded-xl px-4 py-3 text-xs font-bold ${
            centerLoadError
              ? 'bg-red-50 text-red-600 border border-red-100'
              : 'bg-indigo-50 text-indigo-600 border border-indigo-100'
          }`}
          role="status"
        >
          {centerLoadError || '선택한 센터의 노선 정보를 불러오고 있습니다.'}
          {centerLoadError && <button className="route-retry" onClick={() => setFailedCenter('')}>다시 시도</button>}
        </div>
      )}
      <div id="route-results" className="route-results-bar">
        <div>
          <h2>{compareMode ? '노선 비교' : selectedRoute ? `${selectedRoute} 노선` : '노선 지도와 시간표'}</h2>
          {selectedFC && !compareMode && <span className="shift-tag">
            {selectedShift === '주간조' && <ShuttleIcon name="sun" />}{selectedShift || '모든 근무조'}
          </span>}
        </div>
        <RouteShortcuts
          centers={data}
          onCompare={!compareMode && !centerLoading && !centerLoadError && selectedFC && selectedRoute && comparable ? handleAddToCompare : undefined}
          current={!compareMode && !centerLoading && !centerLoadError && selectedShift && selectedRoute
            ? { center: selectedFC, shift: selectedShift, route: selectedRoute } : undefined}
          onSelect={selectRoute}
        />
      </div>

      {compareList.length > 0 && (
        <section className="route-comparison" aria-label="노선 비교함">
          <div className="route-compare-heading">
            <h2>비교할 노선 <span>{compareList.length} / 5</span></h2>
            <button type="button" onClick={() => { setCompareList([]); setCompareMode(false); }}>비교함 비우기</button>
          </div>
          <ul>
            {compareList.map((item, idx) => (
              <li key={`${item.fcCode}-${item.shift}-${item.route}`}>
                <i aria-hidden="true" style={{ backgroundColor: getRouteColor(item.route, idx) }} />
                <div><strong>{formatCenterName(item.fcName, item.fcCode)}</strong>
                  <span>{item.shift} · {item.route}</span></div>
                <button type="button" aria-label={`${item.fcName} ${item.shift} ${item.route} 비교함에서 삭제`}
                  onClick={() => handleRemoveFromCompare(idx)}>×</button>
              </li>
            ))}
          </ul>
          <div className="route-compare-bottom">
            <p role="status">{compareMode ? '선택한 노선의 정류장을 운행 시각순으로 표시합니다.'
              : compareList.length < 2 ? '다른 노선을 하나 더 담으면 바로 비교할 수 있어요.'
                : '최대 5개 노선의 정류장과 시간을 한 지도에서 무료로 비교하세요.'}</p>
            <button type="button" disabled={compareList.length < 2}
              onClick={compareMode ? () => setCompareMode(false) : handleStartComparison}>
              <ShuttleIcon name="compare" />{compareMode ? '비교 종료' : '선택한 노선 비교하기'}
            </button>
          </div>
        </section>
      )}

      {!selectedFC && !compareMode ? (
        <section className="route-map-empty">
          <ShuttleIcon name="map" />
          <p>물류센터를 선택하면 정류장 위치와 탑승 순서가 표시됩니다.</p>
        </section>
      ) : (compareMode || (!centerLoading && !centerLoadError)) ? (
        <div className={wideMap ? 'route-workspace wide-map' : 'route-workspace'}>
          <section className="kakao-map-container route-map" aria-labelledby="route-map-title">
            <div className="sr-only">
              <h2 id="route-map-title">노선 지도</h2>
              <p>{compareMode ? `비교 중인 노선 ${compareList.length}개` : `${selectedShift || '모든 근무조'} · ${selectedRoute || '등록된 노선 없음'}`}</p>
            </div>
            <div className="route-map-canvas">
              <KakaoMapWrapper stops={mapStops} focused={focusedNumber} onFocusStop={focusInList}
                connectStops={!compareMode && Boolean(selectedShift) && mapStops.length === timetable.length} />
              {mapStops.length > 0 && (
                <button type="button" className="expand-map" aria-pressed={wideMap}
                  aria-label={wideMap ? '지도 크기 복원' : '지도 크게 보기'} onClick={() => setWideMap(!wideMap)}>
                  <ShuttleIcon name={wideMap ? 'collapse' : 'expand'} />
                </button>
              )}
            </div>
            {notice && <p className="route-position-note" role="note">{notice}</p>}
            {mapStops.length > 0 && mapStops.length < timetable.length && (
              <p className="route-position-note">위치 확인이 필요한 {timetable.length - mapStops.length}곳은 시간표에만 표시합니다.</p>
            )}
          </section>
          <section className="route-timetable" aria-labelledby="route-timetable-title">
            <div className="route-panel-heading">
              <div>
                <h2 id="route-timetable-title">{compareMode ? '비교 노선 통합 시간표' : '정류장별 탑승 시각'} <span>{stopsForResults.length}</span></h2>
                <p className="sr-only">{stopsForResults.length}개 정류장 · {compareMode ? '운행 시각순' : '노선 순서순'}</p>
              </div>
              {!compareMode && selectedRoute && (
                <Link href={getCenterRouteUrl(selectedFC, selectedShift || 'all', selectedRoute)}>상세 보기 ›</Link>
              )}
            </div>
            {stopsForResults.length > 0 ? (
              <DepartureClock stops={timetable}>
                <ol className="route-timetable-list">
                  {timetable.map((stop) => (
                    <li key={`${stop.fcCode}-${stop.shift}-${stop.route}-${stop.number}`}
                      tabIndex={-1} id={`route-stop-${stop.number}`}
                      className={focusedNumber === stop.number ? 'is-focused' : undefined}>
                      <span className="route-stop-number" style={{ borderColor: focusedNumber === stop.number ? undefined : stop.color }}>{stop.number}</span>
                      <span className="route-stop-time">{parseTime(stop.Time) === null ? '미확인' : stop.Time}</span>
                      <div>
                        <h3>{passengerStopName(stop)}</h3>
                        <DepartureRemaining stop={stop} />
                        {(compareMode || !selectedShift) && (
                          <p className="route-results-route-name">{compareMode && `${stop.fcName} · `}{stop.shift} · {stop.route}</p>
                        )}
                        {stop.Address && <p>{stop.Address}</p>}
                        {passengerNote(stop) && <p className="stop-guide-note">{passengerNote(stop)}</p>}
                        {stop.coordinates ? (
                          <button type="button" className="route-focus" aria-pressed={focusedNumber === stop.number}
                            aria-label={`${stop.number}번 ${stop.Name} 지도에서 보기`}
                            onClick={() => focusOnMap(stop.number)} />
                        ) : <p>위치 확인 필요</p>}
                        <PinButton pin={pin} stop={stop} center={data[stop.fcCode]} />
                        <StopDirections stop={stop} onDirections={() => behavior('directions')} />
                      </div>
                    </li>
                  ))}
                </ol>
              </DepartureClock>
            ) : <p className="route-no-stops">선택한 조건에 등록된 정류장이 없습니다.</p>}
          </section>
        </div>
      ) : null}
      <div className="route-source">
        <DataUpdatePill reviewedAt={reviewedAt} sourceStartedAt={sourceStartedAt} />
        <p>비공식 안내 · 탑승 전 센터의 최신 공지를 확인하세요.</p>
        {selectedFC && <a href={`${getCenterHomepage(selectedFC)}/shuttle`} target="_blank" rel="noopener noreferrer">
          센터 공식 셔틀 안내 <ShuttleIcon name="out" />
        </a>}
      </div>
      {!compareMode && selectedFC && stopsForResults.length > 0 && (
        <LocalCoupon key={selectedFC} center={selectedFC} name={formatCenterName(data[selectedFC]?.center.name || selectedFC,selectedFC)} />
      )}
      <CoupangBanner
        hasResults={timetable.length > 0}
        shift={compareMode ? compareList.map((item) => item.shift).join(' ') : selectedShift}
      />
      {compareMode && <AlertSurvey />}
    </div>
  );
}
