import type { MetricRow } from './insights';

export const devices = { mobile: '모바일', desktop: 'PC', other: '기타·미확인' } as const;
export type Device = keyof typeof devices;
export type ActivityMinute = { minute: number; sessions: number; views: number; routes: number };
export type LiveVisitReport = {
  asOf: number;
  minutes: ActivityMinute[];
  mapWarnings: ReturnType<typeof import('./mapHealth').mapWarnings>;
  today: VisitDay;
  lastWeek: VisitDay;
};
type VisitDay = { day: string; sessions: number; views: number; visitors: number; completedHours: number | null };

// Compare only complete hours at the same point in both days. Exclude legacy
// or mixed-coverage days instead of treating missing hours as zero visits.
export function completedSessions(rows: MetricRow[], sessions: number, time: number) {
  const hour = new Date(time + 9 * 3600000).getUTCHours();
  const { measured, hours } = visitTrends(rows);
  if (!hour || measured !== sessions || !measured) return null;
  return hours.slice(0, hour).reduce((a, b) => a + b, 0);
}

// Only the coarse group becomes part of the counter. No header, model or version is retained.
export function deviceGroup(headers: Headers): Device {
  const agent = headers.get('user-agent') || '';
  if (headers.get('sec-ch-ua-mobile') === '?1' || /Android|iPhone|iPad|iPod|Mobile|Tablet/i.test(agent)) return 'mobile';
  if (/Windows NT|Macintosh|X11|CrOS/i.test(agent)) return 'desktop';
  return 'other';
}

export function hourlyKey(time: number, device: Device) {
  return String(new Date(time + 9 * 3600000).getUTCHours()).padStart(2, '0') + ':' + device;
}

export const weekdays = ['월', '화', '수', '목', '금', '토', '일'];

export function visitTrends(rows: MetricRow[]) {
  const byDevice = { mobile: 0, desktop: 0, other: 0 };
  const hours = Array<number>(24).fill(0);
  const days = Array<number>(7).fill(0);
  const grid = weekdays.map(() => Array<number>(24).fill(0));
  let measured = 0;
  for (const row of rows) {
    if (row.kind !== 'entryHour' && row.kind !== 'view') continue;
    const weekday = (new Date(row.day + 'T00:00:00Z').getUTCDay() + 6) % 7;
    if (!Number.isInteger(weekday)) continue;
    // Existing daily visit rows remain useful even before hour/device counters start.
    if (row.kind === 'view') {
      if (row.key !== 'page') days[weekday] += row.count;
      continue;
    }
    const parts = /^([01]\d|2[0-3]):(mobile|desktop|other)$/.exec(row.key);
    if (!parts) continue;
    const hour = Number(parts[1]);
    byDevice[parts[2] as Device] += row.count;
    grid[weekday][hour] += row.count;
    hours[hour] += row.count;
    measured += row.count;
  }
  return { byDevice, hours, days, grid, measured };
}

export function minuteWindow(rows: ActivityMinute[], time: number) {
  const current = Math.floor(time / 60000);
  const byMinute = new Map(rows.map(row => [row.minute, row]));
  return Array.from({ length: 5 }, (_, i) => {
    const minute = current - 4 + i;
    return byMinute.get(minute) ?? { minute, views: 0, routes: 0, sessions: 0 };
  });
}
