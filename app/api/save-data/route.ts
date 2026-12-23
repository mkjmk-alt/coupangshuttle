import { deploymentStatus, encodeBase64, validRequestId } from '@/utils/editorDeployment';
import { editorBackend } from '@/utils/siteMigration';
import { secretsMatch } from '@/utils/editorKey';
import { routeChanges } from '@/utils/timetableChanges';
import { NextResponse } from 'next/server';
import { distanceKm, findNewTimingIssue, getStopCoordinates, getStopMapLinks } from '@/utils/dataSummary';

export const runtime = 'edge';
export const dynamic = 'force-dynamic';

const OWNER = 'mkjmk-alt';
const REPO = 'coupangshuttle';
const DATA_PATH = 'public/data/shuttle_data.json';
const BASE_PATH = 'public/data/shuttle_base.json';
const UPDATE_PATH = 'public/data/shuttle_update.json';
const MANUAL_PATH = 'public/data/shuttle_manual.json';
const META_PATH = 'public/data/shuttle_meta.json';
const CHANGELOG_PATH = 'public/data/shuttle_changelog.json';
const MANUAL_QUEUE_DIR = 'manual_queue';
const BRANCH = 'main';
const MAX_PATCHES = 100;
const MAX_STOPS_PER_ROUTE = 1_000;
const MAX_CHANGE_LOG_ENTRIES = 100;

type JsonObject = Record<string, unknown>;
type Stop = JsonObject & {
  Order?: string | number;
  Name?: string;
};

interface CenterData extends JsonObject {
  name?: string;
  address?: string;
  lat?: string | number;
  lng?: string | number;
}

interface FcData extends JsonObject {
  code?: string;
  center?: CenterData;
  shifts?: Record<string, Record<string, Stop[]>>;
}

type ShuttleData = Record<string, FcData>;

interface ShuttleMetadata extends JsonObject {
  lastUpdated?: string | null;
  lastAutoDeploy?: string | null;
  lastManualChange?: string | null;
}

interface ChangeStats extends JsonObject {
  centersAdded: number;
  centersRemoved: number;
  centersChanged: number;
  routesAdded: number;
  routesRemoved: number;
  routesChanged: number;
  stopsAdded: number;
  stopsRemoved: number;
  stopsChanged: number;
}

interface AffectedRoute extends JsonObject {
  fc: string;
  shift: string;
  route: string;
  change: 'added' | 'removed' | 'changed';
}

interface StopChange extends JsonObject {
  fc: string;
  shift: string;
  route: string;
  change: 'added' | 'removed' | 'changed';
  changedFields: string[];
  before: Stop | null;
  after: Stop | null;
}

interface ChangeLogEntry extends JsonObject {
  id: string;
  timestamp: string;
  source: 'automatic' | 'manual';
  action: 'auto_deploy' | 'manual_save' | 'manual_merge';
  summary: string;
  stats: ChangeStats;
  affectedCenters: string[];
  affectedRoutes: AffectedRoute[];
  stopChanges?: StopChange[];
}

interface ChangeLogFile extends JsonObject {
  entries: ChangeLogEntry[];
}

interface RoutePatch {
  fc: string;
  shift: string;
  route: string;
  previousStops: Stop[];
  stops: Stop[];
}

function isObject(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isStop(value: unknown): value is Stop {
  if (!isObject(value)) return false;
  return (
    typeof value['Center (EN)'] === 'string' &&
    typeof value.Shift === 'string' &&
    typeof value['Route Name'] === 'string' &&
    typeof value.Order === 'number' &&
    Number.isInteger(value.Order) &&
    value.Order > 0 &&
    typeof value.Type === 'string' &&
    typeof value.Time === 'string' &&
    typeof value.Name === 'string' &&
    typeof value.Address === 'string' &&
    typeof value.Latitude === 'string' &&
    Number.isFinite(Number(value.Latitude)) &&
    typeof value.Longitude === 'string' &&
    Number.isFinite(Number(value.Longitude))
  );
}

function parseRoutePatches(value: unknown): RoutePatch[] | null {
  if (!Array.isArray(value) || value.length === 0 || value.length > MAX_PATCHES) {
    return null;
  }

  const patches: RoutePatch[] = [];
  const seen = new Set<string>();
  for (const item of value) {
    if (!isObject(item)) return null;

    const { fc, shift, route, previousStops, stops } = item;
    if (
      typeof fc !== 'string' ||
      typeof shift !== 'string' ||
      typeof route !== 'string' ||
      !fc.trim() ||
      !shift.trim() ||
      !route.trim() ||
      fc.length > 100 ||
      shift.length > 100 ||
      route.length > 200 ||
      !Array.isArray(previousStops) ||
      previousStops.length > MAX_STOPS_PER_ROUTE ||
      !previousStops.every(isStop) ||
      !Array.isArray(stops) ||
      stops.length > MAX_STOPS_PER_ROUTE ||
      !stops.every(isStop) ||
      findNewTimingIssue(stops, previousStops)
    ) {
      return null;
    }

    if (
      ![previousStops, stops].every((routeStops) =>
        routeStops.every((stop, index) =>
          stop['Center (EN)'] === fc &&
          stop.Shift === shift &&
          stop['Route Name'] === route &&
          stop.Order === index + 1,
        ),
      )
    ) {
      return null;
    }

    const key = JSON.stringify([fc, shift, route]);
    if (seen.has(key)) return null;
    seen.add(key);
    patches.push({ fc, shift, route, previousStops, stops });
  }

  return patches;
}

function jsonEquals(left: unknown, right: unknown): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}

function getStopKey(stop: Stop): string {
  return `${String(stop.Order ?? '')}_${stop.Name ?? ''}`;
}

const locationFields = ['Latitude', 'Longitude', 'Address'];
const dependentFields = new Set([...locationFields, 'Naver Map', 'Kakao Map', 'Distance (km)', 'Remarks']);

// Keep this reconciliation consistent with scripts/shuttle_merger.py.
function mergeStops(base: Stop[], update: Stop[], manual?: Stop[]) {
  if (!manual) return update;
  if (jsonEquals(update, base)) return manual;
  const byKey = (stops: Stop[]) => new Map(stops.map(stop => [getStopKey(stop), stop]));
  const original = byKey(base);
  const edits = byKey(manual);
  const combined = update.map(stop => {
    const key = getStopKey(stop);
    const before = original.get(key);
    const edit = edits.get(key);
    if (!before || !edit) return stop;
    const moved = locationFields.some(field => before[field] !== stop[field]);
    const merged: Stop = { ...stop };
    for (const [field, value] of Object.entries(edit)) {
      if (moved && dependentFields.has(field)) continue;
      if (before[field] === stop[field] && before[field] !== value) merged[field] = value;
    }
    return merged;
  });
  const schedule = (stops: Stop[]) => stops.map(stop => [getStopKey(stop), stop.Time]);
  if (!jsonEquals(schedule(base), schedule(update))) {
    const merged = byKey(combined);
    const splitEdit = base.some(stop => {
      const key = getStopKey(stop);
      const edit = edits.get(key);
      return edit && edit.Time !== stop.Time && merged.get(key)?.Time !== edit.Time;
    });
    if (splitEdit || findNewTimingIssue(combined, update)) {
      return combined.map((stop, i) => ({ ...stop, Time: update[i].Time }));
    }
  }
  return combined;
}

// Only the final pair of adjacent points determines a segment. Other stop
// fields (notably the operator's passenger notices) are retained verbatim.
function refreshRoute(stops: Stop[]): Stop[] {
  if (!stops.some(s => 'Distance (km)' in s || 'Kakao Map' in s || 'Naver Map' in s)) return stops;
  return stops.map((source, index) => {
    const stop = { ...source };
    const point = getStopCoordinates(stop.Latitude, stop.Longitude);
    const links = getStopMapLinks({ Name: stop.Name ?? '', Latitude: stop.Latitude, Longitude: stop.Longitude });
    stop['Naver Map'] = links?.naver ?? '';
    stop['Kakao Map'] = links?.kakao ?? '';
    if (!point && (stop.Latitude || stop.Longitude)) {
      stop.Latitude = stop.Longitude = '';
      stop.Remarks ||= '좌표 없음';
    }
    const previous = stops[index - 1];
    const before = previous && getStopCoordinates(previous.Latitude, previous.Longitude);
    const km = before && point ? distanceKm(before, point) : 0;
    const value = Math.round(km * 100) / 100;
    if (stop['Distance (km)'] !== value) {
      if (typeof stop.Remarks === 'string') {
        stop.Remarks = stop.Remarks.replace(
          /(?:^|, )(?:전 정류장\(.*?\)과 간격 너무 멂 \([\d.]+km\)|현실 불가능한 속도 \(시속 \d+km\/h 예상\)|동일 시간대 위치 차이 \([\d.]+km\)|시간 데이터 역행 \([^)]*\))/g,
          '',
        ).replace(/^(?:, )+|(?:, )+$/g, '');
      }
      stop['Distance (km)'] = value;
    }
    return stop;
  });
}

function completeUpdate(base: ShuttleData, current: ShuttleData, update: ShuttleData) {
  const known = [...Object.keys(base), ...Object.keys(current)];
  if (known.some(code => !Object.hasOwn(update, code))) return false;
  return Object.entries(update).every(([code, fc]) => fc?.code === code
    && isObject(fc.shifts) && Object.keys(fc.shifts).length > 0
    && Object.values(fc.shifts).every(routes => isObject(routes) && Object.keys(routes).length > 0
      && Object.values(routes).every(stops => Array.isArray(stops) && stops.length > 0
        && stops.every(s => typeof s?.Name === 'string' && s.Name.trim()))));
}

function mergeData(base: ShuttleData, update: ShuttleData, manual: ShuttleData, current: ShuttleData): ShuttleData {
  const mergedData: ShuttleData = {};

  for (const [fc, updateFc] of Object.entries(update)) {
    const baseFc = base[fc] ?? {};
    const manualFc = manual[fc] ?? {};
    const updateCenter = updateFc.center ?? {};
    const baseCenter = baseFc.center ?? {};
    const manualCenter = manualFc.center ?? {};
    const activeCenter = current[fc]?.center ?? manualCenter;
    const finalCenter = Object.keys(manualCenter).length && Object.keys(activeCenter).length
      && jsonEquals(updateCenter, baseCenter) ? activeCenter : updateCenter;

    const finalShifts: Record<string, Record<string, Stop[]>> = {};
    const updateShifts = updateFc.shifts ?? {};
    const baseShifts = baseFc.shifts ?? {};
    const manualShifts = manualFc.shifts ?? {};

    for (const [shift, updateRoutes] of Object.entries(updateShifts)) {
      const finalRoutes: Record<string, Stop[]> = {};
      for (const [route, updateStops] of Object.entries(updateRoutes)) {
        const baseStops = baseShifts[shift]?.[route] ?? [];
        const previousEdit = manualShifts[shift]?.[route];
        const manualStops = previousEdit && (current[fc]?.shifts?.[shift]?.[route] ?? previousEdit);
        finalRoutes[route] = refreshRoute(mergeStops(baseStops, updateStops, manualStops));
      }
      finalShifts[shift] = finalRoutes;
    }

    mergedData[fc] = {
      code: fc,
      center: structuredClone(finalCenter),
      shifts: finalShifts,
    };
  }

  return mergedData;
}

function emptyChangeStats(): ChangeStats {
  return {
    centersAdded: 0,
    centersRemoved: 0,
    centersChanged: 0,
    routesAdded: 0,
    routesRemoved: 0,
    routesChanged: 0,
    stopsAdded: 0,
    stopsRemoved: 0,
    stopsChanged: 0,
  };
}

function countStopChanges(beforeStops: Stop[], afterStops: Stop[], stats: ChangeStats) {
  const beforeByKey = new Map(beforeStops.map((stop) => [getStopKey(stop), stop]));
  const afterByKey = new Map(afterStops.map((stop) => [getStopKey(stop), stop]));
  const stopKeys = new Set([...beforeByKey.keys(), ...afterByKey.keys()]);

  for (const key of stopKeys) {
    const beforeStop = beforeByKey.get(key);
    const afterStop = afterByKey.get(key);
    if (!beforeStop && afterStop) {
      stats.stopsAdded += 1;
    } else if (beforeStop && !afterStop) {
      stats.stopsRemoved += 1;
    } else if (!jsonEquals(beforeStop, afterStop)) {
      stats.stopsChanged += 1;
    }
  }
}

function summarizeChangeStats(stats: ChangeStats): string {
  const centerCount = stats.centersAdded + stats.centersRemoved + stats.centersChanged;
  const routeCount = stats.routesAdded + stats.routesRemoved + stats.routesChanged;
  const stopCount = stats.stopsAdded + stats.stopsRemoved + stats.stopsChanged;
  const summaryParts: string[] = [];
  if (centerCount > 0) summaryParts.push(`센터 ${centerCount}개`);
  if (routeCount > 0) summaryParts.push(`노선 ${routeCount}개`);
  if (stopCount > 0) summaryParts.push(`정류장 ${stopCount}개`);
  return summaryParts.length > 0
    ? `${summaryParts.join(' · ')} 변경`
    : '데이터 변경 없음';
}

function summarizeDataChanges(before: ShuttleData, after: ShuttleData) {
  const stats = emptyChangeStats();
  const details: ReturnType<typeof routeChanges> = { timeChanges: [], boardingChanges: [] };
  const truncated = { timeChanges: false, boardingChanges: false };
  let detailBudget = 160 * 1024;
  const encoder = new TextEncoder();
  function appendDetails<T>(key: keyof typeof details, target: T[], rows: T[]) {
    for (const row of rows) {
      const size = encoder.encode(JSON.stringify({ entries: [{ [key]: [row] }] }, null, 2)).length;
      if (target.length >= 500 || size > detailBudget) {
        truncated[key] = true;
        break;
      }
      target.push(row);
      detailBudget -= size;
    }
  }
  const affectedCenters = new Set<string>();
  const affectedRoutes: AffectedRoute[] = [];
  const centerCodes = new Set([...Object.keys(before), ...Object.keys(after)]);

  for (const fc of centerCodes) {
    const beforeFc = before[fc];
    const afterFc = after[fc];
    if (!beforeFc && afterFc) {
      stats.centersAdded += 1;
      affectedCenters.add(fc);
    } else if (beforeFc && !afterFc) {
      stats.centersRemoved += 1;
      affectedCenters.add(fc);
    } else if (!jsonEquals(beforeFc?.center ?? {}, afterFc?.center ?? {})) {
      stats.centersChanged += 1;
      affectedCenters.add(fc);
    }

    const beforeShifts = beforeFc?.shifts ?? {};
    const afterShifts = afterFc?.shifts ?? {};
    const shifts = new Set([...Object.keys(beforeShifts), ...Object.keys(afterShifts)]);

    for (const shift of shifts) {
      const beforeRoutes = beforeShifts[shift] ?? {};
      const afterRoutes = afterShifts[shift] ?? {};
      const routeNames = new Set([...Object.keys(beforeRoutes), ...Object.keys(afterRoutes)]);

      for (const route of routeNames) {
        const beforeStops = beforeRoutes[route];
        const afterStops = afterRoutes[route];
        let change: AffectedRoute['change'] | null = null;

        if (!beforeStops && afterStops) {
          stats.routesAdded += 1;
          change = 'added';
        } else if (beforeStops && !afterStops) {
          stats.routesRemoved += 1;
          change = 'removed';
        } else if (!jsonEquals(beforeStops, afterStops)) {
          stats.routesChanged += 1;
          change = 'changed';
        }

        if (change) {
          if (beforeStops && afterStops && !(truncated.timeChanges && truncated.boardingChanges)) {
            const changes = routeChanges(fc, shift, route, beforeStops, afterStops);
            if (!truncated.timeChanges) appendDetails('timeChanges', details.timeChanges, changes.timeChanges);
            if (!truncated.boardingChanges) appendDetails('boardingChanges', details.boardingChanges, changes.boardingChanges);
          }
          affectedCenters.add(fc);
          if (affectedRoutes.length < 100) {
            affectedRoutes.push({ fc, shift, route, change });
          }
          countStopChanges(beforeStops ?? [], afterStops ?? [], stats);
        }
      }
    }
  }

  return {
    stats,
    affectedCenters: [...affectedCenters].sort(),
    affectedRoutes,
    ...details,
    timeChangesTruncated: truncated.timeChanges,
    boardingChangesTruncated: truncated.boardingChanges,
    summary: summarizeChangeStats(stats),
  };
}

function buildChangeLogEntry(
  source: ChangeLogEntry['source'],
  action: ChangeLogEntry['action'],
  timestamp: string,
  before: ShuttleData,
  after: ShuttleData,
  stopChanges: StopChange[] = [],
): ChangeLogEntry {
  const changes = summarizeDataChanges(before, after);
  if (stopChanges.length > 0) {
    changes.stats.stopsAdded = stopChanges.filter(({ change }) => change === 'added').length;
    changes.stats.stopsRemoved = stopChanges.filter(({ change }) => change === 'removed').length;
    changes.stats.stopsChanged = stopChanges.filter(({ change }) => change === 'changed').length;
    changes.summary = summarizeChangeStats(changes.stats);
  }
  const entry: ChangeLogEntry = {
    id: crypto.randomUUID(),
    timestamp,
    source,
    action,
    summary: changes.summary,
    stats: changes.stats,
    affectedCenters: changes.affectedCenters,
    affectedRoutes: changes.affectedRoutes,
    timeChanges: changes.timeChanges,
    timeChangesTruncated: changes.timeChangesTruncated,
    boardingChanges: changes.boardingChanges,
    boardingChangesTruncated: changes.boardingChangesTruncated,
  };
  if (stopChanges.length > 0) {
    entry.stopChanges = stopChanges;
  }
  return entry;
}

function kstTimestamp(): string {
  const formatter = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Seoul',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  return formatter.format(new Date()).replace('T', ' ');
}

function githubHeaders(token: string): Record<string, string> {
  return {
    Authorization: `Bearer ${token}`,
    Accept: 'application/vnd.github+json',
    'Content-Type': 'application/json',
    'X-GitHub-Api-Version': '2022-11-28',
  };
}

async function fetchFile(path: string, token: string, allowMissing = false): Promise<ShuttleData> {
  const response = await fetch(
    `https://api.github.com/repos/${OWNER}/${REPO}/contents/${path}?ref=${BRANCH}`,
    {
      headers: {
        ...githubHeaders(token),
        Accept: 'application/vnd.github.raw+json',
      },
      cache: 'no-store',
    },
  );

  if (allowMissing && response.status === 404) return {};
  if (!response.ok) {
    throw new Error(`GitHub 파일 읽기 실패 (${path}, HTTP ${response.status})`);
  }

  const parsed: unknown = JSON.parse(await response.text());
  if (!isObject(parsed)) {
    throw new Error(`JSON 루트 형식 오류: ${path}`);
  }
  return parsed as ShuttleData;
}

async function getSha(path: string, token: string): Promise<string | undefined> {
  const response = await fetch(
    `https://api.github.com/repos/${OWNER}/${REPO}/contents/${path}?ref=${BRANCH}`,
    { headers: githubHeaders(token), cache: 'no-store' },
  );
  if (response.status === 404) return undefined;
  if (!response.ok) {
    throw new Error(`GitHub SHA 조회 실패 (${path}, HTTP ${response.status})`);
  }

  const payload: unknown = await response.json();
  if (!isObject(payload) || typeof payload.sha !== 'string') {
    throw new Error(`GitHub SHA 응답 형식 오류: ${path}`);
  }
  return payload.sha;
}

async function pushJson(path: string, data: JsonObject, message: string, token: string) {
  const sha = await getSha(path, token);
  const compact = path === DATA_PATH || path === BASE_PATH || path === UPDATE_PATH ||
    path.startsWith(MANUAL_QUEUE_DIR + '/');
  const response = await fetch(
    `https://api.github.com/repos/${OWNER}/${REPO}/contents/${path}`,
    {
      method: 'PUT',
      headers: githubHeaders(token),
      body: JSON.stringify({
        message,
        content: encodeBase64(JSON.stringify(data, null, compact ? 0 : 2) + '\n'),
        sha,
        branch: BRANCH,
      }),
    },
  );

  if (!response.ok) {
    const details = await response.text();
    console.error(`[SaveAPI] GitHub write failed for ${path}:`, details.slice(0, 500));
    throw new Error(`GitHub 파일 쓰기 실패 (${path}, HTTP ${response.status})`);
  }
}

async function fetchMetadata(token: string): Promise<ShuttleMetadata> {
  const response = await fetch(
    `https://api.github.com/repos/${OWNER}/${REPO}/contents/${META_PATH}?ref=${BRANCH}`,
    {
      headers: {
        ...githubHeaders(token),
        Accept: 'application/vnd.github.raw+json',
      },
      cache: 'no-store',
    },
  );

  if (response.status === 404) return {};
  if (!response.ok) {
    throw new Error(`메타데이터 읽기 실패 (HTTP ${response.status})`);
  }

  const parsed: unknown = JSON.parse(await response.text());
  if (!isObject(parsed)) {
    throw new Error('메타데이터 JSON 형식이 올바르지 않습니다.');
  }
  return parsed as ShuttleMetadata;
}

async function fetchChangeLog(token: string): Promise<ChangeLogFile> {
  const response = await fetch(
    `https://api.github.com/repos/${OWNER}/${REPO}/contents/${CHANGELOG_PATH}?ref=${BRANCH}`,
    {
      headers: {
        ...githubHeaders(token),
        Accept: 'application/vnd.github.raw+json',
      },
      cache: 'no-store',
    },
  );

  if (response.status === 404) return { entries: [] };
  if (!response.ok) {
    throw new Error(`변경 로그 읽기 실패 (HTTP ${response.status})`);
  }

  const parsed: unknown = JSON.parse(await response.text());
  if (!isObject(parsed) || !Array.isArray(parsed.entries)) {
    throw new Error('변경 로그 JSON 형식이 올바르지 않습니다.');
  }
  return { entries: parsed.entries as ChangeLogEntry[] };
}

async function pushChangeLog(token: string, entry: ChangeLogEntry) {
  const current = await fetchChangeLog(token);
  const changeLog: ChangeLogFile = {
    entries: [entry, ...current.entries].slice(0, MAX_CHANGE_LOG_ENTRIES),
  };
  await pushJson(
    CHANGELOG_PATH,
    changeLog,
    `Record ${entry.action} change log`,
    token,
  );
}

async function pushMetadata(token: string, timestamp: string): Promise<ShuttleMetadata> {
  const current = await fetchMetadata(token);
  const metadata: ShuttleMetadata = {
    ...current,
    lastUpdated: timestamp,
    lastAutoDeploy:
      current.lastAutoDeploy ?? current.lastUpdated ?? null,
    lastManualChange: timestamp,
  };

  await pushJson(
    META_PATH,
    metadata,
    'Update manual change timestamp',
    token,
  );
  return metadata;
}

export async function GET() {
  return NextResponse.json({ status: 'ok', engine: 'v4.0' });
}

export async function POST(request: Request) {
  const upstream = await editorBackend(request, '/api/save-data');
  if (upstream) return upstream;
  try {
    const editorKey = process.env.EDITOR_KEY;
    const githubToken = process.env.GITHUB_TOKEN;

    if (!editorKey || !githubToken) {
      return NextResponse.json(
        { success: false, message: '서버 환경 변수가 설정되지 않았습니다.' },
        { status: 503 },
      );
    }

    const providedKey = request.headers.get('x-editor-key') ?? '';
    if (!secretsMatch(providedKey, editorKey)) {
      return NextResponse.json(
        { success: false, message: '인증에 실패했습니다.' },
        { status: 401 },
      );
    }

    const raw = await request.text();
    if (raw.length > 600_000 || new TextEncoder().encode(raw).length > 600_000) {
      return NextResponse.json({ success: false, message: '저장 요청이 너무 큽니다. 노선을 나누어 저장해 주세요.' }, { status: 413 });
    }
    const body: unknown = JSON.parse(raw);
    if (!isObject(body) || typeof body.type !== 'string') {
      return NextResponse.json(
        { success: false, message: '잘못된 요청입니다.' },
        { status: 400 },
      );
    }

    if (body.type === 'verify') {
      return NextResponse.json({ success: true });
    }

    if (body.type === 'deployment' || body.type === 'retry') {
      if (!validRequestId(body.id)) {
        return NextResponse.json({ success: false, message: '잘못된 저장 요청 번호입니다.' }, { status: 400 });
      }
      const deployment = await deploymentStatus(body.id, body.type === 'retry', githubHeaders(githubToken));
      return NextResponse.json({ success: true, deployment }, { headers: { 'Cache-Control': 'no-store' } });
    }

    if (body.type === 'manual') {
      const patches = parseRoutePatches(body.changes);
      if (!patches) {
        return NextResponse.json(
          { success: false, message: '저장할 노선 변경분이 올바르지 않습니다.' },
          { status: 400 },
        );
      }

      const timestamp = kstTimestamp();
      const queueId = `${new Date().toISOString().replace(/[:.]/g, '-')}-${crypto.randomUUID()}`;
      const queuePath = `${MANUAL_QUEUE_DIR}/${queueId}.json`;
      await pushJson(
        queuePath,
        {
          version: 1,
          timestamp,
          changes: patches,
        },
        'Queue manual editor changes',
        githubToken,
      );

      return NextResponse.json({
        success: true,
        queued: true,
        requestId: queueId,
        message: `${patches.length}개 노선의 저장 요청을 접수했습니다. 자동 배포가 끝나면 지도에 반영됩니다.`,
      });
    }

    if (body.type === 'merge') {
      const [base, update, manual, current] = await Promise.all([
        fetchFile(BASE_PATH, githubToken),
        fetchFile(UPDATE_PATH, githubToken),
        fetchFile(MANUAL_PATH, githubToken, true),
        fetchFile(DATA_PATH, githubToken),
      ]);

      if (Object.keys(update).length === 0) {
        return NextResponse.json(
          { success: false, message: '업데이트 데이터가 비어 있습니다.' },
          { status: 400 },
        );
      }

      if (!completeUpdate(base, current, update)) {
        return NextResponse.json(
          { success: false, message: '기존 센터가 누락됐거나 비어 있는 노선이 있어 병합할 수 없습니다.' },
          { status: 400 },
        );
      }
      // A manual re-merge has no new extraction ID. Leave the published data
      // and any subsequent editor corrections intact when the baseline matches.
      if (Object.keys(current).length && jsonEquals(base, update)) {
        return NextResponse.json({
          success: true,
          unchanged: true,
          message: '이미 반영한 원본입니다. 수동 보정과 갱신 시각을 유지합니다.',
        });
      }
      const merged = mergeData(base, update, manual, current);
      const timestamp = kstTimestamp();
      const changeLogEntry = buildChangeLogEntry(
        'manual',
        'manual_merge',
        timestamp,
        current,
        merged,
      );
      await pushJson(DATA_PATH, merged, '🚀 Auto-merged data', githubToken);
      await pushJson(BASE_PATH, update, '🔄 Update official shuttle baseline', githubToken);
      const metadata = await pushMetadata(githubToken, timestamp);
      await pushChangeLog(githubToken, changeLogEntry);

      return NextResponse.json({
        success: true,
        message: '머지 완료!',
        metadata,
        changeLogEntry,
      });
    }

    return NextResponse.json(
      { success: false, message: `알 수 없는 type: ${body.type}` },
      { status: 400 },
    );
  } catch (error: unknown) {
    const message = error instanceof SyntaxError ? '요청 또는 응답 형식을 확인해 주세요.' :
      error instanceof Error ? error.message : '알 수 없는 오류';
    console.error('[SaveAPI] Error:', error);
    return NextResponse.json(
      { success: false, message: `오류: ${message}` },
      { status: 500 },
    );
  }
}
