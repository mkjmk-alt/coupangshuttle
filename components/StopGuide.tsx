'use client';

import './route-flow.css';
import { useEffect, useMemo, useState } from 'react';
import { loadInitialShuttleData, loadShuttleCenter, type InitialShuttleData } from '@/utils/shuttleDataLoader';
import {
  ALL_ROUTES,
  ALL_SHIFTS,
  filterGuideStops,
  getGuideStops,
  readStopGuideFilters,
  resolveStopGuideFilters,
  type GuideShuttleData,
  type GuideStop,
} from '@/utils/stopGuideData';

const ROUTE_NOTICE =
  '노선과 운행 시각은 참고용이며 변경될 수 있습니다. 탑승 전 소속 센터의 최신 공식 공지를 확인해 주세요.';

const CENTER_LOAD_ERROR =
  '선택한 센터의 정류장 정보를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.';

function getExternalMapLink(stop: GuideStop, key: 'Kakao Map' | 'Naver Map') {
  const link = stop[key];
  return typeof link === 'string' ? link : '';
}

export default function StopGuide() {
  const [initialData, setInitialData] = useState<InitialShuttleData<GuideShuttleData> | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadedCenters, setLoadedCenters] = useState<GuideShuttleData>({});
  const [failedCenter, setFailedCenter] = useState('');
  const [selectedFC, setSelectedFC] = useState('');
  const [selectedShift, setSelectedShift] = useState<string | null>('');
  const [selectedRoute, setSelectedRoute] = useState<string | null>('');
  const [filtersOpen, setFiltersOpen] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [sortMode, setSortMode] = useState<'route' | 'name'>('route');
  const [copiedStopId, setCopiedStopId] = useState('');

  const data = initialData?.data;
  const usesCenterFiles = initialData?.usesCenterFiles ?? false;
  const dataVersion = initialData?.version ?? '';
  const selectedCenter = usesCenterFiles ? loadedCenters[selectedFC] : data?.[selectedFC];
  const centerLoadError = selectedFC && selectedFC === failedCenter ? CENTER_LOAD_ERROR : '';
  const centerLoading = Boolean(selectedFC && usesCenterFiles && !selectedCenter && !centerLoadError);
  const showResults = !centerLoading && !centerLoadError;

  useEffect(() => {
    let cancelled = false;

    loadInitialShuttleData<GuideShuttleData>()
      .then((result) => {
        if (cancelled) return;
        setInitialData(result);
        const params = new URLSearchParams(window.location.search);
        const requestedCenter = params.get('center') || '';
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
  }, []);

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

  const { activeShift, activeRoute, shiftList, routeList, shiftOption, routeOption } = useMemo(
    () => resolveStopGuideFilters(selectedCenter, selectedShift, selectedRoute),
    [selectedCenter, selectedShift, selectedRoute],
  );

  const selectedStops = useMemo(
    () => getGuideStops(selectedCenter ? { [selectedFC]: selectedCenter } : null, selectedFC, activeShift, activeRoute),
    [activeRoute, activeShift, selectedCenter, selectedFC],
  );

  const visibleStops = useMemo(() => {
    const filtered = filterGuideStops(selectedStops, searchQuery);
    if (sortMode === 'name') {
      return [...filtered].sort((a, b) => a.Name.localeCompare(b.Name, 'ko-KR', { numeric: true }));
    }
    return filtered;
  }, [searchQuery, selectedStops, sortMode]);

  const selectedCenterName = selectedFC ? data?.[selectedFC]?.center?.name || selectedFC : '';

  const showFilters = filtersOpen || !selectedCenter ||
    (selectedShift && selectedShift !== shiftOption) || (selectedRoute && selectedRoute !== routeOption);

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

  return (
    <main className="stop-guide-page">
      <header className="stop-guide-hero">
        <h1>정류장 안내</h1>
        {!selectedFC && <p className="stop-guide-lead">센터를 선택해 정류장과 탑승 시각을 확인하세요.</p>}
      </header>

      <section className="premium-card stop-guide-card" aria-label="정류장 조회 조건">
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
          </div>
        )}

      </section>

      <section className="premium-card stop-guide-results" aria-labelledby="guide-list-title">
        <div className="stop-guide-results-heading">
          <h2 id="guide-list-title">정류장 시간표</h2>
          {selectedCenter && (
            <span className="stop-guide-count">{visibleStops.length}개 정류장</span>
          )}
        </div>
        {!showResults ? null : selectedStops.length > 0 ? (
          <>
            <div className="stop-guide-tools">
              <label className="stop-guide-search">
                <span className="sr-only">정류장 검색</span>
                <input
                  className="premium-input"
                  value={searchQuery}
                  onChange={(event) => setSearchQuery(event.target.value)}
                  placeholder="정류장명·주소로 검색"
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
              <ol className="stop-guide-list">
                {visibleStops.map((stop) => {
                  const stopId = `${stop.fcCode}-${stop.shift}-${stop.route}-${stop.routeIndex}`;
                  const kakaoLink = getExternalMapLink(stop, 'Kakao Map');
                  const naverLink = getExternalMapLink(stop, 'Naver Map');
                  const note = stop.Remarks || stop.Info;

                  return (
                    <li key={stopId} className="stop-guide-item">
                      <div className="stop-guide-order" aria-label={`${stop.routeIndex}번째 정류장`}>
                        {String(stop.routeIndex).padStart(2, '0')}
                      </div>
                      <span className="stop-guide-time">{stop.Time}</span>
                      <div className="stop-guide-item-body">
                        <h3>{stop.Name}</h3>
                        {(!activeRoute || !activeShift) && <div className="stop-guide-item-meta">
                          <span className="stop-guide-route">{stop.route}</span>
                          <span className="stop-guide-shift">{stop.shift}</span>
                        </div>}
                        <p>{stop.Address || '주소 정보가 없습니다.'}</p>
                        {note && <div className="stop-guide-note">{note}</div>}
                      </div>
                      <div className="stop-guide-item-actions">
                        <button type="button" onClick={() => handleCopyAddress(stop)}>
                          {copiedStopId === stopId ? '복사됨' : '주소 복사'}
                        </button>
                        {kakaoLink && <a href={kakaoLink} target="_blank" rel="noopener noreferrer">카카오맵</a>}
                        {!kakaoLink && naverLink && <a href={naverLink} target="_blank" rel="noopener noreferrer">지도 보기</a>}
                      </div>
                    </li>
                  );
                })}
              </ol>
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
