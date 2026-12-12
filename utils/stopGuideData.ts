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
  shift: string;
  route: string;
  routeIndex: number;
  fcCode: string;
  fcName: string;
}

export const ALL_SHIFTS = '__all_shifts__';
export const ALL_ROUTES = '__all_routes__';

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
  const allShifts = selectedShift === ALL_SHIFTS || (
    selectedShift === null &&
    (selectedRoute === ALL_ROUTES || (
      selectedRoute !== null &&
      Object.values(shifts).some((routes) => Object.hasOwn(routes, selectedRoute))
    ))
  );
  const activeShift = allShifts ? '' : (validShift ? selectedShift : shiftList[0] || '');
  const routeList = activeShift
    ? Object.keys(shifts[activeShift]).sort(compareNames)
    : [...new Set(Object.values(shifts).flatMap((routes) => Object.keys(routes)))].sort(compareNames);

  const allRoutes = selectedRoute === ALL_ROUTES || (
    selectedRoute === null && (validShift || selectedShift === ALL_SHIFTS)
  );
  const validRoute = selectedRoute !== null && routeList.includes(selectedRoute);
  const activeRoute = allRoutes ? '' : (validRoute ? selectedRoute : routeList[0] || '');

  return {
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

      routeStops.forEach((stop, index) => {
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
