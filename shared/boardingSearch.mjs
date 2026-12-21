import { passengerStops } from './passengerStops.mjs';

const compact = text => String(text ?? '').normalize('NFKC').toLowerCase().replace(/\s+/g, '');
const clean = text => String(text ?? '').trim().replace(/\s+/g, ' ');

// Index stops separately from their departures. Links to photos and map data
// stay in the center files and are never needed for a station search.
export function createBoardingIndex(centers, version) {
  const names = new Map();
  const routes = [];
  for (const [fc, card] of Object.entries(centers)) {
    for (const [shift, group] of Object.entries(card.shifts ?? {})) {
      for (const [route, rows] of Object.entries(group)) {
        if (/퇴근\s*(?:편도|만\s*운행|노선|-센터환승|추가)|추가퇴근|운행\s*예정/.test(shift + ' ' + route)) continue;
        const id = routes.length;
        routes.push([fc, shift, route]);
        for (const stop of passengerStops(shift, rows, route)) {
          const name = clean(stop.Name);
          const note = stop.Remarks || stop.Info || '';
          if (!name || /^(?:도착|출발|경유)\s*[:：]/.test(name) || /^(운행 확인 필요|운행 예정|위치 확인 필요)/.test(note)) continue;
          const address = clean(stop.Address);
          const key = name + '\n' + address;
          if (!names.has(key)) names.set(key, [name, address, []]);
          const time = clean(stop.Time);
          names.get(key)[2].push([id, /^(?:[01]?\d|2[0-3]):[0-5]\d$/.test(time) ? time.padStart(5, '0') : '']);
        }
      }
    }
  }
  return { version, routes, stops: [...names.values()] };
}

export function prepareBoardingSearch(payload, version) {
  if (!payload || !Array.isArray(payload.routes) || !Array.isArray(payload.stops) ||
      (version && version !== payload.version)) throw new Error('Boarding index unavailable');
  return payload.stops.map(([name, address, departures]) => ({
    name, address, key: compact(name), area: compact(address),
    departures: departures.map(([id, time]) => {
      const [center, shift, route] = payload.routes[id];
      return { center, shift, route, time };
    }),
  }));
}

export function findBoardings(records, query) {
  const term = compact(query);
  if (term.length < 2) return [];
  const words = query.trim().split(/\s+/).map(compact).filter(Boolean);
  const hits = [];
  for (const { name, address, key, area, departures } of records) {
    const rank = key === term ? 0 : key.startsWith(term) ? 1 : key.includes(term) ? 2 : 3;
    if (rank === 3 && !words.every(w => key.includes(w) || area.includes(w))) continue;
    for (const departure of departures) hits.push({ ...departure, rank, name, address });
  }
  return hits.sort((a, b) => a.rank - b.rank || (a.time || '99').localeCompare(b.time || '99')
    || a.center.localeCompare(b.center, 'en', { numeric: true }));
}
