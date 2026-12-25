import { distanceKm, returnTimeIssue } from '../shared/passengerStops.mjs';
export { distanceKm };

export type RawStopRecord = Record<string, unknown>;

export interface CenterDataLike {
  code?: unknown;
  center?: {
    name?: unknown;
    address?: unknown;
  };
  shifts?: Record<string, Record<string, RawStopRecord[]>>;
}

export type DataFreshnessStatus = 'current' | 'stale' | 'unknown';

export interface DataFreshness {
  status: DataFreshnessStatus;
  reviewedAt: string;
  ageDays: number | null;
  label: string;
}

export type QualityWarningCode =
  | 'missing-center-address'
  | 'missing-name'
  | 'missing-address'
  | 'placeholder'
  | 'invalid-coordinate'
  | 'invalid-time'
  | 'unverified-return-time'
  | 'time-order';

export interface QualityWarning {
  code: QualityWarningCode;
  message: string;
  shift?: string;
  route?: string;
  stopIndex?: number;
}

export interface CenterSummary {
  code: string;
  name: string;
  address: string;
  shiftCount: number;
  routeCount: number;
  stopCount: number;
  warningCount: number;
  freshness: DataFreshness;
}

const PLACEHOLDER_VALUES = new Set(['none', 'null', 'undefined', '미정', '정보 없음']);

function textValue(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function parseDate(value: string): Date | null {
  const trimmed = value.trim();
  if (!trimmed) return null;

  const normalized = trimmed.includes('T')
    ? trimmed
    : trimmed.replace(' ', 'T');
  const iso = /(?:Z|[+-]\d{2}:?\d{2})$/.test(normalized)
    ? normalized
    : `${normalized}+09:00`;
  const parsed = new Date(iso);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function daysBetween(later: Date, earlier: Date): number {
  return Math.max(0, Math.floor((later.getTime() - earlier.getTime()) / 86_400_000));
}

export function parseTime(value: unknown): number | null {
  const match = textValue(value).match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) return null;
  return hours * 60 + minutes;
}

function isPlaceholder(value: unknown): boolean {
  return PLACEHOLDER_VALUES.has(textValue(value).toLocaleLowerCase('ko-KR'));
}

export function hasAddress(value: unknown) {
  const address = textValue(value);
  return !!address && !isPlaceholder(address) && !/^address not available$/i.test(address);
}

// Only a late-evening departure followed by an early-morning stop is a midnight crossing.
function elapsedMinutes(first: number, second: number) {
  return second - first + (first >= 18 * 60 && second < 6 * 60 ? 1440 : 0);
}

type TimedStop = { Name?: unknown; Time?: unknown };

// The editor can correct an address on a route with a pre-existing unknown time.
// It may not introduce an invalid time or a newly reversed pair.
export function findNewTimingIssue(stops: TimedStop[], previous: TimedStop[]) {
  const unchanged = (i: number) => !!previous[i] && stops[i].Name === previous[i].Name
    && stops[i].Time === previous[i].Time;
  for (let index = 0; index < stops.length; index++) {
    const time = parseTime(stops[index].Time);
    if (time === null) {
      if (!unchanged(index)) return { index, reason: 'time' };
      continue;
    }
    const before = parseTime(stops[index - 1]?.Time);
    if (before !== null && elapsedMinutes(before, time) < 0 && !(unchanged(index - 1) && unchanged(index))) {
      return { index, reason: 'time-order' };
    }
  }
  return null;
}

function parseCoordinate(value: unknown, limit: number): number | null {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(trimmed)) return null;
    value = Number(trimmed);
  }
  return typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= limit ? value : null;
}

export function getStopCoordinates(latitudeValue: unknown, longitudeValue: unknown) {
  const latitude = parseCoordinate(latitudeValue, 90);
  const longitude = parseCoordinate(longitudeValue, 180);
  // Keep the domestic service area broad enough to include offshore islands.
  if (latitude === null || longitude === null) return null;
  if (latitude < 33 || latitude > 39 || longitude < 124 || longitude > 132) return null;
  return { latitude, longitude };
}

export function getStopMapLinks(stop: { Name: string; Latitude?: unknown; Longitude?: unknown }) {
  const point = getStopCoordinates(stop.Latitude, stop.Longitude);
  if (!point) return null;
  const coordinates = `${point.latitude},${point.longitude}`;
  return {
    kakao: `https://map.kakao.com/link/map/${encodeURIComponent(stop.Name)},${coordinates}`,
    naver: `https://map.naver.com/v5/search/${coordinates}`,
  };
}

export type StopIssue = 'missing' | 'invalid' | 'time' | 'time-order' | 'link' | 'address';

interface ReviewStop {
  Address?: string;
  Latitude: string;
  Longitude: string;
  Time: string;
  'Kakao Map'?: string;
  'Naver Map'?: string;
}

// Compare the stored destination, ignoring name encoding and trailing zeroes.
export function storedMapPoint(url: string | undefined) {
  if (!url) return null;
  const match = /[\/,]([^,/?#]+),([^,/?#]+)(?:[?#].*)?$/.exec(url);
  if (!match) return null;
  const latitude = parseCoordinate(match[1], 90);
  const longitude = parseCoordinate(match[2], 180);
  return latitude === null || longitude === null ? null : { latitude, longitude };
}

export function getSpeedInfo(previous: ReviewStop, stop: ReviewStop) {
  const first = parseTime(previous.Time);
  const second = parseTime(stop.Time);
  if (first === null || second === null) return null;
  const timeDiff = elapsedMinutes(first, second);
  // Preserve the order warning even when we cannot calculate a distance.
  if (timeDiff < 0) return { timeDiff, dist: 0, speed: 0 };
  const a = getStopCoordinates(previous.Latitude, previous.Longitude);
  const b = getStopCoordinates(stop.Latitude, stop.Longitude);
  if (!a || !b) return null;
  const dist = distanceKm(a, b);
  return { timeDiff, dist, speed: timeDiff === 0 ? 999 : (dist / timeDiff) * 60 };
}

// A sequence of placeholders can still have two stops too close together.
// Keep the editor's list and the per-stop skip keys on the same classification.
export function reviewLeg(
  info: NonNullable<ReturnType<typeof getSpeedInfo>>,
  speedLimit: number,
  distanceMeters: number,
  unconfirmedReturn: boolean,
): 'TIME' | 'DISTANCE' | 'SPEED' | null {
  if (info.timeDiff < 0 || (!unconfirmedReturn && info.speed > 900)) return 'TIME';
  // Valid, identical pins deserve inspection too. Missing coordinates return
  // null from getSpeedInfo. A zero distance threshold disables this check.
  if (distanceMeters > 0 && info.dist <= distanceMeters / 1000) return 'DISTANCE';
  if (!unconfirmedReturn && info.speed > speedLimit) return 'SPEED';
  return null;
}

export function getStopIssues(stop: ReviewStop, previous?: ReviewStop): StopIssue[] {
  const issues: StopIssue[] = [];
  const time = parseTime(stop.Time);
  const before = parseTime(previous?.Time);
  if (time === null) issues.push('time');
  else if (before !== null && elapsedMinutes(before, time) < 0) issues.push('time-order');
  const point = getStopCoordinates(stop.Latitude, stop.Longitude);
  if (!textValue(stop.Latitude) || !textValue(stop.Longitude)) {
    issues.push('missing');
  } else if (!point) {
    issues.push('invalid');
  } else if ([stop['Kakao Map'], stop['Naver Map']].some(url => {
    if (!url) return false;
    const stored = storedMapPoint(url);
    return !stored || stored.latitude !== point.latitude || stored.longitude !== point.longitude;
  })) {
    issues.push('link');
  }
  if (!hasAddress(stop.Address)) issues.push('address');
  return issues;
}

export function withStopMapLinks<T extends { Name: string; Latitude: string; Longitude: string }>(stop: T) {
  const links = getStopMapLinks(stop);
  return { ...stop, 'Kakao Map': links?.kakao ?? '', 'Naver Map': links?.naver ?? '' };
}

export function readCoordinatePair(text: string) {
  const parts = text.trim().split(/\s*,\s*|\s+/);
  if (parts.length !== 2) return null;
  return getStopCoordinates(parts[0], parts[1]);
}

export function getDataFreshness(
  reviewedAt: string,
  now = new Date(),
  maxAgeDays = 30,
): DataFreshness {
  const reviewedDate = parseDate(reviewedAt);
  if (!reviewedDate) {
    return {
      status: 'unknown',
      reviewedAt,
      ageDays: null,
      label: '원본 조회 시작 시각을 알 수 없습니다. 탑승 전 센터 공지를 확인해 주세요.',
    };
  }

  const ageDays = daysBetween(now, reviewedDate);
  if (ageDays > maxAgeDays) {
    return {
      status: 'stale',
      reviewedAt,
      ageDays,
      label: `원본 조회를 시작한 지 ${ageDays}일이 지나 재확인이 필요합니다.`,
    };
  }

  return {
    status: 'current',
    reviewedAt,
    ageDays,
    label: '최근 조회한 자료입니다. 탑승 전 공식 공지를 확인해 주세요.',
  };
}

export function collectQualityWarnings(data: CenterDataLike): QualityWarning[] {
  const warnings: QualityWarning[] = [];
  if (data.center && !hasAddress(data.center.address)) {
    warnings.push({ code: 'missing-center-address', message: '센터 대표 주소가 등록되지 않았습니다.' });
  }

  for (const [shift, routes] of Object.entries(data.shifts ?? {})) {
    for (const [route, stops] of Object.entries(routes ?? {})) {
      let previousTime: number | null = null;
      const returnIssue = returnTimeIssue(shift, stops, route);

      stops.forEach((stop, index) => {
        const name = textValue(stop.Name);
        const address = textValue(stop.Address);

        if (!name) {
          warnings.push({ code: 'missing-name', message: '정류장명이 비어 있습니다.', shift, route, stopIndex: index });
        } else if (isPlaceholder(name)) {
          warnings.push({ code: 'placeholder', message: '정류장명에 placeholder가 남아 있습니다.', shift, route, stopIndex: index });
        }

        if (!address) {
          warnings.push({ code: 'missing-address', message: '주소가 비어 있습니다.', shift, route, stopIndex: index });
        } else if (isPlaceholder(address)) {
          warnings.push({ code: 'placeholder', message: '주소에 placeholder가 남아 있습니다.', shift, route, stopIndex: index });
        }

        if (!getStopCoordinates(stop.Latitude, stop.Longitude)) {
          warnings.push({ code: 'invalid-coordinate', message: '위도 또는 경도가 유효하지 않습니다.', shift, route, stopIndex: index });
        }

        const time = parseTime(stop.Time);
        if (time === null) {
          warnings.push({ code: 'invalid-time', message: '운행 시각을 확인해 주세요.', shift, route, stopIndex: index });
        } else if (returnIssue) {
          warnings.push({
            code: 'unverified-return-time', shift, route, stopIndex: index,
            message: {
              'all-midnight': '모든 정류장이 00:00입니다. 퇴근 시각을 확인해 주세요.',
              'minute-sequence': '1분 간격으로 등록된 퇴근 시각을 확인해 주세요.',
              'distant-sequence': '1분 간격으로 등록된 노선에 20km 이상 떨어진 구간이 있습니다. 퇴근 시각을 확인해 주세요.',
            }[returnIssue],
          });
        } else if (previousTime !== null && elapsedMinutes(previousTime, time) < 0) {
          warnings.push({ code: 'time-order', message: '같은 노선의 시간이 앞 정류장보다 빠릅니다.', shift, route, stopIndex: index });
        }
        if (time !== null) previousTime = time;
      });
    }
  }

  return warnings;
}

export function summarizeCenter(
  data: CenterDataLike,
  reviewedAt: string,
  now = new Date(),
): CenterSummary {
  const shifts = data.shifts ?? {};
  const routes = Object.values(shifts).flatMap((shiftRoutes) => Object.values(shiftRoutes ?? {}));
  const warnings = collectQualityWarnings(data);

  return {
    code: textValue(data.code),
    name: textValue(data.center?.name) || textValue(data.code) || '이름 없는 센터',
    address: textValue(data.center?.address),
    shiftCount: Object.keys(shifts).length,
    routeCount: routes.length,
    stopCount: routes.reduce((total, stops) => total + stops.length, 0),
    warningCount: warnings.length,
    freshness: getDataFreshness(reviewedAt, now),
  };
}
