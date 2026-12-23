import type { ShuttleData, Stop } from './types';

type Route = { fc: string; shift: string; route: string };
type Change = Route & { change: 'added' | 'removed' | 'changed' };
type StopChange = Change & { before: Stop | null; after: Stop | null };
export type RestoreEntry = {
  id: string;
  action: string;
  affectedRoutes: Change[];
  stopChanges?: StopChange[];
  stats: {
    routesAdded: number; routesRemoved: number; routesChanged: number;
    stopsAdded: number; stopsRemoved: number; stopsChanged: number;
  };
};
export type RestorePatch = Route & { previousStops: Stop[]; stops: Stop[] };

const routeKey = ({ fc, shift, route }: Route) => JSON.stringify([fc, shift, route]);
const incomplete = '이전 값이 빠졌거나 변경 기록이 불완전해 안전하게 복구할 수 없습니다.';
const conflict = '현재 노선이 이 기록의 변경 직후와 다릅니다. 최신 변경 이력을 확인해 주세요.';

function countsMatch(changes: Change[], added: number, removed: number, changed: number) {
  return changes.length === added + removed + changed &&
    changes.filter(c => c.change === 'added').length === added &&
    changes.filter(c => c.change === 'removed').length === removed &&
    changes.filter(c => c.change === 'changed').length === changed;
}

function completeRoutes({ stats, affectedRoutes }: RestoreEntry) {
  return countsMatch(affectedRoutes, stats.routesAdded, stats.routesRemoved, stats.routesChanged);
}

function matchesRoute(stop: Stop, target: Route) {
  return stop['Center (EN)'] === target.fc && stop.Shift === target.shift && stop['Route Name'] === target.route &&
    Number.isSafeInteger(stop.Order) && stop.Order > 0 &&
    [stop.Type, stop.Name, stop.Time, stop.Address, stop.Latitude, stop.Longitude].every(v => typeof v === 'string');
}

function sameStop(a: Stop, b: Stop) {
  return Object.keys(a).length === Object.keys(b).length &&
    Object.entries(a).every(([k, v]) => Object.hasOwn(b, k) && v === b[k as keyof Stop]);
}

// The change log pairs stops by (Order, Name). A rename or a move can therefore
// remove and insert a stop at the same position, in either order in the log.
function reverseChanges(route: Change, current: Stop[], changes: StopChange[]) {
  const before = new Map<number, Stop>();
  const after = new Map<number, Stop>();
  for (const c of changes) {
    if (c.before === undefined || c.after === undefined ||
        (c.before === null) !== (c.change === 'added') || (c.after === null) !== (c.change === 'removed')) return null;
    if (c.before) {
      if (!matchesRoute(c.before, route) || before.has(c.before.Order)) return null;
      before.set(c.before.Order, c.before);
    }
    if (c.after) {
      if (!matchesRoute(c.after, route) || after.has(c.after.Order)) return null;
      after.set(c.after.Order, c.after);
    }
  }
  const restored = new Map<number, Stop>();
  for (const stop of current) {
    const expected = after.get(stop.Order);
    if (expected) {
      if (!sameStop(expected, stop)) return null;
      after.delete(stop.Order);
    } else {
      restored.set(stop.Order, stop);
    }
  }
  if (after.size) return null;
  for (const [order, stop] of before) {
    if (restored.has(order)) return null;
    restored.set(order, stop);
  }

  const stops = [...restored.values()].sort((a, b) => a.Order - b.Order);
  if (stops.some((stop, i) => stop.Order !== i + 1) ||
      (stops.length === current.length && stops.every((s, i) => sameStop(s, current[i])))) return null;
  if ((route.change === 'removed') !== (current.length === 0) ||
      (route.change === 'added') !== (stops.length === 0)) return null;
  return stops.map(stop => ({ ...stop }));
}

export function planRestore(
  entry: RestoreEntry, entries: RestoreEntry[], data: ShuttleData, persistedData: ShuttleData | null,
): { patches: RestorePatch[]; reason: string } {
  const blocked = (reason: string) => ({ patches: [], reason });
  const { affectedRoutes, stopChanges, stats } = entry;
  if (entry.action !== 'manual_save' || !affectedRoutes.length || !stopChanges?.length ||
      !completeRoutes(entry) || !countsMatch(stopChanges, stats.stopsAdded, stats.stopsRemoved, stats.stopsChanged)) {
    return blocked(incomplete);
  }
  const targets = new Set(affectedRoutes.map(routeKey));
  if (targets.size !== affectedRoutes.length || stopChanges.some(c => !targets.has(routeKey(c)))) return blocked(incomplete);

  // Newest first. A truncated later route list cannot rule out an intervening update.
  const index = entries.findIndex(e => e.id === entry.id);
  if (index < 0 || entries.slice(0, index).some(e =>
    !completeRoutes(e) || e.affectedRoutes.some(route => targets.has(routeKey(route)))
  )) return blocked('이후에 같은 노선이 변경됐거나 최신 상태를 확인할 수 없습니다. 최신 이력부터 확인해 주세요.');

  const patches: RestorePatch[] = [];
  for (const target of affectedRoutes) {
    const { fc, shift, route } = target;
    const previousStops = persistedData?.[fc]?.shifts[shift]?.[route];
    const current = data[fc]?.shifts[shift]?.[route];
    if (!Array.isArray(previousStops) || !Array.isArray(current) ||
        previousStops.some((s, i) => s.Order !== i + 1 || !matchesRoute(s, target))) return blocked(conflict);
    if (current.length !== previousStops.length || current.some((s, i) => !sameStop(s, previousStops[i]))) {
      return blocked('이 노선에 저장 대기 중인 수정이 있어 덮어쓰지 않았습니다.');
    }
    const changes = stopChanges.filter(c => routeKey(c) === routeKey(target));
    if (!changes.length) return blocked(incomplete);
    const stops = reverseChanges(target, previousStops, changes);
    if (!stops) return blocked(conflict);
    patches.push({ fc, shift, route, previousStops, stops });
  }
  return { patches, reason: '' };
}
