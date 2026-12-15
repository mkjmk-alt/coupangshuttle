/** Keep the full code searchable but avoid repeating it in a narrow label. */
export function displayName(value, code) {
  const name = String(value || code).trim();
  const suffix = name.match(/\s*\(([^()]*)\)$/);
  return suffix?.[1].trim().toUpperCase() === code.toUpperCase()
    ? name.slice(0, suffix.index).trim() || code : name;
}

export function matches(query, ...fields) {
  const normalize = value => String(value ?? '').normalize('NFKC').toLocaleLowerCase('ko-KR');
  const haystack = fields.map(normalize).join('').replace(/\s+/g, '');
  return normalize(query).trim().split(/\s+/).every(term => haystack.includes(term));
}

export function isDestination(stop) {
  return /^도착\s*[:：]/.test(stop.Name);
}

export function canZoomToBoarding(stops) {
  return stops.length > 2 && isDestination(stops[stops.length - 1]) && !stops.slice(0, -1).some(isDestination);
}

// Comparison rows are in time order. Reconstruct each route before checking
// its last stop, keeping the entire map if any destination is ambiguous.
export function canCompareBoarding(stops) {
  const routes = new Map();
  for (const stop of stops) {
    if (!stop.compare) return false;
    const key = JSON.stringify([stop.compare.id, stop.Shift]);
    if (!routes.has(key)) routes.set(key, []);
    routes.get(key).push(stop);
  }
  return routes.size > 1 && [...routes.values()].every(route =>
    canZoomToBoarding(route.sort((a, b) => a.Order - b.Order)));
}

// Map positions are projected to pixels at the current zoom. Check adjacent
// cells as well so a pair spanning a grid edge cannot cover one another.
/**
 * @template T
 * @param {T[]} points
 * @param {(point:T) => {x:number,y:number}} project
 * @param {number} radius
 */
export function clusterStops(points, project, radius = 40) {
  const grid = new Map();
  /** @type {{ x:number, y:number, items:T[] }[]} */
  const groups = [];
  for (const point of points) {
    const { x, y } = project(point);
    const col = Math.floor(x / radius);
    const row = Math.floor(y / radius);
    let group;
    for (let i = col - 1; i <= col + 1 && !group; i++) {
      for (let j = row - 1; j <= row + 1 && !group; j++) {
        group = grid.get(`${i}:${j}`)?.find(entry => Math.hypot(x - entry.x, y - entry.y) < radius);
      }
    }
    if (!group) {
      group = { x, y, items: [] };
      groups.push(group);
      const key = `${col}:${row}`;
      if (!grid.has(key)) grid.set(key, []);
      grid.get(key).push(group);
    }
    group.items.push(point);
  }
  return groups.map(group => group.items);
}

export function locationFailureMessage(code) {
  switch (code) {
    case 1:
    case 'OS-PLUG-GLOC-0003':
    case 'OS-PLUG-GLOC-0008':
      return '위치 권한을 허용하거나 정류장 이름으로 검색해 주세요.';
    case 'OS-PLUG-GLOC-0007':
      return '기기에서 위치 서비스를 켠 뒤 다시 시도해 주세요.';
    case 3:
    case 'OS-PLUG-GLOC-0010':
      return '위치 확인 시간이 초과됐어요. 잠시 후 다시 시도해 주세요.';
    default:
      return '현재 위치를 확인하지 못했어요. 정류장 이름이나 주소로 검색해 보세요.';
  }
}
