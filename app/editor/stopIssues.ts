import { formatCenterName } from '@/utils/centerDisplay';
import { getStopIssues, type StopIssue } from '@/utils/dataSummary';
import type { ShuttleData, Stop, StopTarget } from './types';

export const labels = {
  missing: '좌표 누락',
  invalid: '좌표 오류',
  time: '시각 오류',
  'time-order': '시각 역순',
  address: '주소 누락',
  link: '지도 링크 불일치',
};

export interface IssueRow extends StopTarget {
  center: string;
  stop: Stop;
  previous?: Stop;
  following?: Stop;
  issues: StopIssue[];
}

// Route arrays are replaced on edit. Recheck only those routes during typing.
const routeChecks = new WeakMap<Stop[], StopIssue[][]>();
export function collectIssues(data: ShuttleData) {
  const rows: IssueRow[] = [];
  for (const [fc, card] of Object.entries(data)) {
    const center = formatCenterName(card.center?.name || fc, fc);
    for (const [shift, routes] of Object.entries(card.shifts)) {
      for (const [route, stops] of Object.entries(routes)) {
        let checks = routeChecks.get(stops);
        if (!checks) {
          checks = stops.map((stop, idx) => getStopIssues(stop, stops[idx - 1]));
          routeChecks.set(stops, checks);
        }
        checks.forEach((issues, idx) => {
          if (issues.length) rows.push({
            fc, center, shift, route, idx, stop: stops[idx], previous: stops[idx - 1], following: stops[idx + 1], issues,
          });
        });
      }
    }
  }
  return rows;
}

export type IssueRoute = { center: string; shift: string; name: string };

export const issueKey = ({ center, shift, name }: IssueRoute) => JSON.stringify([center, shift, name]);

// An integrated route view covers only the same name at the same center.
// Retain concrete stop targets so the editor can step through different shifts.
export function indexIssues(rows: IssueRow[]) {
  const index = new Map<string, IssueRow[]>();
  for (const row of rows) {
    for (const shift of new Set([row.shift, 'all'])) {
      const key = issueKey({ center: row.fc, shift, name: row.route });
      const group = index.get(key);
      if (group) group.push(row);
      else index.set(key, [row]);
    }
  }
  return index;
}
