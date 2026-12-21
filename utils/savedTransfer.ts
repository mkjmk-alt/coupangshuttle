import { resolveRouteName } from '../shared/routeNames.mjs';

interface Selection { center: string; shift: string; route: string }
interface Card { center?: { name?: string }; shifts?: Record<string, object> }

export function exportRoutes(saved: Selection[]) {
  return JSON.stringify(saved.map(({ center, shift, route }) => ({ center, shift, route })), null, 2);
}

export function importRoutes(raw: string, centers: Record<string, Card>, saved: Selection[]) {
  const rows: unknown = JSON.parse(raw);
  if (!Array.isArray(rows) || !rows.length || rows.length > 10000) throw new Error('Invalid route list');
  const pending: (Selection & { name: string })[] = [];
  const seen = new Set<string>();
  function validate(row: Selection) {
    if (!row || typeof row.center !== 'string' || typeof row.shift !== 'string' || typeof row.route !== 'string'
        || !Object.hasOwn(centers, row.center)) return null;
    const card = centers[row.center];
    const shifts = card.shifts;
    if (!shifts || !Object.hasOwn(shifts, row.shift)) return null;
    const routes = Object.keys(shifts[row.shift]);
    const route = resolveRouteName(routes, row.route);
    if (!route || !routes.includes(route)) return null;
    return { center: row.center, shift: row.shift, route, name: card.center?.name || row.center };
  }
  for (const row of saved) {
    const match = validate(row);
    if (match) seen.add(JSON.stringify(match));
  }
  for (const row of rows) {
    const match = validate(row);
    if (!match || seen.has(JSON.stringify(match))) continue;
    seen.add(JSON.stringify(match));
    pending.push(match);
  }
  return { pending, skipped: rows.length - pending.length };
}
