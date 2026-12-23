'use client';

import './route-flow.css';
import Link from 'next/link';
import { passengerNote, passengerStopName } from '../shared/passengerStops.mjs';
import { DepartureClock, DepartureRemaining } from '../shared/DepartureClock';
import { StopDirections } from '../shared/StopDirections';
import { PinButton, usePinnedStop } from './PinnedStop';
import { BoardingFinder } from './BoardingFinder';
import RouteShortcuts, { type RouteChoice } from './RouteShortcuts';
import { useRouteView, useCenterView, useSearchLoadError, useSearchOutcome, useSiteInsights } from './SiteInsights';
import { getStopMapLinks, parseTime } from '@/utils/dataSummary';
import { useEffect, useMemo, useRef, useState } from 'react';
import { loadInitialShuttleData, loadShuttleCenter, type InitialShuttleData } from '@/utils/shuttleDataLoader';
import {
  ALL_ROUTES,
  ALL_SHIFTS,
  filterGuideStops,
  getGuideStops,
  getTimetableNotice,
  readStopGuideFilters,
  resolveStopGuideFilters,
  type GuideShuttleData,
  type GuideStop,
} from '@/utils/stopGuideData';

const ROUTE_NOTICE =
  '노선과 운행 시각은 참고용이며 변경될 수 있습니다. 탑승 전 소속 센터의 최신 공식 공지를 확인해 주세요.';

const CENTER_LOAD_ERROR =
  '선택한 센터의 정류장 정보를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.';

function getPhoto(stop: GuideStop) {
  const url = stop['Image URL'];
  return typeof url === 'string' && url.startsWith('https://coufc.coupang.com/api/file/') ? url : '';
}

function getReportUrl(stop: GuideStop) {
  const params = new URLSearchParams({
    center: stop.fcCode, shift: stop.shift, route: stop.route, order: String(stop.routeIndex), stop: stop.Name,
  });
  return `/contact?${params}#report`;
}

export default function StopGuide() {
  const [initialData, setInitialData] = useState<InitialShuttleData<GuideShuttleData> | null>(null);
  const [loading, setLoading] = useState(true);
  const [attempt, setAttempt] = useState(0);
  const [unknownCenter, setUnknownCenter] = useState(false);
  const searchInput = useRef<HTMLInputElement>(null);
  const pin = usePinnedStop();
  const [loadedCenters, setLoadedCenters] = useState<GuideShuttleData>({});
  const [failedCenter, setFailedCenter] = useState('');
  const [selectedFC, setSelectedFC] = useState('');
  const [selectedShift, setSelectedShift] = useState<string | null>('');
  const [selectedRoute, setSelectedRoute] = useState<string | null>('');
  const [filtersOpen, setFiltersOpen] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [typedSearch, setTypedSearch] = useState(false);
  const { behavior, search } = useSiteInsights();
  const [sortMode, setSortMode] = useState<'route' | 'name'>('route');
  const [copiedStopId, setCopiedStopId] = useState('');

  const data = initialData?.data;
  const usesCenterFiles = initialData?.usesCenterFiles ?? false;
  const dataVersion = initialData?.version ?? '';
  const selectedCenter = usesCenterFiles ? loadedCenters[selectedFC] : data?.[selectedFC];
  useCenterView(selectedCenter ? selectedFC : '');
  const centerLoadError = selectedFC && selectedFC === failedCenter ? CENTER_LOAD_ERROR : '';
  const centerLoading = Boolean(selectedFC && usesCenterFiles && !selectedCenter && !centerLoadError);
  const showResults = !centerLoading && !centerLoadError;
  useSearchLoadError('center', !loading && !data);
  useSearchLoadError('stop', Boolean(centerLoadError));

  useEffect(() => {
    let cancelled = false;

    loadInitialShuttleData<GuideShuttleData>()
      .then((result) => {
        if (cancelled) return;
        setInitialData(result);
        const params = new URLSearchParams(window.location.search);
        const requestedCenter = params.get('center') || '';
        setUnknownCenter(Boolean(requestedCenter && !Object.hasOwn(result.data, requestedCenter)));
        if (requestedCenter && Object.hasOwn(result.data, requestedCenter)) {
          const filters = readStopGuideFilters(params);
          setSelectedFC(requestedCenter);
          setSelectedShift(filters.shift);
          setSelectedRoute(filters.route);
          setFiltersOpen(!(params.get('shift') && params.get('route')));
        }
        setLoading(false);
      })
      .catch((error) => {
        if (cancelled) return;
        console.error('Error loading stop guide data:', error);
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [attempt]);

  useEffect(() => {
    if (!centerLoading) return;

    const controller = new AbortController();

    loadShuttleCenter<GuideShuttleData[string]>(selectedFC, dataVersion, controller.signal)
      .then((center) => {
        if (controller.signal.aborted) return;
        if (!center?.shifts || typeof center.shifts !== 'object' || Array.isArray(center.shifts)) {
          throw new Error('Shuttle center is missing its shift data');
        }
        setLoadedCenters((current) => ({ ...current, [selectedFC]: center }));
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        console.error(`Error loading stop guide center ${selectedFC}:`, error);
        setFailedCenter(selectedFC);
      });

    return () => controller.abort();
  }, [selectedFC, centerLoading, dataVersion]);

  const fcList = useMemo(() => {
    if (!data) return [];
    return Object.keys(data)
      .map((code) => ({ code, name: data[code]?.center?.name || code }))
      .sort((a, b) => a.name.localeCompare(b.name, 'ko-KR', { numeric: true }));
  }, [data]);

  const { activeShift, activeRoute, shiftList, routeList, shiftOption, routeOption, unavailable } = useMemo(
    () => resolveStopGuideFilters(selectedCenter, selectedShift, selectedRoute),
    [selectedCenter, selectedShift, selectedRoute],
  );

  const selectedStops = useMemo(
    () => getGuideStops(selectedCenter ? { [selectedFC]: selectedCenter } : null, selectedFC, activeShift, activeRoute),
    [activeRoute, activeShift, selectedCenter, selectedFC],
  );

  const resultKey = !unavailable && activeRoute && selectedStops.length
    ? JSON.stringify([selectedFC, activeShift, activeRoute]) : '';
  useRouteView(resultKey, resultKey && selectedRoute
    ? { center: selectedFC, shift: activeShift || 'all', route: activeRoute } : undefined);
  const notice = getTimetableNotice(selectedStops);
  const visibleStops = useMemo(() => {
    const filtered = filterGuideStops(selectedStops, searchQuery);
    if (sortMode === 'name') {
      return [...filtered].sort((a, b) => a.Name.localeCompare(b.Name, 'ko-KR', { numeric: true }));
    }
    return filtered;
  }, [searchQuery, selectedStops, sortMode]);
  // The boarding finder can prefill this field. Only the passenger's own edits count as a second search.
  const confirmSearch = useSearchOutcome('stop', typedSearch ? searchQuery : '', visibleStops.length > 0,
    showResults && !unavailable && selectedStops.length > 0);

  const selectedCenterName = selectedFC ? data?.[selectedFC]?.center?.name || selectedFC : '';

  const showFilters = filtersOpen || !selectedCenter || unavailable;

  useEffect(() => {
    if (!data || loading || unavailable || unknownCenter || (selectedFC && !selectedCenter)) return;
    const url = new URL(window.location.href);
    for (const key of ['center', 'shift', 'route']) url.searchParams.delete(key);
    if (selectedFC) {
      url.searchParams.set('center', selectedFC);
      url.searchParams.set('shift', activeShift || 'all');
      url.searchParams.set('route', activeRoute || 'all');
    }
    if (url.href !== window.location.href) window.history.replaceState(null, '', url);
  }, [data, loading, unavailable, unknownCenter, selectedFC, selectedCenter, activeShift, activeRoute]);

  function openRoute({ center, shift, route }: RouteChoice) {
    setUnknownCenter(false);
    setFailedCenter('');
    setSelectedFC(center);
    setSelectedShift(shift);
    setSelectedRoute(route);
    setTypedSearch(false);
    setSearchQuery('');
    setSortMode('route');
    setFiltersOpen(false);
    document.querySelector('.stop-guide-hero')?.scrollIntoView({ block: 'start' });
  }

  const handleCopyAddress = async (stop: GuideStop) => {
    const text = `${stop.Name}\n${stop.Address}`;
    try {
      await navigator.clipboard.writeText(text);
      const id = `${stop.fcCode}-${stop.shift}-${stop.route}-${stop.routeIndex}`;
      setCopiedStopId(id);
      window.setTimeout(() => setCopiedStopId(''), 1800);
    } catch {
      window.prompt('정류장 정보를 복사해 주세요.', text);
    }
  };

  if (loading) {
    return (
      <main className="stop-guide-page">
        <section className="premium-card stop-guide-loading" aria-live="polite">
          <div className="stop-guide-spinner" aria-hidden="true" />
          <h1>정류장 안내를 준비하고 있습니다</h1>
          <p>{ROUTE_NOTICE}</p>
        </section>
      </main>
    );
  }

  if (!data) {
    return <main className="stop-guide-page">
      <h1>정류장 안내</h1>
      <p role="alert" className="route-problem">센터 목록을 불러오지 못했습니다.
        <button className="route-retry" onClick={() => { setLoading(true); setAttempt(attempt + 1); }}>다시 시도</button>
      </p>
    </main>;
  }

  return (
    <main className="stop-guide-page">
      <header className="stop-guide-hero">
        <h1>정류장 안내</h1>
        {!selectedFC && <p className="stop-guide-lead">센터를 선택해 정류장과 탑승 시각을 확인하세요.</p>}
      </header>
      <BoardingFinder version={dataVersion} centers={data} onSelect={row => {
        openRoute(row);
        setSearchQuery(row.name);
      }} />

      <section className="premium-card stop-guide-card" aria-label="정류장 조회 조건">
        {unknownCenter && <p className="route-problem" role="alert">공유받은 센터를 찾을 수 없습니다. 센터를 다시 선택해 주세요.</p>}
        {unavailable && <p className="route-problem" role="alert">해당 근무조나 노선을 찾을 수 없습니다. 현재 운행 정보를 선택하고 ‘완료’를 눌러 주세요.</p>}
        {selectedCenter && (
          <div className="route-selection-summary">
            <div>
              <strong>{selectedCenterName}</strong>
              <p>{activeShift || '모든 근무조'} · {activeRoute || '모든 노선'}</p>
            </div>
            <button type="button" aria-expanded={Boolean(showFilters)} aria-controls="stop-guide-filters"
              onClick={() => {
                if (showFilters) {
                  setSelectedShift(shiftOption);
                  setSelectedRoute(routeOption);
                }
                setFiltersOpen(!showFilters);
              }}>
              {showFilters ? '완료' : '변경'}
            </button>
          </div>
        )}
        <div id="stop-guide-filters" className="stop-guide-fields" hidden={!showFilters}>
          <label>
            <span>1. 물류센터</span>
            <select
              className="premium-input"
              value={selectedFC}
              onChange={(event) => {
                setUnknownCenter(false);
                setFiltersOpen(true);
                setSelectedFC(event.target.value);
                setSelectedShift('');
                setSelectedRoute('');
                setSearchQuery('');
                setFailedCenter('');
              }}
            >
              <option value="">조회할 물류센터를 선택하세요</option>
              {fcList.map((fc) => <option key={fc.code} value={fc.code}>{fc.name}</option>)}
            </select>
          </label>

          <label hidden={!selectedFC}>
            <span>2. 근무조</span>
            <select
              className="premium-input"
              value={shiftOption}
              disabled={!selectedCenter}
              onChange={(event) => {
                setSearchQuery('');
                setSelectedShift(event.target.value);
                setSelectedRoute('');
              }}
            >
              {shiftList.map((shift) => <option key={shift} value={shift}>{shift}</option>)}
              {selectedCenter && <option value={ALL_SHIFTS}>모든 근무조</option>}
            </select>
          </label>

          <label hidden={!selectedFC}>
            <span>3. 노선</span>
            <select
              className="premium-input"
              value={routeOption}
              disabled={!selectedCenter}
              onChange={(event) => {
                setSelectedRoute(event.target.value);
                setSearchQuery('');
              }}
            >
              {routeList.map((route) => <option key={route} value={route}>{route}</option>)}
              {selectedCenter && <option value={ALL_ROUTES}>모든 노선</option>}
            </select>
          </label>
        </div>

        {(centerLoading || centerLoadError) && (
          <div className={`stop-guide-status ${centerLoadError ? 'is-error' : ''}`} role="status">
            {centerLoadError || '선택한 센터의 정류장 정보를 불러오고 있습니다.'}
            {centerLoadError && <button className="route-retry" onClick={() => setFailedCenter('')}>다시 시도</button>}
          </div>
        )}

        <RouteShortcuts centers={data}
          current={selectedCenter && !unavailable && activeShift && activeRoute
            ? { center: selectedFC, shift: activeShift, route: activeRoute } : undefined}
          onSelect={openRoute}
        />
      </section>

      <section className="premium-card stop-guide-results" aria-labelledby="guide-list-title">
        <div className="stop-guide-results-heading">
          <h2 id="guide-list-title">
            정류장 시간표
            {selectedCenter && !unavailable && <span aria-live="polite"> {visibleStops.length}개</span>}
          </h2>
          {selectedCenter && !unavailable && (
            <div className="route-scope">
              {activeShift || activeRoute ? (
                <button type="button" onClick={() => {
                  setSelectedShift(ALL_SHIFTS);
                  setSelectedRoute(ALL_ROUTES);
                  setFiltersOpen(false);
                  requestAnimationFrame(() => searchInput.current?.focus());
                }}>이 센터 전체에서 찾기</button>
              ) : <span>센터 전체 검색 중</span>}
            </div>
          )}
        </div>
        {!showResults || unavailable ? null : selectedStops.length > 0 ? (
          <>
            {notice && <p className="stop-guide-note" role="note">{notice}</p>}
            <div className="stop-guide-tools">
              <label className="stop-guide-search">
                <span className="sr-only">정류장 검색</span>
                <input
                  className="premium-input"
                  type="search"
                  ref={searchInput}
                  value={searchQuery}
                  onChange={(event) => { setTypedSearch(true); setSearchQuery(event.target.value); }}
                  placeholder="정류장·주소·노선 검색"
                />
              </label>
              <label className="stop-guide-sort">
                <span className="sr-only">정렬</span>
                <select className="premium-input" value={sortMode} onChange={(event) => setSortMode(event.target.value as 'route' | 'name')}>
                  <option value="route">노선 순서순</option>
                  <option value="name">정류장명순</option>
                </select>
              </label>
            </div>

            {visibleStops.length > 0 ? (
              <DepartureClock stops={visibleStops}>
                <ol className="stop-guide-list">
                  {visibleStops.map((stop) => {
                    const stopId = `${stop.fcCode}-${stop.shift}-${stop.route}-${stop.routeIndex}`;
                    const maps = getStopMapLinks(stop);
                    const photo = getPhoto(stop);
                    const note = passengerNote(stop);
                    const target = { center: stop.fcCode, shift: stop.shift, route: stop.route };

                    return (
                      <li key={stopId} className="stop-guide-item">
                        <div className="stop-guide-order" aria-label={`${stop.routeIndex}번째 정류장`}>
                          {String(stop.routeIndex).padStart(2, '0')}
                        </div>
                        <span className="stop-guide-time">{parseTime(stop.Time) === null ? '미확인' : stop.Time}</span>
                        <div className="stop-guide-item-body">
                          <h3>{passengerStopName(stop)}</h3>
                          {(!activeRoute || !activeShift) && <div className="stop-guide-item-meta">
                            <button type="button" className="stop-open-route" onClick={() => {
                              confirmSearch(target);
                              openRoute(target);
                            }}>{stop.shift} · {stop.route} 시간표 보기</button>
                          </div>}
                          <DepartureRemaining stop={stop} />
                          <p>{stop.Address || '주소 정보가 없습니다.'}</p>
                          {!maps && <p>위치 확인 필요</p>}
                          {note && <div className="stop-guide-note">{note}</div>}
                        </div>
                        <div className="stop-guide-item-actions" onClickCapture={event => {
                          if (!(event.target instanceof Element) || !event.target.closest('a,button')) return;
                          if (activeShift && activeRoute) {
                            // Here the single timetable is already open. Require action on a visible match.
                            confirmSearch(target);
                            search({ kind: 'open', target });
                          } else confirmSearch();
                        }}>
                          <PinButton pin={pin} stop={stop} center={selectedCenter} />
                          <StopDirections stop={stop} onDirections={() => behavior('directions')} />
                          {stop.Address && <button type="button" onClick={() => handleCopyAddress(stop)}>
                            {copiedStopId === stopId ? '복사됨' : '주소 복사'}
                          </button>}
                          {maps && <>
                            <a href={maps.kakao} target="_blank" rel="noopener noreferrer">카카오맵</a>
                            <a href={maps.naver} target="_blank" rel="noopener noreferrer">네이버지도</a>
                          </>}
                          {photo && <a href={photo} target="_blank" rel="noopener noreferrer">정류장 사진</a>}
                          <Link href={getReportUrl(stop)} prefetch={false}>오류 제보</Link>
                        </div>
                      </li>
                    );
                  })}
                </ol>
              </DepartureClock>
            ) : (
              <div className="stop-guide-empty">
                <strong>검색 결과가 없습니다.</strong>
                <p>정류장명이나 주소의 일부만 입력해 다시 검색해 보세요.</p>
              </div>
            )}
          </>
        ) : (
          <div className="stop-guide-empty">
            <span aria-hidden="true">📍</span>
            <strong>{selectedFC ? '표시할 정류장이 없습니다.' : '먼저 물류센터를 선택해 주세요.'}</strong>
            <p>{selectedFC ? '선택한 센터·근무조·노선의 데이터가 아직 없습니다.' : '선택 조건에 맞는 정류장과 주소를 글로 확인할 수 있습니다.'}</p>
          </div>
        )}
      </section>
      <p className="route-search-notice" role="note">{ROUTE_NOTICE}</p>
    </main>
  );
}
