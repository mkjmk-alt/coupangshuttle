import { resolveRouteName } from '../shared/routeNames.mjs';
import { passengerStops } from '../shared/passengerStops.mjs';

export interface GuideStopRecord {
  Name: string;
  Time: string;
  Address: string;
  Latitude?: string | number;
  Longitude?: string | number;
  Remarks?: string;
  Info?: string;
  [key: string]: unknown;
}

export interface GuideCenterCard {
  center?: {
    name?: string;
  };
  shifts?: Record<string, Record<string, GuideStopRecord[]>>;
}

export type GuideShuttleData = Record<string, GuideCenterCard>;

export interface GuideStop extends GuideStopRecord {
  timeNeedsCheck?: boolean;
  shift: string;
  route: string;
  routeIndex: number;
  fcCode: string;
  fcName: string;
}

export const ALL_SHIFTS = '__all_shifts__';
export const ALL_ROUTES = '__all_routes__';

export function getTimetableNotice(stops: { route?: string; Remarks?: string; Info?: string; timeNeedsCheck?: boolean }[]) {
  const notices = new Set<string>();
  for (const stop of stops) {
    const note = stop.Remarks || stop.Info || '';
    if (stop.timeNeedsCheck) notices.add('1분 간격으로 등록된 퇴근 시각은 센터 공지에서 확인해 주세요.');
    if (note.startsWith('운행 확인 필요')) notices.add('운행 확인 필요 · 시각과 위치가 불완전합니다.');
    if (/운행\s*예정/.test(stop.route || '') || note.startsWith('운행 예정')) {
      notices.add('운행 예정 노선의 지도 위치는 참고용입니다. 운행 시작일과 승차 지점을 센터 공지에서 확인해 주세요.');
    }
  }
  if (notices.size) return [...notices].join(' ');
  return stops.some(stop => (stop.Remarks || stop.Info || '').includes('참고 위치'))
    ? '일부 정류장은 참고 위치입니다. 정류장 사진과 센터 공지에서 실제 탑승 지점을 확인해 주세요.' : '';
}

const SHIFT_PRIORITY: Record<string, number> = {
  주간조: 1,
  오후조: 2,
};

function compareNames(a: string, b: string) {
  return a.localeCompare(b, 'ko-KR', { numeric: true });
}

export function readStopGuideFilters(params: URLSearchParams) {
  const shift = params.get('shift') || '';
  const route = params.get('route') || '';

  // A missing filter in older app links means all when the other filter is valid.
  // A center-only directory link keeps the usual first-shift and first-route defaults.
  return {
    shift: shift === 'all' ? ALL_SHIFTS : shift || (route ? null : ''),
    route: route === 'all' ? ALL_ROUTES : route || (shift ? null : ''),
  };
}

export function resolveStopGuideFilters(
  center: GuideCenterCard | undefined,
  selectedShift: string | null,
  selectedRoute: string | null,
) {
  const shifts = center?.shifts ?? {};
  const shiftList = Object.keys(shifts).sort((a, b) => {
    const byPriority = (SHIFT_PRIORITY[a] ?? 3) - (SHIFT_PRIORITY[b] ?? 3);
    return byPriority || compareNames(a, b);
  });

  const validShift = selectedShift !== null && shiftList.includes(selectedShift);
  const routeNames = [...new Set(Object.values(shifts).flatMap(routes => Object.keys(routes)))];
  const requested = resolveRouteName(validShift ? Object.keys(shifts[selectedShift]) : routeNames, selectedRoute);
  const allShifts = selectedShift === ALL_SHIFTS || (
    selectedShift === null &&
    (requested === ALL_ROUTES || (requested !== null && routeNames.includes(requested)))
  );
  const activeShift = allShifts ? '' : (validShift ? selectedShift : shiftList[0] || '');
  const routeList = activeShift
    ? Object.keys(shifts[activeShift]).sort(compareNames)
    : routeNames.sort(compareNames);

  const allRoutes = selectedRoute === ALL_ROUTES || (
    selectedRoute === null && (validShift || selectedShift === ALL_SHIFTS)
  );
  const validRoute = requested !== null && routeList.includes(requested);
  const activeRoute = allRoutes ? '' : (validRoute ? requested : routeList[0] || '');
  const unavailable = Boolean(center && (
    (selectedShift && !allShifts && !validShift) || (selectedRoute && !allRoutes && !validRoute)
  ));

  return {
    unavailable,
    shiftList,
    routeList,
    activeShift,
    activeRoute,
    shiftOption: allShifts ? ALL_SHIFTS : activeShift,
    routeOption: allRoutes ? ALL_ROUTES : activeRoute,
  };
}

export function getGuideStops(
  data: GuideShuttleData | null | undefined,
  selectedFC: string,
  selectedShift: string,
  selectedRoute: string,
): GuideStop[] {
  if (!data || !selectedFC) return [];

  const card = data[selectedFC];
  if (!card?.shifts) return [];

  const stops: GuideStop[] = [];
  const fcName = card.center?.name || selectedFC;

  Object.entries(card.shifts).forEach(([shiftName, routes]) => {
    if (selectedShift && shiftName !== selectedShift) return;

    Object.entries(routes).forEach(([routeName, routeStops]) => {
      if (selectedRoute && routeName !== selectedRoute) return;

      passengerStops(shiftName, routeStops).forEach((stop, index) => {
        stops.push({
          ...stop,
          shift: shiftName,
          route: routeName,
          routeIndex: index + 1,
          fcCode: selectedFC,
          fcName,
        });
      });
    });
  });

  return stops;
}

export function filterGuideStops(stops: GuideStop[], query: string): GuideStop[] {
  const normalizedQuery = query.normalize('NFKC').trim().toLowerCase();
  if (!normalizedQuery) return stops;
  const terms = normalizedQuery.split(/\s+/);

  return stops.filter((stop) => {
    const searchableText = [stop.Name, stop.Address, stop.Remarks, stop.Info, stop.shift, stop.route]
      .filter(Boolean)
      .join(' ')
      .normalize('NFKC').toLowerCase().replace(/\s+/g, '');

    return terms.every((term) => searchableText.includes(term));
  });
}
