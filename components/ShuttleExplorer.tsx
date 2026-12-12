'use client';

import { useCallback, useState, useEffect, useMemo } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { DataUpdatePill } from './DataFreshness';
import { getCenterRouteUrl } from '../utils/centerDisplay';
import './route-flow.css';
import { ShuttleStop } from '../types/shuttle';
import { getRouteColor } from '../utils/color';
import RouteShortcuts from './RouteShortcuts';
import { getStopCoordinates, parseTime } from '../utils/dataSummary';
import { loadInitialShuttleData, loadShuttleCenter } from '../utils/shuttleDataLoader';
import CoupangBanner from './CoupangBanner';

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

// Window 객체 타입 선언 (TypeScript 오류 방지)
declare global {
  interface Window {
    ReactNativeWebView?: {
      postMessage: (message: string) => void;
    };
    handleAdSuccess?: () => void;
  }
}

interface CompareItem {
  fcCode: string;
  fcName: string;
  shift: string;
  route: string;
}

export default function ShuttleExplorer({ reviewedAt }: { reviewedAt: string }) {
  const [data, setData] = useState<ShuttleData | null>(null);
  const [loading, setLoading] = useState(true);
  const [attempt, setAttempt] = useState(0);
  const [focus, setFocus] = useState<{ stops: ShuttleStop[]; number: number } | null>(null);
  const [dataVersion, setDataVersion] = useState('');
  const [usesCenterFiles, setUsesCenterFiles] = useState(false);
  const [failedCenter, setFailedCenter] = useState('');
  const [loadedCenters, setLoadedCenters] = useState(() => new Set<string>());
  const [selectedFC, setSelectedFC] = useState<string>('');
  const [requestedShift, setSelectedShift] = useState<string | null>(null);
  const [requestedRoute, setSelectedRoute] = useState('');
  const pendingCenter = usesCenterFiles && !loadedCenters.has(selectedFC) ? selectedFC : '';
  const centerLoadError = pendingCenter && pendingCenter === failedCenter
    ? '센터 노선 정보를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.'
    : '';
  const centerLoading = Boolean(pendingCenter && !centerLoadError);

  // 비교 기능 관련 상태
  const [compareList, setCompareList] = useState<CompareItem[]>([]);
  const [compareMode, setCompareMode] = useState(false);
  const [unlocked, setUnlocked] = useState(false);
  const [showAdModal, setShowAdModal] = useState(false);
  const [unlockedTimeLeft, setUnlockedTimeLeft] = useState<string>('');

  useEffect(() => {
    let cancelled = false;

    loadInitialShuttleData<ShuttleData>()
      .then((result) => {
        if (cancelled) return;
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
    if (!pendingCenter || centerLoadError) return;

    const controller = new AbortController();

    loadShuttleCenter<FCCard>(pendingCenter, dataVersion, controller.signal)
      .then((center) => {
        if (controller.signal.aborted) return;
        setData((current) => current ? { ...current, [pendingCenter]: center } : current);
        setLoadedCenters((current) => new Set([...current, pendingCenter]));
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        console.error(`Error loading shuttle center ${pendingCenter}:`, err);
        setFailedCenter(pendingCenter);
      });

    return () => controller.abort();
  }, [pendingCenter, dataVersion, centerLoadError]);

  // 잠금 해제 상태 복구 및 주기적 기한 체크
  useEffect(() => {
    const checkUnlockStatus = () => {
      let expiry;
      try {
        expiry = localStorage.getItem('compare_unlocked_until');
      } catch {
        return;
      }
      if (expiry) {
        const timeDiff = Number(expiry) - Date.now();
        if (timeDiff > 0) {
          setUnlocked(true);
          
          // 남은 시간 포맷팅 (시간:분)
          const hours = Math.floor(timeDiff / (1000 * 60 * 60));
          const minutes = Math.floor((timeDiff % (1000 * 60 * 60)) / (1000 * 60));
          if (hours > 0) {
            setUnlockedTimeLeft(`${hours}시간 ${minutes}분 남음`);
          } else {
            setUnlockedTimeLeft(`${minutes}분 남음`);
          }
        } else {
          setUnlocked(false);
          setCompareMode(false);
          localStorage.removeItem('compare_unlocked_until');
          setUnlockedTimeLeft('');
        }
      } else {
        setUnlocked(false);
        setUnlockedTimeLeft('');
      }
    };

    checkUnlockStatus();
    const interval = setInterval(checkUnlockStatus, 30000); // 30초마다 체크
    return () => clearInterval(interval);
  }, []);

  const unlockFeature = useCallback(() => {
    const expireTime = Date.now() + 60 * 60 * 1000;
    try {
      localStorage.setItem('compare_unlocked_until', String(expireTime));
    } catch {
      setShowAdModal(false);
      alert('비교 기능을 사용하려면 브라우저의 사이트 데이터 저장을 허용해 주세요.');
      return;
    }
    setUnlocked(true);
    setShowAdModal(false);
    setUnlockedTimeLeft('60분 남음');
    alert('노선 비교 기능을 1시간 동안 이용할 수 있습니다.');
  }, []);

  // 앱(React Native) 및 웹 통합 광고 완료 수신 리스너 등록
  useEffect(() => {
    const handleAdCompletion = () => {
      console.log('AdMob/Mission: Success event triggered.');
      unlockFeature();
    };

    // 웹 메시지 이벤트 리스너 (React Native의 postMessage 수신용)
    const handleWebViewMessage = (event: Event) => {
      if (!(event instanceof MessageEvent) || typeof event.data !== 'string') return;
      try {
        const messageData = JSON.parse(event.data);
        if (messageData.type === 'AD_REWARD_SUCCESS') {
          handleAdCompletion();
        }
      } catch {
        // 일반 메시지는 패스
      }
    };

    // 전역 브릿지 함수 등록 (호환성 보장)
    window.handleAdSuccess = handleAdCompletion;
    window.addEventListener('message', handleWebViewMessage);
    document.addEventListener('message', handleWebViewMessage); // 안드로이드 호환용

    return () => {
      window.removeEventListener('message', handleWebViewMessage);
      document.removeEventListener('message', handleWebViewMessage);
      delete window.handleAdSuccess;
    };
  }, [unlockFeature]);

  // 1단계 미션: 쿠팡 간식 쇼핑 클릭 미션 완료 처리
  const handleCoupangMissionClick = () => {
    // 쿠팡 파트너스 간식 링크 새창으로 열기
    window.open('https://link.coupang.com/a/emtytil65c', '_blank');
    
    // 미션 수행이 확인되면 즉시 해제 (간단한 클릭 보상)
    setTimeout(() => {
      unlockFeature();
    }, 1000);
  };

  // 앱 광고 요청 트리거
  const handleAppAdRequest = () => {
    if (typeof window !== 'undefined' && window.ReactNativeWebView) {
      // 앱에 광고 보여주기 요청 전송
      window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'SHOW_REWARD_AD' }));
    } else {
      // 앱이 아니면 쿠팡 미션 강제 수행
      handleCoupangMissionClick();
    }
  };

  const fcList = useMemo(() => {
    if (!data) return [];
    return Object.keys(data).map(key => ({
      code: key,
      name: data[key].center?.name || key
    })).sort((a, b) => a.name.localeCompare(b.name, 'ko-KR', { numeric: true }));
  }, [data]);

  const shiftList = useMemo(() => {
    if (!data || !selectedFC) return [];
    const shifts = Object.keys(data[selectedFC]?.shifts || {});
    
    const priority: Record<string, number> = {
      '주간조': 1,
      '오후조': 2,
    };

    return shifts.sort((a, b) => {
      const pA = priority[a] || 3;
      const pB = priority[b] || 3;
      if (pA !== pB) return pA - pB;
      return a.localeCompare(b, 'ko-KR', { numeric: true });
    });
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

  // 비교하기 모드 작동 제어 (광고 게이트 체크)
  const handleStartComparison = () => {
    if (compareList.length < 2) {
      alert('비교하려면 노선을 2개 이상 추가해 주세요.');
      return;
    }

    if (unlocked) {
      setCompareMode(true);
    } else {
      setShowAdModal(true);
    }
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
            routeStops.forEach((stop) => {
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
        routeStops.forEach((stop) => {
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
      : routeList.indexOf(stop.route);
    return {
      ...stop,
      number: index + 1,
      coordinates: getStopCoordinates(stop.Latitude, stop.Longitude),
      color: getRouteColor(stop.route, Math.max(colorIndex, 0)),
    };
  }), [stopsForResults, compareMode, compareList, routeList]);

  const mapStops = useMemo((): ShuttleStop[] => timetable.flatMap((stop) => {
    const coordinates = stop.coordinates;
    if (!coordinates) return [];
    return [{
      id: `${stop.fcCode}-${stop.route}-${stop.shift}-${stop.number}`,
      name: stop.Name,
      lat: coordinates.latitude,
      lng: coordinates.longitude,
      time: parseTime(stop.Time) === null ? '시각 확인 필요' : stop.Time,
      description: stop.Address,
      route: stop.route,
      index: stop.number,
      color: stop.color,
    }];
  }), [timetable]);

  const focusedNumber = focus?.stops === mapStops ? focus.number : null;

  function focusOnMap(number: number) {
    setFocus({ stops: mapStops, number });
    document.getElementById('route-map-title')?.scrollIntoView({ block: 'center' });
  }

  function focusInList(number: number | null) {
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
      <section className="premium-card route-search-card">
        <div>
            <div className="route-search-heading">
                <h2>노선 찾기</h2>
                {selectedFC && (
                    <a 
                        href={`https://coufc.coupang.com/${selectedFC.toLowerCase()}/shuttle`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center gap-2 px-5 py-2.5 bg-white border border-slate-200 rounded-2xl text-[11px] font-black text-slate-500 hover:text-indigo-600 hover:border-indigo-100 hover:shadow-md transition-all uppercase tracking-wider"
                    >
                        <svg className="w-4 h-4 text-indigo-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
                        </svg>
                        센터 공식 셔틀 안내
                    </a>
                )}
            </div>
            
            <div className="route-search-fields">
                <div className="group space-y-3">
                    <label htmlFor="shuttle-center" className="route-field-label text-[10px] font-black text-indigo-500 uppercase tracking-[0.2em] ml-1">1. 물류센터</label>
                    <div className="relative">
                        <select 
                        id="shuttle-center"
                        className="premium-input appearance-none pr-12 cursor-pointer"
                        value={selectedFC}
                        onChange={(e) => {
                            setSelectedFC(e.target.value);
                            setFailedCenter('');
                            setSelectedShift(null);
                            setSelectedRoute('');
                        }}
                        >
                        <option value="">조회할 물류센터를 선택하세요</option>
                        {fcList.map(fc => (
                            <option key={fc.code} value={fc.code}>{fc.name}</option>
                        ))}
                        </select>
                        <div className="absolute right-5 top-1/2 -translate-y-1/2 pointer-events-none text-slate-400 group-hover:text-indigo-500 transition-colors">
                            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M19 9l-7 7-7-7" /></svg>
                        </div>
                    </div>
                </div>

                <div hidden={!selectedFC} className="group space-y-3">
                    <label htmlFor="shuttle-shift" className="route-field-label text-[10px] font-black text-indigo-500 uppercase tracking-[0.2em] ml-1">2. 근무조</label>
                    <div className="relative">
                        <select 
                        id="shuttle-shift"
                        className="premium-input appearance-none pr-12 cursor-pointer disabled:bg-slate-50 disabled:text-slate-300 disabled:border-slate-100"
                        value={selectedShift}
                        disabled={!selectedFC || centerLoading || Boolean(centerLoadError)}
                        onChange={(e) => {
                            setSelectedShift(e.target.value);
                            setSelectedRoute('');
                        }}
                        >
                        {shiftList.map(shift => (
                            <option key={shift} value={shift}>{shift}</option>
                        ))}
                        <option value="">모든 근무조</option>
                        </select>
                        <div className="absolute right-5 top-1/2 -translate-y-1/2 pointer-events-none text-slate-400 group-hover:text-indigo-500 transition-colors">
                            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M19 9l-7 7-7-7" /></svg>
                        </div>
                    </div>
                </div>

                <div hidden={!selectedFC} className="group space-y-3">
                    <div className="flex justify-between items-center px-1">
                        <label htmlFor="shuttle-route" className="route-field-label text-[10px] font-black text-indigo-500 uppercase tracking-[0.2em]">3. 노선</label>
                        {selectedFC && selectedRoute && (
                          <button
                            onClick={handleAddToCompare}
                            className="text-[10px] font-black text-indigo-600 hover:text-indigo-800 transition-colors uppercase tracking-wider flex items-center gap-1 cursor-pointer"
                          >
                            노선 비교함에 추가
                          </button>
                        )}
                    </div>
                    <div className="relative">
                        <select 
                        id="shuttle-route"
                        className="premium-input appearance-none pr-12 cursor-pointer disabled:bg-slate-50 disabled:text-slate-300 disabled:border-slate-100"
                        value={selectedRoute}
                        disabled={!selectedFC || centerLoading || Boolean(centerLoadError)}
                        onChange={(e) => setSelectedRoute(e.target.value)}
                        >
                        {routeList.map(route => (
                            <option key={route} value={route}>{route}</option>
                        ))}
                        </select>
                        <div className="absolute right-5 top-1/2 -translate-y-1/2 pointer-events-none text-slate-400 group-hover:text-indigo-500 transition-colors">
                            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M19 9l-7 7-7-7" /></svg>
                        </div>
                    </div>
                </div>
            </div>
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
            <RouteShortcuts
              centers={data}
              current={!compareMode && !centerLoading && !centerLoadError && selectedShift && selectedRoute
                ? { center: selectedFC, shift: selectedShift, route: selectedRoute } : undefined}
              onSelect={({ center, shift, route }) => {
                setCompareMode(false);
                setFailedCenter('');
                setSelectedFC(center);
                setSelectedShift(shift);
                setSelectedRoute(route);
              }}
            />
            <div className="route-source">
              <DataUpdatePill reviewedAt={reviewedAt} />
              <p>비공식 안내 · 탑승 전 센터의 최신 공지를 확인하세요.</p>
            </div>
        </div>
      </section>

      {/* 비교함 리스트 패널 */}
      {compareList.length > 0 && (
        <section className="premium-card p-5 sm:p-8 bg-gradient-to-br from-indigo-50/20 to-purple-50/10 border-indigo-100/30 relative overflow-hidden">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-6 relative z-10">
            <div className="space-y-2">
              <div className="flex items-center gap-2">
                <span className="text-xs font-black text-indigo-600 bg-indigo-50 px-2.5 py-1 rounded-lg">비교할 노선</span>
                <span className="text-xs text-slate-400 font-bold">{compareList.length}개 선택 · 최대 5개</span>
                {unlocked && (
                  <span className="text-[10px] font-black text-emerald-600 bg-emerald-50 border border-emerald-100 px-2 py-0.5 rounded-full flex items-center gap-1">
                    🔓 비교 기능 이용 가능 ({unlockedTimeLeft})
                  </span>
                )}
              </div>
              <p className="text-slate-500 text-xs font-semibold">최대 5개 노선의 정류장과 운행 시각을 한 지도에서 비교할 수 있습니다.</p>
            </div>
            
            <div className="flex flex-wrap gap-2">
              {compareMode ? (
                <button
                  onClick={() => setCompareMode(false)}
                  className="px-5 py-2.5 bg-slate-900 text-white rounded-xl text-xs font-black hover:bg-slate-800 transition-colors shadow-sm cursor-pointer"
                >
                  비교 종료
                </button>
              ) : (
                <button
                  onClick={handleStartComparison}
                  className="px-6 py-2.5 bg-gradient-to-r from-indigo-600 to-purple-600 text-white rounded-xl text-xs font-black hover:opacity-95 transition-opacity shadow-md shadow-indigo-100 cursor-pointer"
                >
                  선택한 노선 비교하기
                </button>
              )}
              <button
                onClick={() => {
                  setCompareList([]);
                  setCompareMode(false);
                }}
                className="px-4 py-2.5 bg-white border border-slate-200 text-slate-500 rounded-xl text-xs font-black hover:bg-slate-50 transition-colors cursor-pointer"
              >
                비교함 비우기
              </button>
            </div>
          </div>

          <div className="flex flex-wrap gap-3 mt-6">
            {compareList.map((item, idx) => (
              <div 
                key={`${item.fcCode}-${item.shift}-${item.route}`}
                className="bg-white px-4 py-2.5 rounded-xl border border-slate-100 shadow-sm flex items-center gap-3 animate-in fade-in duration-300"
              >
                {/* 노선 고유 컬러 칩 */}
                <span className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: getRouteColor(item.route, idx) }}></span>
                <div className="text-left">
                  <div className="text-xs font-bold text-slate-800 leading-none">{item.fcName}</div>
                  <div className="text-[10px] font-semibold text-slate-400 mt-1">{item.shift} - {item.route}</div>
                </div>
                <button
                  aria-label={`${item.fcName} ${item.shift} ${item.route} 비교함에서 삭제`}
                  onClick={() => handleRemoveFromCompare(idx)}
                  className="text-slate-300 hover:text-red-500 transition-colors font-bold text-xs ml-2 cursor-pointer"
                >
                  ✕
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {!selectedFC && !compareMode ? (
        <section className="premium-card route-map-empty">
          <h2>노선 지도와 시간표</h2>
          <p>물류센터를 선택하면 정류장 위치와 탑승 순서가 표시됩니다.</p>
        </section>
      ) : (compareMode || (!centerLoading && !centerLoadError)) ? (
        <div className="route-workspace">
          <section className="kakao-map-container route-map" aria-labelledby="route-map-title">
            <div className="route-panel-heading">
              <h2 id="route-map-title">노선 지도</h2>
              <p>{compareMode ? `비교 중인 노선 ${compareList.length}개` : `${selectedShift || '모든 근무조'} · ${selectedRoute || '등록된 노선 없음'}`}</p>
            </div>
            <div className="route-map-canvas">
              <KakaoMapWrapper stops={mapStops} focused={focusedNumber} onFocusStop={focusInList} />
            </div>
            {mapStops.length > 0 && mapStops.length < timetable.length && (
              <p className="route-position-note">위치 확인이 필요한 {timetable.length - mapStops.length}곳은 시간표에만 표시합니다.</p>
            )}
          </section>
          <section className="premium-card route-timetable" aria-labelledby="route-timetable-title">
            <div className="route-panel-heading">
              <div>
                <h2 id="route-timetable-title">{compareMode ? '비교 노선 통합 시간표' : '정류장·운행 시각'}</h2>
                <p>{stopsForResults.length}개 정류장 · {compareMode ? '운행 시각순' : '노선 순서순'}</p>
              </div>
              {!compareMode && selectedRoute && (
                <Link href={getCenterRouteUrl(selectedFC, selectedShift || 'all', selectedRoute)}>정류장 안내</Link>
              )}
            </div>
            {stopsForResults.length > 0 ? (
              <ol className="route-timetable-list">
                {timetable.map((stop) => (
                  <li key={`${stop.fcCode}-${stop.shift}-${stop.route}-${stop.number}`}
                    tabIndex={-1} id={`route-stop-${stop.number}`}
                    className={focusedNumber === stop.number ? 'is-focused' : undefined}>
                    <span className="route-stop-number" style={{ borderColor: stop.color }}>{stop.number}</span>
                    <span className="route-stop-time">{parseTime(stop.Time) === null ? '미확인' : stop.Time}</span>
                    <div>
                      <h3>{stop.Name}</h3>
                      {(compareMode || !selectedShift) && (
                        <p className="route-results-route-name">{compareMode && `${stop.fcName} · `}{stop.shift} · {stop.route}</p>
                      )}
                      {stop.Address && <p>{stop.Address}</p>}
                      {(stop.Remarks || stop.Info) && <p className="stop-guide-note">{stop.Remarks || stop.Info}</p>}
                      {stop.coordinates ? (
                        <button type="button" className="route-focus" aria-pressed={focusedNumber === stop.number}
                          onClick={() => focusOnMap(stop.number)}>지도에서 보기</button>
                      ) : <p>위치 확인 필요</p>}
                    </div>
                  </li>
                ))}
              </ol>
            ) : <p className="route-no-stops">선택한 조건에 등록된 정류장이 없습니다.</p>}
          </section>
        </div>
      ) : null}
      <CoupangBanner />

      {/* Ad Gate / Premium Lock Modal */}
      {showAdModal && (
        <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-slate-900/65 backdrop-blur-md animate-in fade-in duration-300">
          <div className="bg-white w-full max-w-md rounded-[2.5rem] shadow-2xl border border-white overflow-hidden relative group/box">
            {/* Top color bar */}
            <div className="absolute top-0 left-0 w-full h-2.5 bg-gradient-to-r from-indigo-500 via-purple-500 to-indigo-500"></div>
            
            <div className="p-8 sm:p-10 text-center">
              {/* Premium Lock Icon */}
              <div className="w-20 h-20 bg-indigo-50 rounded-full flex items-center justify-center mx-auto mb-6">
                <span className="text-4xl animate-pulse">🔒</span>
              </div>
              
              <h3 className="font-black text-slate-900 text-2xl mb-4 tracking-tight leading-snug">
                여러 노선 비교하기
              </h3>
              
              <p className="text-slate-500 text-sm font-medium leading-relaxed break-keep mb-8">
                광고를 시청하거나 제휴 링크를 열면 여러 노선을 비교하는 기능을 <strong>1시간 동안</strong> 이용할 수 있습니다.
              </p>

              <div className="space-y-3">
                {/* 1. 앱 전용 보상형 광고 시청 버튼 */}
                {typeof window !== 'undefined' && window.ReactNativeWebView ? (
                  <button
                    onClick={handleAppAdRequest}
                    className="w-full py-4 bg-gradient-to-r from-indigo-600 to-purple-600 hover:opacity-95 text-white text-sm font-black rounded-2xl shadow-md transition-all flex items-center justify-center gap-2 cursor-pointer"
                  >
                    📺 동영상 광고 보고 1시간 이용
                  </button>
                ) : (
                  /* 2. 일반 웹 브라우저 접속 시 쿠팡 미션 버튼 */
                  <button
                    onClick={handleCoupangMissionClick}
                    className="w-full py-4 bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 text-white text-sm font-black rounded-2xl shadow-md transition-all flex items-center justify-center gap-2 cursor-pointer"
                  >
                    🍿 제휴 링크 열고 1시간 이용
                  </button>
                )}

                {/* 앱일지라도 쿠팡 미션 대체 선택지를 서브로 제공 */}
                {typeof window !== 'undefined' && window.ReactNativeWebView && (
                  <button
                    onClick={handleCoupangMissionClick}
                    className="w-full py-3.5 bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-700 text-xs font-bold rounded-2xl transition-all flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    🚀 제휴 링크로 잠금 해제
                  </button>
                )}

                <button
                  onClick={() => setShowAdModal(false)}
                  className="w-full py-3 text-slate-400 hover:text-slate-600 text-xs font-black transition-all cursor-pointer"
                >
                  닫기
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
