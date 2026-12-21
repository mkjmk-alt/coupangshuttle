import type { BoardingChange, PublicChangeEntry, TimetableChange } from './changelogSummary';
import { passengerStops } from '../shared/passengerStops.mjs';

const clean = (value: unknown) => typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '';

function clock(value: unknown) {
  const text = clean(value);
  return /^(?:[01]?\d|2[0-3]):[0-5]\d$/.test(text) ? text.padStart(5, '0') : '';
}

// Keep the manual merge endpoint consistent with scripts/shuttle_merger.py.
function historyStops(shift: string, route: string, stops: Record<string, unknown>[]) {
  const routeName = route || clean(stops[0]?.route) || clean(stops[0]?.['Route Name']);
  const schedule = passengerStops(shift, stops.map(stop => {
    const order = String(stop.Order ?? '').trim();
    return {
      Name: clean(stop.Name), Time: clock(stop.Time), address: clean(stop.Address),
      Latitude: stop.Latitude, Longitude: stop.Longitude,
      order: /^\d{1,15}$/.test(order) ? Number(order) : 0,
      timeNeedsCheck: Boolean(stop.timeNeedsCheck),
    };
  }), routeName);
  type Row = typeof schedule[number];
  const byName = new Map<string, Row | null>();
  const byOrder = new Map<number, Row | null>();
  for (const stop of schedule) {
    const usable = stop.Time && !stop.timeNeedsCheck && stop.Name && !/^\d+$/.test(stop.Name) ? stop : null;
    if (stop.order) byOrder.set(stop.order, byOrder.has(stop.order) ? null : usable);
    if (!stop.Name || /^\d+$/.test(stop.Name)) continue;
    byName.set(stop.Name, byName.has(stop.Name) ? null : usable);
  }
  return { byName, byOrder };
}

export function routeChanges(fc: string, shift: string, route: string,
  before: Record<string, unknown>[], after: Record<string, unknown>[]) {
  const timeChanges: TimetableChange[] = [];
  const boardingChanges: BoardingChange[] = [];
  const prior = historyStops(shift, route, before);
  const next = historyStops(shift, route, after);
  for (const [name, stop] of next.byName) {
    const old = prior.byName.get(name);
    if (old && stop && old.address === stop.address && old.Time !== stop.Time) {
      timeChanges.push({ fc, shift, route, name, previous: old.Time, current: stop.Time });
    }
  }
  for (const [order, stop] of next.byOrder) {
    const old = prior.byOrder.get(order);
    if (old && stop && stop.address && old.address === stop.address && old.Time === stop.Time
        && old.Name.replace(/\s/g, '') !== stop.Name.replace(/\s/g, '')) {
      boardingChanges.push({ fc, shift, route, order, time: stop.Time, previous: old.Name, current: stop.Name });
    }
  }
  return { timeChanges, boardingChanges };
}

export function routeTimeChanges(...args: Parameters<typeof routeChanges>) {
  return routeChanges(...args).timeChanges;
}

export function departureDifference(previous: string, current: string) {
  const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
  // Use the short interval across midnight. A half-day difference is ambiguous.
  const difference = (minutes(current) - minutes(previous) + 2160) % 1440 - 720;
  if (Math.abs(difference) === 720) return '시각 변경';
  return Math.abs(difference) + '분 ' + (difference > 0 ? '늦어짐' : '빨라짐');
}

export interface ChangedRoute {
  id: string;
  timestamp: string;
  previousTimestamp?: string;
  fc: string;
  shift: string;
  route: string;
  stops: TimetableChange[];
  boarding: BoardingChange[];
}

export function readChangeFilters(params: URLSearchParams) {
  const center = params.get('center') || '';
  function filter(key: string) {
    const value = params.get(key);
    // Keep route keys verbatim, including trailing spaces in the source.
    return center.trim() && value && value !== 'all' ? value : '';
  }
  return { center, shift: filter('shift'), route: filter('route') };
}

export function matchesChangeRoute(group: ChangedRoute, filters: ReturnType<typeof readChangeFilters>) {
  if (!filters.shift && !filters.route) return true;
  return group.fc === filters.center.trim().toUpperCase()
    && (!filters.shift || filters.shift === group.shift) && (!filters.route || filters.route === group.route);
}

export function groupTimeChanges(entries: PublicChangeEntry[]) {
  const groups = new Map<string, ChangedRoute>();
  entries.forEach((entry, index) => {
    for (const change of [...entry.timeChanges, ...entry.boardingChanges]) {
      const { fc, shift, route } = change;
      const id = JSON.stringify([entry.id, fc, shift, route]);
      let group = groups.get(id);
      if (!group) {
        group = {
          id, timestamp: entry.timestamp, previousTimestamp: entries[index + 1]?.timestamp,
          fc, shift, route, stops: [], boarding: [],
        };
        groups.set(id, group);
      }
      if ('order' in change) group.boarding.push(change);
      else group.stops.push(change);
    }
  });
  return [...groups.values()];
}
