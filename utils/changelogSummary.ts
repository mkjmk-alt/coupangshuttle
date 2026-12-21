import fs from 'node:fs';

export interface TimetableChange {
  fc: string;
  shift: string;
  route: string;
  name: string;
  previous: string;
  current: string;
}

export interface BoardingChange {
  fc: string;
  shift: string;
  route: string;
  order: number;
  time: string;
  previous: string;
  current: string;
}

export interface PublicChangeEntry {
  id: string;
  timestamp: string;
  source: string;
  sourceLabel: string;
  summary: string;
  affectedCenters: string[] | null;
  timeChanges: TimetableChange[];
  timeChangesTruncated: boolean;
  boardingChanges: BoardingChange[];
  boardingChangesTruncated: boolean;
  centersAdded: number | null;
  centersChanged: number | null;
  centersRemoved: number | null;
  routesAdded: number | null;
  routesChanged: number | null;
  routesRemoved: number | null;
  stopsAdded: number | null;
  stopsChanged: number | null;
  stopsRemoved: number | null;
}

interface ChangelogPayload {
  entries?: unknown;
}

interface RawChangelogEntry {
  id?: unknown;
  timestamp?: unknown;
  source?: unknown;
  summary?: unknown;
  affectedCenters?: unknown;
  timeChanges?: unknown;
  timeChangesTruncated?: unknown;
  boardingChanges?: unknown;
  boardingChangesTruncated?: unknown;
  stats?: unknown;
}

const SOURCE_LABELS: Record<string, string> = {
  automatic: '자동 배포',
  manual: '관리자 수정',
};

function textValue(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function numberValue(value: unknown): number | null {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : null;
}

// The editor also stores raw stop records. Only expose the public detail fields.
const clock = /^([01]\d|2[0-3]):[0-5]\d$/;

function publicTimeChanges(value: unknown): TimetableChange[] {
  if (!Array.isArray(value)) return [];
  return value.slice(0, 500).flatMap(item => {
    if (!item || typeof item !== 'object') return [];
    const { fc, shift, route, name, previous, current } = item;
    if (![fc, shift, route, name, previous, current].every(textValue)
        || !clock.test(previous) || !clock.test(current) || previous === current) return [];
    // Route keys can contain trailing spaces. Preserve them for timetable links.
    return [{ fc, shift, route, name, previous, current }];
  });
}

function publicBoardingChanges(value: unknown): BoardingChange[] {
  if (!Array.isArray(value)) return [];
  return value.slice(0, 500).flatMap(item => {
    if (!item || typeof item !== 'object') return [];
    const { fc, shift, route, order, time, previous, current } = item;
    if (![fc, shift, route, time, previous, current].every(textValue)
        || !numberValue(order) || !clock.test(time)
        || previous.replace(/\s/g, '') === current.replace(/\s/g, '')) return [];
    return [{ fc, shift, route, order, time, previous, current }];
  });
}

function timestampValue(value: unknown): string {
  return textValue(value) || '확인되지 않은 날짜';
}

function toTimestamp(value: string): number {
  const normalized = value.includes('T') ? value : value.replace(' ', 'T');
  const parsed = new Date(`${normalized}+09:00`);
  return Number.isNaN(parsed.getTime()) ? 0 : parsed.getTime();
}

function summarizeEntry(entry: RawChangelogEntry): PublicChangeEntry | null {
  const id = textValue(entry.id);
  const source = textValue(entry.source) || 'unknown';
  if (!id && !textValue(entry.timestamp) && !textValue(entry.summary)) return null;

  const stats = entry.stats && typeof entry.stats === 'object' ? entry.stats as Record<string, unknown> : {};
  const affectedCenters = Array.isArray(entry.affectedCenters)
    ? [...new Set(entry.affectedCenters.map(textValue).filter(Boolean))]
    : null;

  return {
    id: id || `change-${timestampValue(entry.timestamp)}`,
    timestamp: timestampValue(entry.timestamp),
    source,
    sourceLabel: SOURCE_LABELS[source] ?? '데이터 변경',
    summary: textValue(entry.summary) || '변경 내역 요약이 없습니다.',
    affectedCenters,
    timeChanges: publicTimeChanges(entry.timeChanges),
    timeChangesTruncated: entry.timeChangesTruncated === true,
    boardingChanges: publicBoardingChanges(entry.boardingChanges),
    boardingChangesTruncated: entry.boardingChangesTruncated === true,
    centersAdded: numberValue(stats.centersAdded),
    centersChanged: numberValue(stats.centersChanged),
    centersRemoved: numberValue(stats.centersRemoved),
    routesAdded: numberValue(stats.routesAdded),
    routesChanged: numberValue(stats.routesChanged),
    routesRemoved: numberValue(stats.routesRemoved),
    stopsAdded: numberValue(stats.stopsAdded),
    stopsChanged: numberValue(stats.stopsChanged),
    stopsRemoved: numberValue(stats.stopsRemoved),
  };
}

export function summarizeChangelogPayload(payload: ChangelogPayload, limit = 30): PublicChangeEntry[] {
  const entries = Array.isArray(payload.entries) ? payload.entries : [];
  return entries
    .filter((entry): entry is RawChangelogEntry => Boolean(entry && typeof entry === 'object'))
    .map(summarizeEntry)
    .filter((entry): entry is PublicChangeEntry => Boolean(entry))
    .sort((a, b) => toTimestamp(b.timestamp) - toTimestamp(a.timestamp))
    .slice(0, Math.max(0, limit));
}

export function readPublicChangelog(filePath: string, limit = 30): PublicChangeEntry[] {
  try {
    const payload = JSON.parse(fs.readFileSync(filePath, 'utf8')) as ChangelogPayload;
    return summarizeChangelogPayload(payload, limit);
  } catch {
    return [];
  }
}
