import { resolveRouteName } from '../../../shared/routeNames.mjs';

export function routeKey({ centerCode, shift, route }) {
  return `${centerCode}::${shift}::${route}`;
}

// Resolve old names in memory. Reading an index never rewrites device storage.
/**
 * @template {import('../types').Selection} T
 * @param {import('../types').ShuttleIndex | null} index
 * @param {T} selection
 * @returns {T}
 */
export function resolveSelection(index, selection) {
  if (!selection.route) return selection;
  const shifts = index?.centers[selection.centerCode]?.shifts;
  if (!shifts) return selection;
  const routes = selection.shift ? Object.keys(shifts[selection.shift] ?? {})
    : [...new Set(Object.values(shifts).flatMap(group => Object.keys(group)))];
  const route = resolveRouteName(routes, selection.route);
  if (!route || route === selection.route) return selection;
  const result = { ...selection, route };
  return 'id' in selection ? { ...result, id: routeKey(result) } : result;
}

/**
 * @param {import('../types').ShuttleIndex | null} index
 * @param {import('../types').SavedRoute[]} routes
 */
export function resolveSavedRoutes(index, routes) {
  const seen = new Set();
  return routes.map(item => resolveSelection(index, item)).filter(item => {
    if (seen.has(item.id)) return false;
    seen.add(item.id);
    return true;
  });
}

export function stopNotice(stop) {
  const note = stop.Remarks || stop.Info || '';
  if (/^위치 확인 필요/.test(note)) return '하차 위치 확인 필요';
  if (/^운행 확인 필요/.test(note)) return '운행 확인 필요';
  if (/운행\s*예정/.test(stop['Route Name'] || '') || /^운행 예정/.test(note)) return '운행 예정 · 참고 위치';
  return note.includes('참고 위치') ? '참고 위치' : '';
}

export function restoreSavedRoutes(raw) {
  if (raw == null) return { routes: [], skipped: false };
  let items;
  try { items = JSON.parse(raw); } catch { items = null; }
  if (!Array.isArray(items)) return { routes: [], skipped: true };
  const routes = [];
  const seen = new Set();
  for (const item of items) {
    if (!item || typeof item.centerCode !== 'string' || !/^[A-Za-z0-9_-]+$/.test(item.centerCode)
      || typeof item.shift !== 'string' || typeof item.route !== 'string' || !item.route.trim()) continue;
    const id = routeKey(item);
    if (seen.has(id)) continue;
    seen.add(id);
    routes.push({
      id, centerCode: item.centerCode, shift: item.shift, route: item.route,
      centerName: typeof item.centerName === 'string' && item.centerName.trim() ? item.centerName : item.centerCode,
      savedAt: typeof item.savedAt === 'string' ? item.savedAt : '',
      ...(typeof item.alertAfter === 'string' && item.alertAfter ? {
        alertAfter: item.alertAfter,
        alertSince: typeof item.alertSince === 'string' ? item.alertSince : '',
        deviceAlert: item.deviceAlert === true,
      } : {}),
      ...(typeof item.seenId === 'string' && item.seenId ? { seenId: item.seenId } : {}),
    });
  }
  return { routes, skipped: items.length !== routes.length };
}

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

// Leave room for pin edges, map attribution and the landscape timetable.
export function mapFitPadding(width, height) {
  const side = width >= 540 && height < 400 ? Math.min(width * 0.49, 410) : 0;
  return {
    top: Math.min(side ? 26 : 42, Math.floor(height * 0.28)),
    bottom: Math.min(side ? 42 : 52, Math.floor(height * 0.4)),
    left: 42,
    right: side ? Math.ceil(side) + 26 : 42,
  };
}

// Only gestures starting on the handle affect the panel. Ignore small movements
// so the native button click can handle taps and keyboard activation.
export function timetableSwipe(startY, endY) {
  const distance = endY - startY;
  return Math.abs(distance) < 20 ? null : distance < 0;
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
