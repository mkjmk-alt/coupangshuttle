import { departureMinute } from '../shared/departureTime.mjs';
import { passengerStops } from '../shared/passengerStops.mjs';

export type Pin = { center: string; shift: string; route: string; name: string; address: string };
type Stop = {
  Time: string; Name: string; Address: string; Remarks?: string; Info?: string;
  Latitude?: unknown; Longitude?: unknown; timeNeedsCheck?: boolean;
};
export type BoardingStop = Stop & { fcCode: string; shift: string; route: string };
export type PinCenter = { code?: string; center?: { name?: string }; shifts?: Record<string, Record<string, Stop[]>> };

const clean = (value?: string) => typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '';

export function parsePin(raw: string | null): Pin | null {
  if (!raw) return null;
  try {
    const { center, shift, route, name, address } = JSON.parse(raw);
    if (![center, shift, route, name].every(value => typeof value === 'string' && value.trim()) ||
        typeof address !== 'string') return null;
    return { center, shift, route, name: clean(name), address: clean(address) };
  } catch {
    return null;
  }
}

// The stop's order, schedule and coordinates can all change. Never cache them.
export function makePin(stop: BoardingStop): Pin | null {
  const { fcCode: center, shift, route } = stop;
  const name = clean(stop.Name);
  if (!name || departureMinute(stop) === null || /^출발\s*[:：]/.test(name) ||
      /미운행|운행\s*중단|폐선|퇴근\s*추가/.test(shift + ' ' + route) ||
      /^위치 확인 필요/.test(stop.Remarks || stop.Info || '')) return null;
  return { center, shift, route, name, address: clean(stop.Address) };
}

export function samePin(a: Pin | null, b: Pin) {
  return a?.center === b.center && a.shift === b.shift && a.route === b.route &&
    a.name === b.name && a.address === b.address;
}

export function resolvePin(pin: Pin, card?: PinCenter): BoardingStop | null {
  const { center: fcCode, shift, route, name, address } = pin;
  if (card?.code && card.code !== fcCode) return null;
  const rows = card?.shifts?.[shift]?.[route];
  if (!Array.isArray(rows) || rows.some(row => !row || typeof row.Time !== 'string')) return null;
  const matches = passengerStops(shift, rows, route).filter(row =>
    clean(row.Name) === name && clean(row.Address) === address);
  if (matches.length !== 1) return null;
  const current = { ...matches[0], fcCode, shift, route };
  return makePin(current) ? current : null;
}
