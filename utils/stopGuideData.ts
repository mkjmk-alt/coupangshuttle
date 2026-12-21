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
  sourceDeparture?: string;
  shift: string;
  route: string;
  routeIndex: number;
  fcCode: string;
  fcName: string;
}

export const ALL_SHIFTS = '__all_shifts__';
export const ALL_ROUTES = '__all_routes__';

// A stale link must never silently open a different shift's first bus.
export function readMapSelection(params: URLSearchParams, cards: Record<string, {
  shifts?: Record<string, Record<string, unknown>>;
}>) {
  const center = params.get('center');
  const shift = params.get('shift');
  const requested = params.get('route');
  if (!center || !shift || !requested || !Object.hasOwn(cards, center)) return null;
  const shifts = cards[center].shifts;
  const all = shift === 'all';
  if (!shifts || (!all && !Object.hasOwn(shifts, shift))) return null;
  const routes = all
    ? [...new Set(Object.values(shifts).flatMap(group => Object.keys(group)))]
    : Object.keys(shifts[shift]);
  const route = resolveRouteName(routes, requested);
  return route && routes.includes(route) ? { center, shift: all ? '' : shift, route } : null;
}

export function getLocationWarning(stop: { Remarks?: string; Info?: string }) {
  const note = (stop.Remarks || stop.Info || '').trim();
  return note.startsWith('위치 확인 필요') ? note : '';
}

export function getTimetableNotice(stops: { route?: string; Remarks?: string; Info?: string; timeNeedsCheck?: boolean; sourceDeparture?: string }[]) {
  const notices = new Set<string>();
  if (stops.some(stop => stop.sourceDeparture)) {
    notices.add('하차 시각이 모두 1분 간격으로 등록돼 있습니다. 센터 출발 원문은 참고용이며 실제 퇴근 시각은 센터 공지에서 확인해 주세요.');
  } else if (stops.some(stop => stop.timeNeedsCheck)) {
    notices.add('미확인으로 표시된 퇴근 시각은 센터 공지에서 확인해 주세요.');
  }
  for (const stop of stops) {
    const note = stop.Remarks || stop.Info || '';
    if (getLocationWarning(stop)) notices.add('하차 위치 확인 필요 · 실제 하차 지점은 센터 공지에서 확인해 주세요.');
    if (note.startsWith('운행 확인 필요')) notices.add('운행 확인 필요 · 시각과 위치가 불완전합니다.');
    if (/운행\s*예정/.test(stop.route || '') || note.startsWith('운행 예정')) {
      notices.add('운행 예정 노선의 지도 위치는 참고용입니다. 운행 시작일과 승차 지점을 센터 공지에서 확인해 주세요.');
    }
  }
  if (notices.size) return [...notices].join(' ');
  return stops.some(stop => (stop.Remarks || stop.Info || '').includes('참고 위치'))
    ? '일부 정류장은 참고 위치입니다. 정류장 사진과 센터 공지에서 실제 탑승 지점을 확인해 주세요.' : '';
}

function shiftPriority(shift: string) {
  if (/퇴근\s*(?:편도|만\s*운행|노선|-센터환승)/.test(shift)) return 4;
  if (shift.startsWith('주간조')) return 1;
  if (shift.startsWith('오후조')) return 2;
  return 3;
}

export function compareNames(a: string, b: string) {
  return a.localeCompare(b, 'ko-KR', { numeric: true });
}

export function compareShifts(a: string, b: string) {
  return shiftPriority(a) - shiftPriority(b) || compareNames(a, b);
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
  const shiftList = Object.keys(shifts).sort(compareShifts);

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

      passengerStops(shiftName, routeStops, routeName).forEach((stop, index) => {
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
